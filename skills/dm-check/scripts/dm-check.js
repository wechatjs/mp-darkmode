#!/usr/bin/env node
/**
 * @name dm-check · 公众号文章 Dark Mode 正文体检
 *
 * 输入一个文章落地页 URL（或本地落地页 HTML），用 Playwright 打开并：
 *   1. 截取 Light Mode 分屏截图（基准）
 *   2. 注入 mp-darkmode 产物运行 Dark Mode 转换，截取 Dark Mode 分屏截图
 *   3. 量化检查：残留浅色底块、文字对比度、validate() 结果，并汇总结构化 issues
 *   4. 输出 report.json / report.html / visual-shots.json（纯视觉判读清单）/ L-*.png / D-*.png
 *
 * 用法：
 *   node dm-check.js <url> [选项]
 *   node dm-check.js --file <path/to/landing.html> [选项]
 *
 * 选项：
 *   -o, --out <dir>        输出目录，默认 <cwd>/dm-check-output
 *   -s, --selector <sel>   正文容器选择器，默认 #js_content
 *   -w, --width <px>       视口宽度，默认 390（iPhone）
 *   -b, --bundle <path>    注入的转换算法产物，默认按「指定包 > 本地仓库」取 dist/darkmode.min.js
 *       --repo <path>      指定 mp-darkmode 算法源码仓库（也可用 MP_DARKMODE_REPO）
 *       --pkg <spec>       指定 npm 包版本用于产物与归因，如 mp-darkmode@2.0.0-alpha.9
 *                          （也可用 MP_DARKMODE_PKG）
 *       --file <path>      用本地落地页 HTML 代替 URL（file:// 打开）
 *       --no-dark-css      不注入深色客户端 CSS + article_dark（模拟算法裸跑）
 *       --keep-open        跑完不关闭浏览器（调试用）
 *   -h, --help             显示本说明
 *
 * 依赖：playwright（不写进 package.json）。缺失时提示安装方式，
 *   并依次尝试本地 node_modules / 仓库 node_modules / 全局 npm root / @playwright/cli 内置。
 *
 * 算法源码来源（依次判定）：
 *   1. 外部指定项目路径：--repo / MP_DARKMODE_REPO
 *   2. 外部指定 npm 包版本：--pkg / MP_DARKMODE_PKG（自动 npm pack 解包并缓存）
 *   3. 都未指定：在目标环境自动探测算法仓库（当前目录向上、HOME 常见位置、
 *      MP_DARKMODE_SEARCH_DIRS 指定的额外搜索根目录）
 *   npm 包只发布 dist/ 与 docs/，不含 src/，此时符号级归因受限并在报告里标注。
 *
 * 与仓库内 scripts/darkmode-check.js 的差别：
 *   - 不依赖脚本相对仓库的位置，自动探测 mp-darkmode 仓库
 *   - 深色兜底 CSS 优先用 <repo>/test/static/dark.css，缺失时退回 skill 内 assets/dark.css
 *   - report.json 增加 meta 与 dark.issues / dark.summary，供智能体做归因
 *   - report.json 增加 contentBox / shots[]，标出每屏正文区间供多模态视觉复核
 *   - 注入算法前采集原文内联写法，避免 !important / 渐变等证据被算法重写抹掉
 *   - 支持 --file 打开本地落地页 HTML
 *   - 不依赖任何 IDE / agent 的专有路径，脚本用 __dirname 自解析自身目录
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const os = require('os');

const SKILL_DIR = path.resolve(__dirname, '..');
const VERSION = '1.0.0';

// ---------------------------------------------------------------------------
// 参数
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const getOpt = (names, def) => {
  for (let i = 0; i < argv.length; i++) {
    if (names.includes(argv[i])) return argv[i + 1];
  }
  return def;
};
const hasFlag = (names) => names.some((n) => argv.includes(n));

if (!argv.length || hasFlag(['-h', '--help'])) {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#![^\n]*\n/, '').replace(/^\/\*\*?/, '').replace(/^ \* ?/gm, ''));
  process.exit(0);
}

const URL_ARG = argv[0].startsWith('-') ? '' : argv[0];
const FILE_ARG = getOpt(['--file'], null);
const OUT_DIR = path.resolve(getOpt(['-o', '--out'], path.join(process.cwd(), 'dm-check-output')));
const SELECTOR = getOpt(['-s', '--selector'], '#js_content');
const WIDTH = Number(getOpt(['-w', '--width'], 390));
const USE_DARK_CSS = !hasFlag(['--no-dark-css']);
const KEEP_OPEN = hasFlag(['--keep-open']);
const TARGET = FILE_ARG ? `file://${path.resolve(FILE_ARG)}` : URL_ARG;
const PKG_SPEC = getOpt(['--pkg'], process.env.MP_DARKMODE_PKG || null);
const REPO_EXPLICIT = getOpt(['--repo'], null) || process.env.MP_DARKMODE_REPO || null;

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49(0x18003128) NetType/WIFI Language/zh_CN';
const VIEWPORT = { width: WIDTH, height: 844 };
const SEG_STEP = 780;
const SEG_MAX = 30;

// ---------------------------------------------------------------------------
// 定位 mp-darkmode 仓库：显式参数 > 环境变量 > 相对目录向上探测
// ---------------------------------------------------------------------------
function isRepo(dir) {
  if (!dir || !fs.existsSync(dir)) return false;
  if (fs.existsSync(path.join(dir, 'src/darkmode.ts'))) return true;
  return fs.existsSync(path.join(dir, 'dist/darkmode.min.js')) && fs.existsSync(path.join(dir, 'package.json'));
}

function resolveRepo(explicit) {
  const roots = [];
  if (explicit) roots.push(path.resolve(explicit));
  if (process.env.MP_DARKMODE_REPO) roots.push(path.resolve(process.env.MP_DARKMODE_REPO));
  roots.push(SKILL_DIR, process.cwd(), path.join(process.cwd(), 'mp-darkmode'));
  const home = os.homedir();
  ['mp-darkmode', 'code/mp-darkmode', 'projects/mp-darkmode', 'workspace/mp-darkmode', 'src/mp-darkmode', 'repos/mp-darkmode', 'Developer/mp-darkmode'].forEach((rel) => roots.push(path.join(home, rel)));
  if (process.env.MP_DARKMODE_SEARCH_DIRS) {
    process.env.MP_DARKMODE_SEARCH_DIRS.split(path.delimiter).filter(Boolean).forEach((dir) => roots.push(path.resolve(dir)));
  }
  try { roots.push(execSync('git rev-parse --show-toplevel', { encoding: 'utf8', cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (e) { /* ignore */ }
  for (const root of roots) {
    let dir = root;
    for (let depth = 0; depth < 5 && dir; depth++) {
      if (isRepo(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}

// 指定 npm 版本：下载并解包到缓存，供产物与文档级归因使用
function resolvePackage(spec) {
  const safe = String(spec).replace(/[^a-zA-Z0-9._@+-]/g, '_');
  const cacheRoot = path.join(process.env.DM_CHECK_PKG_CACHE || path.join(os.tmpdir(), 'dm-check-pkg'), safe);
  const packageDir = path.join(cacheRoot, 'package');
  if (!fs.existsSync(path.join(packageDir, 'package.json'))) {
    fs.mkdirSync(cacheRoot, { recursive: true });
    let out = '';
    try {
      out = execSync(`npm pack ${JSON.stringify(spec)} --json --pack-destination ${JSON.stringify(cacheRoot)}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      console.error(`\x1b[31m拉取 npm 包失败：${spec}\x1b[0m`, e.message);
      process.exit(1);
    }
    let tgzName = '';
    try { tgzName = JSON.parse(out)[0].filename; } catch (e) { /* 兼容旧版 npm 的非 json 输出 */ }
    if (!tgzName) tgzName = out.trim().split(/\r?\n/).map((l) => l.trim()).filter((l) => l.endsWith('.tgz')).pop();
    if (!tgzName) {
      console.error(`\x1b[31m无法解析 npm pack 结果：${spec}\x1b[0m`);
      process.exit(1);
    }
    fs.mkdirSync(packageDir, { recursive: true });
    try {
      execSync(`tar -xzf ${JSON.stringify(path.join(cacheRoot, tgzName))} -C ${JSON.stringify(packageDir)} --strip-components=1`, { stdio: 'pipe' });
    } catch (e) {
      console.error(`\x1b[31m解包失败：${path.join(cacheRoot, tgzName)}\x1b[0m 需要系统 tar 命令`);
      process.exit(1);
    }
  }
  let version = null;
  try { version = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')).version; } catch (e) { /* ignore */ }
  const min = path.join(packageDir, 'dist/darkmode.min.js');
  const dev = path.join(packageDir, 'dist/darkmode.js');
  return {
    spec, version, dir: packageDir,
    bundle: fs.existsSync(min) ? min : (fs.existsSync(dev) ? dev : null),
    devBundle: fs.existsSync(dev) ? dev : null,
    docDir: fs.existsSync(path.join(packageDir, 'docs')) ? path.join(packageDir, 'docs') : (fs.existsSync(path.join(packageDir, 'doc')) ? path.join(packageDir, 'doc') : null),
    hasSrc: fs.existsSync(path.join(packageDir, 'src/darkmode.ts')),
  };
}

function readVersion(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || null; } catch (e) { return null; }
}

const PKG = PKG_SPEC ? resolvePackage(PKG_SPEC) : null;
// 显式指定 pkg 且未显式指定 repo 时，不拿本地仓库冒充该版本源码
const REPO = REPO_EXPLICIT ? resolveRepo(REPO_EXPLICIT) : (PKG ? null : resolveRepo(null));
const BUNDLE_ARG = getOpt(['-b', '--bundle'], null);
let BUNDLE = null;
if (BUNDLE_ARG) BUNDLE = path.resolve(BUNDLE_ARG);
else if (PKG && PKG.bundle) BUNDLE = PKG.bundle;
else if (REPO) BUNDLE = path.join(REPO, 'dist/darkmode.min.js');

const ALGO_SOURCE = {
  kind: PKG ? (REPO ? 'repo+npm' : 'npm') : (REPO ? 'repo' : 'none'),
  repo: REPO,
  repoVersion: REPO ? readVersion(REPO) : null,
  pkg: PKG ? { spec: PKG.spec, version: PKG.version, dir: PKG.dir, hasSrc: PKG.hasSrc, docDir: PKG.docDir, devBundle: PKG.devBundle } : null,
  srcAvailable: !!REPO || !!(PKG && PKG.hasSrc),
};
ALGO_SOURCE.attribution = ALGO_SOURCE.kind === 'npm'
  ? 'npm 包只发布 dist/ 与 docs/，不含 src/；归因用 docs/、dist/darkmode.d.ts 与未压缩 dist/darkmode.js 的符号名，不引用 src 行号'
  : (ALGO_SOURCE.kind === 'repo+npm'
    ? '产物来自指定 npm 版本，源码归因用本地仓库；两者版本可能不一致，需核对'
    : '完整源码（src/ + TODO.md + docs/），可做符号级归因');

function resolveDarkCss() {
  if (!USE_DARK_CSS) return '';
  const candidates = [
    REPO && path.join(REPO, 'test/static/dark.css'),
    path.join(SKILL_DIR, 'assets/dark.css'),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || '';
}
const DARK_CSS_PATH = resolveDarkCss();

// ---------------------------------------------------------------------------
// 依赖解析：本地 → 仓库 → 全局 npm root → @playwright/cli 内置
// ---------------------------------------------------------------------------
function resolvePlaywright() {
  const candidates = [];
  try { candidates.push(require.resolve('playwright')); } catch (e) { /* ignore */ }
  if (REPO) candidates.push(path.join(REPO, 'node_modules/playwright'));
  try {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    candidates.push(path.join(globalRoot, 'playwright'));
    candidates.push(path.join(globalRoot, '@playwright/cli/node_modules/playwright'));
  } catch (e) { /* ignore */ }
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* ignore */ }
  }
  console.error('\x1b[31m找不到 playwright。\x1b[0m 请先安装：\n  npm i -D playwright\n  npx playwright install chromium\n');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 页面内采集（序列化后注入浏览器执行，禁止引用 Node 作用域变量）
// ---------------------------------------------------------------------------
// 在注入算法前采集「文章原始写法」，避免算法重写 style/cssText 后丢失证据
const SNAPSHOT = ({ selectors }) => {
  const root = document.querySelector(selectors.root);
  if (!root) return [];
  const rows = [];
  [root, ...root.querySelectorAll('*')].forEach((el, idx) => {
    const id = String(idx);
    el.setAttribute('data-dm-check-idx', id);
    const cs = getComputedStyle(el);
    const inline = el.getAttribute('style') || '';
    const bgi = cs.backgroundImage || '';
    const isSvg = typeof SVGElement !== 'undefined' && el instanceof SVGElement;
    const parentIsSvg = typeof SVGElement !== 'undefined' && el.parentElement instanceof SVGElement;
    rows.push({
      idx: id,
      inline: inline.slice(0, 160),
      bgi: bgi.slice(0, 160),
      hasImportant: /!important/i.test(inline),
      hasNoDark: !!(el.hasAttribute && el.hasAttribute('data-no-dark')),
      whiteTag: ['MPCPS', 'IFRAME'].indexOf(el.tagName) > -1,
      isSvg: isSvg && !parentIsSvg,
      position: cs.position,
      hasGradient: /gradient\(/i.test(bgi) && !/url\(/i.test(bgi),
      hasUrlBg: /url\(/i.test(bgi),
    });
  });
  return rows;
};

// ---------------------------------------------------------------------------
// 页面内分析（序列化后注入浏览器执行，禁止引用 Node 作用域变量）
// ---------------------------------------------------------------------------
const ANALYZE = ({ selectors, snapshot }) => {
  const MAX_ISSUES = 300;
  const SEV_ORDER = { critical: 0, high: 1, medium: 2, info: 3 };
  const SNAP = {};
  (snapshot || []).forEach((s) => { SNAP[s.idx] = s; });

  const parse = (c) => {
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  const ratio = (a, b) => {
    const l1 = lum(a); const l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const rgb = (c) => `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;

  const root = document.querySelector(selectors.root);
  if (!root) return { error: `找不到正文容器 ${selectors.root}` };

  // 深色兜底底色：算法默认 defaultDarkBgColor = #191919
  const PAGE_BG = { r: 25, g: 25, b: 25, a: 1 };

  const effBg = (el) => {
    let cur = el;
    let acc = null;
    while (cur && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        return { color: acc ? blend(acc, PAGE_BG) : PAGE_BG, el: cur, onImg: true };
      }
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) {
        if (c.a >= 0.999) {
          acc = acc ? blend(acc, c) : c;
          return { color: acc, el: cur, onImg: false };
        }
        acc = acc ? blend(acc, c) : c;
      }
      cur = cur.parentElement;
    }
    return { color: acc ? blend(acc, PAGE_BG) : PAGE_BG, el: null, onImg: false };
  };

  const pathOf = (el) => {
    const arr = [];
    let cur = el;
    for (let i = 0; i < 4 && cur && cur !== root; i++) {
      const tools = cur.getAttribute && cur.getAttribute('data-tools');
      const ign = cur.getAttribute && cur.getAttribute('data-ignore-dm');
      arr.push(cur.tagName.toLowerCase() + (tools ? `[${tools}]` : '') + (ign ? `{ignore:${ign}}` : ''));
      cur = cur.parentElement;
    }
    return arr.join(' < ');
  };

  const out = {
    rootColor: getComputedStyle(root).color,
    nodeCount: 0,
    lightBlock: [],
    lowContrast: [],
    ignoreDm: [],
    images: [],
    validate: [],
    issues: [],
    issuesTotal: 0,
    issuesTruncated: false,
    summary: {},
  };

  const addIssue = (type, severity, el, evidence) => {
    out.issues.push({
      type,
      severity,
      tag: el ? el.tagName.toLowerCase() : '',
      path: el ? pathOf(el) : '',
      text: el ? (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40) : '',
      inline: el ? (el.getAttribute('style') || '').slice(0, 160) : '',
      evidence,
    });
  };

  const all = [root, ...root.querySelectorAll('*')];
  out.nodeCount = all.length;

  all.forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;

    const flags = SNAP[el.getAttribute('data-dm-check-idx')] || {};
    const inline = flags.inline || (el.getAttribute('style') || '').slice(0, 160);
    const shortText = (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40);
    const shortPath = pathOf(el);

    // 内容侧写法检查：基于转换前的原始内联样式，且只报最外层 SVG
    if (flags.hasImportant) {
      addIssue('inline-important', 'medium', el, { reason: '内联 !important 会使平台公共样式失效，算法依赖 !important 覆盖' });
    }
    if (flags.hasNoDark) {
      addIssue('skip-whitelist', 'info', el, { reason: 'data-no-dark 属性会跳过当前节点转换' });
    }
    if (flags.whiteTag) {
      addIssue('skip-whitelist', 'info', el, { reason: '默认白名单标签，整棵子树不参与转换' });
    }
    if (flags.isSvg) {
      addIssue('svg-skipped', 'medium', el, { reason: 'SVG 不参与转换，黑色笔画在深色底上可能不可见' });
    }
    if (/^(absolute|fixed)$/.test(flags.position || '')) {
      addIssue('absolute-positioned', 'info', el, { reason: '绝对定位可能破坏 DFS 视觉顺序，背景色继承按 DOM 顺序计算' });
    }

    const ign = el.getAttribute('data-ignore-dm');
    if (ign) {
      out.ignoreDm.push({ tag: el.tagName.toLowerCase(), rule: ign, path: shortPath });
      addIssue('ignore-dm', 'info', el, { rule: ign, reason: '该节点声明忽略 validate 规则' });
    }

    const bg = effBg(el);

    // 1) 深色下仍是浅底的块（算法应转未转）
    if (!bg.onImg && bg.el && lum(bg.color) > 0.5) {
      out.lightBlock.push({
        tag: el.tagName.toLowerCase(), path: shortPath, bg: rgb(bg.color), text: shortText, inline,
      });
      addIssue('light-block', 'high', el, {
        bg: rgb(bg.color), reason: '深色下有效底色仍为浅色（算法应转未转或节点被跳过）',
      });
    }

    const hasText = Array.prototype.some.call(el.childNodes, (n) => n.nodeType === 3 && n.nodeValue.replace(/\s/g, '').length);
    if (!hasText) return;

    // 2) 有直接文本的节点做 WCAG 对比度检查
    const fgRaw = parse(cs.color);
    if (fgRaw) {
      const fg = fgRaw.a < 1 ? blend(fgRaw, bg.color) : fgRaw;
      const r = ratio(fg, bg.color);
      if (r < 4.5) {
        out.lowContrast.push({
          ratio: Number(r.toFixed(2)), tag: el.tagName.toLowerCase(), path: shortPath,
          color: cs.color, bg: rgb(bg.color), onImg: bg.onImg, text: shortText, inline,
        });
        const severity = r < 2 ? 'critical' : r < 3 ? 'high' : 'medium';
        // 落在背景图/渐变上的底色是估算值，降一级并标记需看截图，避免把误报排到最前
        const downgraded = bg.onImg ? { critical: 'high', high: 'medium', medium: 'info' }[severity] : severity;
        addIssue('low-contrast', downgraded, el, {
          ratio: Number(r.toFixed(2)), color: cs.color, bg: rgb(bg.color), onImg: bg.onImg,
          needsVisualCheck: !!bg.onImg,
          reason: bg.onImg ? '文字落在背景图/渐变区域，估算底色可能与图案不符' : 'WCAG 对比度低于 4.5:1',
        });
      }
    }

    // 3) 文字落在渐变 / 背景图区域（基于转换前的原始写法）
    if (flags.hasGradient) {
      addIssue('text-on-gradient', 'medium', el, {
        backgroundImage: flags.bgi, reason: '文字背景渐变会被 mix 成纯色，渐变装饰丢失',
      });
    }
    if (flags.hasUrlBg) {
      addIssue('text-on-bgimage', 'info', el, {
        backgroundImage: flags.bgi, reason: '背景图不反色，靠补色机制兜底，实际底色需看截图',
      });
    }
    if (bg.onImg) {
      addIssue('text-under-bgimage', 'info', el, {
        reason: '文字落在祖先背景图区域内，底色取决于图案，需看 D-*.png 人工确认',
      });
    }
  });

  out.lowContrast.sort((a, b) => a.ratio - b.ratio);

  // 4) 图片：算法不做内容识别，只能统计 + 人工看截图
  out.images = [...root.querySelectorAll('img')].map((img) => ({
    src: (img.getAttribute('data-src') || img.currentSrc || img.src || '').slice(0, 120),
    w: img.naturalWidth,
    h: img.naturalHeight,
  }));

  // 5) 算法自带的校验器（默认 minContrast=1.5，且只在比 Light Mode 更差时告警）
  try {
    out.validate = (window.Darkmode.validate(root) || []).map((r) => ({
      key: r.key,
      msg: r.violateRules,
      tag: r.dom.tagName.toLowerCase(),
      text: (r.dom.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
      path: pathOf(r.dom),
      inline: (r.dom.getAttribute('style') || '').slice(0, 160),
    }));
    out.validate.forEach((v) => {
      out.issues.push({
        type: `validate:${v.key}`,
        severity: v.key === 'darkmode-low-contrast' ? 'high' : 'medium',
        tag: v.tag, path: v.path, text: v.text, inline: v.inline,
        evidence: { msg: v.msg, reason: 'Darkmode.validate() 判定转换后效果不达标' },
      });
    });
  } catch (e) {
    out.validate = [{ key: 'error', msg: String(e && e.message) }];
  }

  // 6) 汇总：按严重度保留前 MAX_ISSUES 条，避免长文章报告爆炸
  out.issuesTotal = out.issues.length;
  out.issues.sort((a, b) => (SEV_ORDER[a.severity] - SEV_ORDER[b.severity])
    || ((a.evidence && a.evidence.ratio) || 99) - ((b.evidence && b.evidence.ratio) || 99));
  out.issuesTruncated = out.issues.length > MAX_ISSUES;
  out.issues = out.issues.slice(0, MAX_ISSUES);

  const bySeverity = { critical: 0, high: 0, medium: 0, info: 0 };
  const byType = {};
  out.issues.forEach((i) => {
    bySeverity[i.severity] += 1;
    byType[i.type] = (byType[i.type] || 0) + 1;
  });
  out.summary = {
    issuesTotal: out.issuesTotal,
    issuesTruncated: out.issuesTruncated,
    bySeverity,
    byType,
    lightBlock: out.lightBlock.length,
    lowContrast: out.lowContrast.length,
    lowContrastOnImage: out.lowContrast.filter((x) => x.onImg).length,
    ignoreDm: out.ignoreDm.length,
    images: out.images.length,
    validate: out.validate.length,
  };

  return out;
};

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
(async () => {
  if (!TARGET) {
    console.error('\x1b[31m缺少文章 URL。\x1b[0m\n用法：node dm-check.js <url> [选项]  或  node dm-check.js --file <path>');
    process.exit(1);
  }
  if (!ALGO_SOURCE.repo && !PKG) {
    console.error('\x1b[31m未找到 mp-darkmode 算法仓库，也未指定 npm 包版本。\x1b[0m', '\n用 --repo <path> / MP_DARKMODE_REPO 指定本地仓库，或用 --pkg mp-darkmode@<version> 指定版本；可用 MP_DARKMODE_SEARCH_DIRS 扩展自动搜索目录。');
    process.exit(1);
  }
  if (!BUNDLE || !fs.existsSync(BUNDLE)) {
    console.error(`\x1b[31m找不到转换算法产物：${BUNDLE || '(未指定)'}\x1b[0m\n在 mp-darkmode 仓库执行 npm run pub，用 --bundle 指定产物，或用 --pkg mp-darkmode@<version> 拉取指定版本`);
    process.exit(1);
  }
  if (!ALGO_SOURCE.srcAvailable) {
    console.warn('\x1b[33m当前来源不含 src/（npm 包只发布 dist + docs），符号级归因受限；report.json 的 meta.algorithmSource 已标注。\x1b[0m');
  }
  console.log(`算法来源：${ALGO_SOURCE.kind}${ALGO_SOURCE.pkg ? ' @' + (ALGO_SOURCE.pkg.version || ALGO_SOURCE.pkg.spec) : ''}${ALGO_SOURCE.repo ? ' repo=' + ALGO_SOURCE.repo + '@' + (ALGO_SOURCE.repoVersion || '?') : ''}${ALGO_SOURCE.srcAvailable ? '（含源码）' : '（不含 src）'}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const { chromium } = resolvePlaywright();
  const lib = fs.readFileSync(BUNDLE, 'utf8');
  const darkCss = DARK_CSS_PATH ? fs.readFileSync(DARK_CSS_PATH, 'utf8') : '';

  const browser = await chromium.launch();
  const result = {
    url: URL_ARG || (FILE_ARG ? path.resolve(FILE_ARG) : '(local file)'),
    selector: SELECTOR,
    viewport: VIEWPORT,
    bundle: BUNDLE,
    startedAt: new Date().toISOString(),
    meta: {
      tool: 'dm-check skill',
      version: VERSION,
      skillDir: SKILL_DIR,
      repo: REPO,
      algorithmSource: ALGO_SOURCE,
      bundle: BUNDLE,
      darkCss: DARK_CSS_PATH,
      source: TARGET,
      note: '报告由 mp-darkmode dist 产物注入生成，结论需结合 references/diagnosis.md 与源码归因',
    },
  };

  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, userAgent: UA, isMobile: true, hasTouch: true, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(TARGET, { waitUntil: 'load', timeout: 60000 });
    // 公众号图片走 data-src 懒加载，强制拉起来，否则截图全是占位图
    await page.evaluate(async ({ sel }) => {
      const fix = () => document.querySelectorAll(`${sel} img`).forEach((img) => {
        const s = img.getAttribute('data-src');
        if (s && img.src !== s) img.src = s;
      });
      fix();
      const h = document.body.scrollHeight;
      for (let y = 0; y < h; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 70));
        fix();
      }
      window.scrollTo(0, 0);
    }, { sel: SELECTOR });
    try {
      await page.waitForFunction((sel) => [...document.querySelectorAll(`${sel} img`)].every((i) => i.complete && i.naturalWidth > 1), SELECTOR, { timeout: 25000 });
    } catch (e) { /* 有图挂了也继续 */ }
    return { ctx, page };
  };

  const shotMeta = [];
  const shoot = async (page, prefix, contentBox) => {
    for (let i = 0; i < SEG_MAX; i++) {
      await page.evaluate((y) => window.scrollTo(0, y), i * SEG_STEP);
      await page.waitForTimeout(220);
      const state = await page.evaluate(() => ({
        y: window.scrollY,
        atBottom: window.scrollY + window.innerHeight >= document.body.scrollHeight - 2,
      }));
      const file = `${prefix}-${String(i).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(OUT_DIR, file) });
      // 该屏与正文的纵向重叠区间：多模态复核只挑正文屏、只判断正文区
      const contentTop = contentBox ? Math.max(state.y, contentBox.top) : state.y;
      const contentBottom = contentBox ? Math.min(state.y + VIEWPORT.height, contentBox.bottom) : state.y + VIEWPORT.height;
      const overlap = contentBottom > contentTop;
      shotMeta.push({
        file, prefix, index: i, scrollY: state.y,
        overlapsContent: overlap,
        contentRange: overlap ? [Math.round(contentTop - state.y), Math.round(contentBottom - state.y)] : null,
      });
      if (state.atBottom) return i + 1;
    }
    return SEG_MAX;
  };

  // ---- Light ----
  process.stdout.write('Light Mode 截图 ... ');
  let { ctx, page } = await newPage();
  // 正文容器在页面中的绝对纵向范围（两页结构一致，取一次即可）
  const contentBox = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY, height: rect.height };
  }, SELECTOR);
  const lightShots = await shoot(page, 'L', contentBox);
  result.light = { shots: lightShots };
  await ctx.close();
  console.log(`\x1b[32m${lightShots} 屏\x1b[0m`);

  // ---- Dark ----
  process.stdout.write('Dark Mode 转换 + 截图 ... ');
  ({ ctx, page } = await newPage());
  if (darkCss) {
    // 把客户端 dark.css 的 media query 打开，模拟微信客户端深色环境
    await page.addStyleTag({ content: darkCss.replace(/@media \(prefers-color-scheme: dark\)\s*\{/, '@media all {') });
    await page.addStyleTag({ content: 'html, body, #page-content, #img-content, .rich_media, .rich_media_area_primary, .rich_media_area_primary_inner { background-color:#191919 !important; }' });
    await page.evaluate(() => {
      document.querySelector('#page-content')?.classList.add('article_dark');
      document.body.classList.add('article_dark');
    });
  }
  const snapshot = await page.evaluate(SNAPSHOT, { selectors: { root: SELECTOR } });
  await page.addScriptTag({ content: lib });
  const runInfo = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return { error: `找不到 ${sel}` };
    try {
      window.Darkmode.run([root, ...root.querySelectorAll('*')], { mode: 'dark' });
      return { ok: true };
    } catch (e) {
      return { error: String(e && e.message) };
    }
  }, SELECTOR);
  await page.waitForTimeout(1200);
  result.dark = { run: runInfo, ...(await page.evaluate(ANALYZE, { selectors: { root: SELECTOR }, snapshot })) };
  result.dark.shots = await shoot(page, 'D', contentBox);
  if (!KEEP_OPEN) await ctx.close();
  console.log(`\x1b[32m${result.dark.shots} 屏\x1b[0m`);

  if (!KEEP_OPEN) await browser.close();
  result.finishedAt = new Date().toISOString();

  // ---------------------------------------------------------------------------
  // 输出
  // ---------------------------------------------------------------------------
  result.contentBox = contentBox;
  result.shots = shotMeta;
  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(result, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'report.html'), renderHtml(result), 'utf8');
  // 纯视觉判读清单：只含正文屏截图，刻意不含量化结果，避免视觉判断被数值锚定
  const visualPairs = shotMeta
    .filter((s) => s.prefix === 'D' && s.overlapsContent)
    .map((s) => ({
      index: s.index,
      light: `L-${String(s.index).padStart(2, '0')}.png`,
      dark: s.file,
      scrollY: s.scrollY,
      contentRange: s.contentRange,
    }));
  fs.writeFileSync(path.join(OUT_DIR, 'visual-shots.json'), JSON.stringify({
    url: result.url,
    selector: SELECTOR,
    viewport: VIEWPORT,
    contentBox,
    note: '纯视觉判读清单：只含正文屏截图与正文区间，不含量化结果。先据此独立判断文字可读性，再读 report.json 做多角度对照。',
    pairs: visualPairs,
  }, null, 2), 'utf8');
  console.log(`纯视觉判读清单：${path.join(OUT_DIR, 'visual-shots.json')}（不含量化结果，供独立盲判）`);

  const d = result.dark;
  const s = d.summary || {};
  console.log('\n================ 结果 ================');
  if (runInfo.error) console.log(`\x1b[31m算法运行失败：${runInfo.error}\x1b[0m`);
  console.log(`正文节点数        : ${d.nodeCount}`);
  console.log(`问题总数          : ${s.issuesTotal || 0}（critical ${s.bySeverity?.critical || 0} / high ${s.bySeverity?.high || 0} / medium ${s.bySeverity?.medium || 0} / info ${s.bySeverity?.info || 0}${s.issuesTruncated ? '，报告保留前 300 条' : ''}）`);
  console.log(`残留浅色底块      : ${d.lightBlock.length}`);
  console.log(`低对比度文本(<4.5): ${d.lowContrast.length}（其中落在渐变/背景图内 ${d.lowContrast.filter((x) => x.onImg).length}）`);
  console.log(`图片数(需看截图)  : ${d.images.length}`);
  console.log(`validate() 告警   : ${d.validate.length}`);
  if (d.issues && d.issues.length) {
    console.log('\n最严重的 10 条：');
    d.issues.slice(0, 10).forEach((x) => {
      const ev = x.evidence && x.evidence.ratio ? ` ratio=${x.evidence.ratio}` : '';
      console.log(`  [${x.severity}] ${x.type}${ev} <${x.tag}> ${x.text}`);
      console.log(`         ${x.path}`);
    });
  }
  const contentShots = shotMeta.filter((s) => s.prefix === 'D' && s.overlapsContent).length;
  console.log(`正文相关 Dark 截图: ${contentShots} 屏（report.json 的 shots[] 标注每屏正文区间）`);
  console.log(`\n报告：${path.join(OUT_DIR, 'report.html')}`);
  console.log(`数据：${path.join(OUT_DIR, 'report.json')}`);
  console.log(`截图：${OUT_DIR}/L-*.png（Light）、D-*.png（Dark）`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// ---------------------------------------------------------------------------
// HTML 报告
// ---------------------------------------------------------------------------
function renderHtml(r) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const d = r.dark || {};
  const lc = d.lowContrast || [];
  const lb = d.lightBlock || [];
  const issues = d.issues || [];

  const rows = lc.map((x) => `
      <tr class="${x.onImg ? 'on-img' : ''}">
        <td class="num ${x.ratio < 2 ? 'bad' : x.ratio < 3 ? 'mid' : ''}">${x.ratio}</td>
        <td><code>${esc(x.tag)}</code><br><span class="muted">${esc(x.path)}</span></td>
        <td>${esc(x.color)}<br><span class="muted">on ${esc(x.bg)}${x.onImg ? '（背景图/渐变）' : ''}</span></td>
        <td>${esc(x.text)}</td>
      </tr>`).join('');

  const lbRows = lb.map((x) => `
      <tr>
        <td><code>${esc(x.tag)}</code><br><span class="muted">${esc(x.path)}</span></td>
        <td>${esc(x.bg)}</td>
        <td>${esc(x.text)}</td>
      </tr>`).join('');

  const issueRows = issues.slice(0, 150).map((x) => `
      <tr>
        <td><code>${esc(x.type)}</code><br><span class="muted">${esc(x.severity)}</span></td>
        <td><code>${esc(x.tag)}</code><br><span class="muted">${esc(x.path)}</span></td>
        <td>${esc(JSON.stringify(x.evidence || {}).slice(0, 220))}</td>
        <td>${esc(x.text)}</td>
      </tr>`).join('');

  const shots = (prefix, n) => Array.from({ length: n || 0 }, (_, i) => `<img src="${prefix}-${String(i).padStart(2, '0')}.png">`).join('');
  const sum = d.summary || {};
  const algo = r.meta && r.meta.algorithmSource;
  const algoLabel = algo ? [algo.kind, algo.pkg && ('@' + (algo.pkg.version || algo.pkg.spec)), algo.repoVersion && ('repo@' + algo.repoVersion), algo.srcAvailable ? '含源码' : '不含 src'].filter(Boolean).join(' ') : '未标注';

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>Dark Mode 体检报告</title>
<style>
  body{margin:0;padding:24px;background:#111;color:#ddd;font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
  h1{font-size:20px;margin:0 0 4px} a{color:#7d90a9}
  .meta{color:#888;font-size:12px;margin-bottom:20px;word-break:break-all}
  .cards{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:24px}
  .card{background:#1c1c1c;border:1px solid #2c2c2c;border-radius:10px;padding:14px 18px;min-width:140px}
  .card b{display:block;font-size:24px;font-weight:600}
  .card span{color:#888;font-size:12px}
  .card.warn b{color:#f0a020}
  table{width:100%;border-collapse:collapse;margin:8px 0 28px;background:#181818;border-radius:8px;overflow:hidden}
  th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #262626;vertical-align:top}
  th{background:#202020;font-weight:500;color:#aaa;font-size:12px}
  tr.on-img td{background:#1e1a14}
  .num{font-variant-numeric:tabular-nums;font-weight:600}
  .num.bad{color:#ff5f56}.num.mid{color:#f0a020}
  .muted{color:#777;font-size:12px}
  .shots{display:flex;gap:10px;overflow-x:auto;padding-bottom:10px}
  .shots img{width:260px;border-radius:8px;border:1px solid #2c2c2c;flex:0 0 auto}
  section{margin-bottom:28px}
  h2{font-size:15px;color:#bbb;border-left:3px solid #444;padding-left:8px}
  code{background:#242424;padding:1px 5px;border-radius:4px;font-size:12px;word-break:break-all}
</style></head>
<body>
  <h1>Dark Mode 体检报告</h1>
  <div class="meta">${esc(r.url)}<br>正文选择器 ${esc(r.selector)} · 视口 ${r.viewport.width}×${r.viewport.height} · 产物 ${esc(r.bundle)} · ${esc(r.finishedAt)}<br>源码仓库 ${esc(r.meta?.repo || '未定位（归因受限）')}<br>算法来源 ${esc(algoLabel)}</div>

  <div class="cards">
    <div class="card"><b>${d.nodeCount || 0}</b><span>正文节点</span></div>
    <div class="card ${(sum.bySeverity?.critical || 0) + (sum.bySeverity?.high || 0) ? 'warn' : ''}"><b>${(sum.bySeverity?.critical || 0) + (sum.bySeverity?.high || 0)}</b><span>严重问题(critical+high)</span></div>
    <div class="card"><b>${sum.issuesTotal || 0}</b><span>问题总数</span></div>
    <div class="card ${lb.length ? 'warn' : ''}"><b>${lb.length}</b><span>残留浅色底块</span></div>
    <div class="card ${lc.filter((x) => !x.onImg).length ? 'warn' : ''}"><b>${lc.filter((x) => !x.onImg).length}</b><span>低对比度文本</span></div>
    <div class="card ${lc.filter((x) => x.onImg).length ? 'warn' : ''}"><b>${lc.filter((x) => x.onImg).length}</b><span>背景图/渐变上低对比</span></div>
    <div class="card"><b>${(d.validate || []).length}</b><span>validate() 告警</span></div>
  </div>

  <section><h2>问题清单（按严重度，最多展示 150 条）</h2>
  ${issues.length ? `<table><tr><th>类型</th><th>节点</th><th>证据</th><th>文本</th></tr>${issueRows}</table>` : '<p class="muted">无</p>'}
  </section>

  ${lb.length ? `<section><h2>残留浅色底块（算法应转未转）</h2>
  <table><tr><th>节点</th><th>背景色</th><th>文本</th></tr>${lbRows}</table></section>` : ''}

  <section><h2>低对比度文本（&lt; 4.5:1，按对比度升序）</h2>
  ${lc.length ? `<table><tr><th>对比度</th><th>节点</th><th>颜色</th><th>文本</th></tr>${rows}</table>` : '<p class="muted">无</p>'}
  </section>

  <section><h2>Dark Mode 截图</h2><div class="shots">${shots('D', d.shots)}</div></section>
  <section><h2>Light Mode 截图（基准）</h2><div class="shots">${shots('L', r.light && r.light.shots)}</div></section>
</body></html>`;
}
