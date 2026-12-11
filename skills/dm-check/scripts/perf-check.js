#!/usr/bin/env node
/**
 * @name dm-check 运行时开销测量
 *
 * 用法：
 *   node perf-check.js <out-dir> [--repeat N] [--batch N] [--no-second-fast]
 *
 * <out-dir>   体检输出目录，读取其中的 report.json（URL / 选择器 / 视口 / 产物 / 深色 CSS）
 * --repeat    每组测量重复次数，默认 1；大于 1 时耗时取中位数
 * --batch     秒开每批 append 的顶层节点数，默认 1
 * --no-second-fast   跳过秒开测量（长文很慢时）
 *
 * 产出 <out-dir>/perf.json：
 *   H5：run 耗时、validate 耗时
 *   秒开：离屏 run + 分批 clone/append + 每批 convertBg 的总耗时与分批明细
 *   内存：CDP Runtime.getHeapUsage / Performance.getMetrics 的基线、转换后、结束后采样，
 *         以及分批过程中的堆峰值；附注入的 DM 样式表与 CSS 规则数
 *
 * 所有耗时是页面内 performance.now() 的真实转换耗时（不含截图与报告生成）。
 * 内存采样依赖 Chromium CDP；不可用时 heap 为 null 并注明原因，不伪造数值。
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SKILL_DIR = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const getOpt = (names, def) => {
  for (let i = 0; i < argv.length; i++) if (names.indexOf(argv[i]) > -1) return argv[i + 1];
  return def;
};
if (!argv.length || argv.indexOf('-h') > -1 || argv.indexOf('--help') > -1) {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#![^\n]*\n/, '').replace(/^\/\*\*?/, '').replace(/^ \* ?/gm, ''));
  process.exit(0);
}
const OUT = path.resolve(argv[0]);
const REPORT_PATH = path.join(OUT, 'report.json');
if (!fs.existsSync(REPORT_PATH)) {
  console.error('找不到 report.json：' + REPORT_PATH + '\n先运行 dm-check.js 生成体检产物');
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
const REPEAT = Math.max(1, Number(getOpt(['--repeat'], 1)) || 1);
const BATCH_SIZE = Math.max(1, Number(getOpt(['--batch'], 1)) || 1);
const NO_SECOND_FAST = argv.indexOf('--no-second-fast') > -1;
const TARGET = (report.meta && report.meta.source) || report.url;
const SELECTOR = report.selector || '#js_content';
const WIDTH = (report.viewport && report.viewport.width) || 390;
const BUNDLE = report.bundle;
const DARK_CSS = (report.meta && report.meta.darkCss) || path.join(SKILL_DIR, 'assets/dark.css');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49(0x18003128) NetType/WIFI Language/zh_CN';

function resolvePlaywright() {
  const candidates = [];
  try { candidates.push(require.resolve('playwright')); } catch (e) { /* ignore */ }
  try {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    candidates.push(path.join(globalRoot, 'playwright'));
    candidates.push(path.join(globalRoot, '@playwright/cli/node_modules/playwright'));
  } catch (e) { /* ignore */ }
  for (const c of candidates) { try { return require(c); } catch (e) { /* ignore */ } }
  console.error('找不到 playwright，请先安装：npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const METRIC_KEYS = ['JSHeapUsedSize', 'Nodes', 'Documents', 'JSEventListeners', 'LayoutCount', 'RecalcStyleCount'];

async function sample(cdp, page, label) {
  let heap = null;
  let metrics = null;
  if (cdp) {
    try {
      const h = await cdp.send('Runtime.getHeapUsage');
      heap = { usedSize: h.usedSize, totalSize: h.totalSize };
    } catch (e) { /* CDP 不可用时留空 */ }
    try {
      const m = await cdp.send('Performance.getMetrics');
      metrics = {};
      m.metrics.forEach((x) => { if (METRIC_KEYS.indexOf(x.name) > -1) metrics[x.name] = x.value; });
    } catch (e) { /* ignore */ }
  }
  const dom = await page.evaluate(() => {
    const styles = Array.from(document.querySelectorAll('style[id^="js_darkmode_style__"]'));
    let rules = 0;
    styles.forEach((s) => { try { rules += s.sheet ? s.sheet.cssRules.length : 0; } catch (e) { /* ignore */ } });
    const pm = performance.memory;
    return {
      nodes: document.getElementsByTagName('*').length,
      dmStyles: styles.length,
      dmRules: rules,
      perfMemory: pm ? { usedJSHeapSize: pm.usedJSHeapSize, totalJSHeapSize: pm.totalJSHeapSize, jsHeapSizeLimit: pm.jsHeapSizeLimit } : null,
    };
  });
  return Object.assign({ label, heap, metrics }, dom);
}

const heapOf = (s) => (s && s.heap && s.heap.usedSize) || 0;
const delta = (a, b) => (heapOf(a) && heapOf(b)) ? heapOf(b) - heapOf(a) : null;
const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const round = (n) => Number(n.toFixed(2));

// 页内：H5 的 run，与 validate 分开以便分别采样内存
const H5_RUN = (sel) => {
  const root = document.querySelector(sel);
  if (!root) return { error: '找不到 ' + sel };
  const nodes = [root].concat(Array.from(root.querySelectorAll('*')));
  const t = performance.now();
  window.Darkmode.run(nodes, { mode: 'dark' });
  return { runMs: Number((performance.now() - t).toFixed(2)), nodes: nodes.length };
};
const H5_VALIDATE = (sel) => {
  const root = document.querySelector(sel);
  const t = performance.now();
  let count = -1;
  try { count = (window.Darkmode.validate(root) || []).length; } catch (e) { /* ignore */ }
  return { validateMs: Number((performance.now() - t).toFixed(2)), validateCount: count };
};

// 页内：秒开阶段 1，离屏 DOM + init(delayBgJudge) + run
const SF_SETUP = (args) => {
  const container = document.querySelector(args.sel);
  if (!container) return { error: '找不到 ' + args.sel };
  const offscreen = document.createElement('div');
  offscreen.id = 'dm_check_offscreen';
  offscreen.className = container.className;
  // 仅复制当前页面自身的正文 DOM 用于离屏模拟（与 test/modules/secondfast.ts 一致），非外部输入
  offscreen.innerHTML = container.innerHTML;
  container.replaceChildren();
  const offscreenNodes = Array.from(offscreen.querySelectorAll('*'));
  window.Darkmode.init({
    mode: 'dark',
    whitelist: { attribute: ['data-no-dark'] },
    needJudgeFirstPage: false,
    delayBgJudge: true,
    container: container,
  });
  const t = performance.now();
  window.Darkmode.run(offscreenNodes);
  const runMs = performance.now() - t;
  // cloneNode 不复制挂在 JS 属性上的 expando，逐节点复制自有属性
  window.__dmClone = (node) => {
    const twin = node.cloneNode(true);
    const srcNodes = [node].concat(Array.from(node.querySelectorAll('*')));
    const dstNodes = [twin].concat(Array.from(twin.querySelectorAll('*')));
    for (let i = 0; i < srcNodes.length; i++) {
      Object.getOwnPropertyNames(srcNodes[i]).forEach((key) => { dstNodes[i][key] = srcNodes[i][key]; });
    }
    return twin;
  };
  window.__dmOffscreen = offscreen;
  return {
    runMs: Number(runMs.toFixed(2)),
    offscreenNodes: offscreenNodes.length,
    batches: Math.ceil(offscreen.children.length / args.batchSize),
    batchSize: args.batchSize,
  };
};
// 页内：秒开阶段 2，单批 clone + append + convertBg
const SF_BATCH = (args) => {
  const container = document.querySelector(args.sel);
  const offscreen = window.__dmOffscreen;
  const kids = Array.from(offscreen.children);
  const group = kids.slice(args.index * args.batchSize, (args.index + 1) * args.batchSize);
  const t = performance.now();
  let convertBgMs = 0;
  let cloneAppendMs = 0;
  group.forEach((src) => {
    const c0 = performance.now();
    const clone = window.__dmClone(src);
    container.appendChild(clone);
    const own = [clone].concat(Array.from(clone.querySelectorAll('*')));
    cloneAppendMs += performance.now() - c0;
    const c1 = performance.now();
    window.Darkmode.convertBg(own);
    convertBgMs += performance.now() - c1;
  });
  return {
    index: args.index,
    ms: Number((performance.now() - t).toFixed(2)),
    convertBgCallMs: Number(convertBgMs.toFixed(2)),
    cloneAppendMs: Number(cloneAppendMs.toFixed(2)),
    nodes: group.length,
  };
};

(async () => {
  if (!BUNDLE || !fs.existsSync(BUNDLE)) {
    console.error('找不到算法产物：' + BUNDLE);
    process.exit(1);
  }
  const { chromium } = resolvePlaywright();
  const lib = fs.readFileSync(BUNDLE, 'utf8');
  const darkCss = fs.existsSync(DARK_CSS) ? fs.readFileSync(DARK_CSS, 'utf8') : '';
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });

  async function prepare() {
    const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 844 }, deviceScaleFactor: 1, userAgent: UA, isMobile: true, hasTouch: true, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(TARGET, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate((sel) => {
      const fix = () => document.querySelectorAll(sel + ' img').forEach((img) => {
        const s = img.getAttribute('data-src');
        if (s && img.src !== s) img.src = s;
      });
      fix();
      const h = document.body.scrollHeight;
      for (let y = 0; y < h; y += 500) { window.scrollTo(0, y); fix(); }
      window.scrollTo(0, 0);
    }, SELECTOR);
    let cdp = null;
    try {
      cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
    } catch (e) { cdp = null; }
    if (darkCss) {
      await page.addStyleTag({ content: darkCss.replace(/@media \(prefers-color-scheme: dark\)\s*\{/, '@media all {') });
      await page.addStyleTag({ content: 'html, body, #page-content, #img-content, .rich_media, .rich_media_area_primary, .rich_media_area_primary_inner { background-color:#191919 !important; }' });
      await page.evaluate(() => {
        const p = document.querySelector('#page-content');
        if (p) p.classList.add('article_dark');
        document.body.classList.add('article_dark');
      });
    }
    return { ctx, page, cdp };
  }

  async function measureH5() {
    const { ctx, page, cdp } = await prepare();
    const baseline = await sample(cdp, page, 'baseline');
    await page.addScriptTag({ content: lib });
    const run = await page.evaluate(H5_RUN, SELECTOR);
    await page.waitForTimeout(300);
    const afterRun = await sample(cdp, page, 'afterRun');
    const val = await page.evaluate(H5_VALIDATE, SELECTOR);
    const afterValidate = await sample(cdp, page, 'afterValidate');
    await ctx.close();
    return {
      runMs: run.runMs || null, error: run.error || null, nodes: run.nodes,
      validateMs: val.validateMs, validateCount: val.validateCount,
      samples: { baseline, afterRun, afterValidate },
      heapDeltaBytes: delta(baseline, afterRun),
      heapAfterValidateBytes: heapOf(afterValidate),
    };
  }

  async function measureSecondFast() {
    const { ctx, page, cdp } = await prepare();
    const baseline = await sample(cdp, page, 'baseline');
    await page.addScriptTag({ content: lib });
    const setup = await page.evaluate(SF_SETUP, { sel: SELECTOR, batchSize: BATCH_SIZE });
    if (setup.error) { await ctx.close(); return { error: setup.error }; }
    const afterOffscreenRun = await sample(cdp, page, 'afterOffscreenRun');
    const batchRuns = [];
    let peakHeap = heapOf(afterOffscreenRun);
    for (let i = 0; i < setup.batches; i++) {
      const b = await page.evaluate(SF_BATCH, { sel: SELECTOR, index: i, batchSize: BATCH_SIZE });
      batchRuns.push(b);
      const s = await sample(cdp, page, 'batch-' + i);
      if (s.heap) peakHeap = Math.max(peakHeap, s.heap.usedSize);
    }
    const afterConvertBg = await sample(cdp, page, 'afterConvertBg');
    const liveNodes = await page.evaluate((sel) => {
      const root = document.querySelector(sel);
      return root ? 1 + root.querySelectorAll('*').length : 0;
    }, SELECTOR);
    await ctx.close();
    const convertBgMs = round(batchRuns.reduce((n, b) => n + b.ms, 0));
    return {
      runMs: setup.runMs,
      convertBgMs: convertBgMs,
      totalMs: round(setup.runMs + convertBgMs),
      cloneAppendMs: round(batchRuns.reduce((n, b) => n + b.cloneAppendMs, 0)),
      convertBgCallMs: round(batchRuns.reduce((n, b) => n + b.convertBgCallMs, 0)),
      batches: setup.batches,
      batchSize: BATCH_SIZE,
      offscreenNodes: setup.offscreenNodes,
      liveNodes: liveNodes,
      peakHeapBytes: peakHeap || null,
      heapDeltaBytes: delta(baseline, afterConvertBg),
      samples: { baseline, afterOffscreenRun, afterConvertBg },
      batchRuns: batchRuns,
    };
  }

  const h5Runs = [];
  const sfRuns = [];
  for (let i = 0; i < REPEAT; i++) {
    h5Runs.push(await measureH5());
    if (!NO_SECOND_FAST) sfRuns.push(await measureSecondFast());
  }
  await browser.close();

  const h5 = Object.assign({}, h5Runs[0], {
    runMs: median(h5Runs.map((r) => r.runMs).filter((x) => x != null)),
    validateMs: median(h5Runs.map((r) => r.validateMs).filter((x) => x != null)),
    runs: h5Runs,
  });
  const secondFast = sfRuns.length ? Object.assign({}, sfRuns[0], {
    runMs: median(sfRuns.map((r) => r.runMs).filter((x) => x != null)),
    convertBgMs: median(sfRuns.map((r) => r.convertBgMs).filter((x) => x != null)),
    totalMs: median(sfRuns.map((r) => r.totalMs).filter((x) => x != null)),
    runs: sfRuns,
  }) : null;

  const perf = {
    measured: true,
    environment: {
      node: process.version,
      platform: process.platform,
      chromium: browser.version(),
      repeats: REPEAT,
      batchSize: BATCH_SIZE,
      cdpAvailable: !!(h5.samples.baseline.heap),
      preciseMemoryFlag: true,
    },
    target: TARGET,
    selector: SELECTOR,
    bundle: BUNDLE,
    h5: h5,
    secondFast: secondFast,
    validate: { ms: h5.validateMs, resultCount: h5.validateCount },
    notes: [
      '耗时为页面内 performance.now() 的转换耗时，不含截图、报告生成与页面加载。',
      'H5 = Darkmode.run(nodes, {mode:dark})；秒开 = 离屏 run + 分批 clone/append + 每批 convertBg（对齐 test/modules/secondfast.ts）。',
      '内存为 CDP Runtime.getHeapUsage 的 usedSize（字节），delta = 转换后 - 基线；堆峰值只覆盖采样点。',
      REPEAT > 1 ? '耗时取 ' + REPEAT + ' 次中位数，samples 取自第一轮。' : '单次采样；做版本对比时建议 --repeat 3 取中位数。',
    ],
  };
  const target = path.join(OUT, 'perf.json');
  fs.writeFileSync(target, JSON.stringify(perf, null, 2), 'utf8');
  console.log('性能数据：' + target);
  console.log('H5 run: ' + perf.h5.runMs + ' ms | validate: ' + perf.validate.ms + ' ms | 堆增量: ' + perf.h5.heapDeltaBytes + ' B');
  if (secondFast) console.log('秒开 run+convertBg: ' + secondFast.totalMs + ' ms (run ' + secondFast.runMs + ' + convertBg ' + secondFast.convertBgMs + ', ' + secondFast.batches + ' 批) | 堆峰值: ' + secondFast.peakHeapBytes + ' B');
  if (!perf.environment.cdpAvailable) console.log('注意：CDP 不可用，堆数据为 null（未伪造）。');
})().catch((e) => { console.error(e); process.exit(1); });
