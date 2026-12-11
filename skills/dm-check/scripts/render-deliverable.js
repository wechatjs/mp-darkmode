#!/usr/bin/env node
/**
 * @name dm-check 交付文档生成器
 *
 * 用法：
 *   node render-deliverable.js <out-dir> [--analysis <path>] [--before <dir>]
 *
 * <out-dir>        体检输出目录（含 report.json / visual-shots.json / L-*.png / D-*.png）
 * --analysis       结构化判断结论 analysis.json，默认 <out-dir>/analysis.json
 * --before         验证闭环的基线输出目录，提供时自动并排展示修复前后截图与指标
 *
 * 产出 <out-dir>/deliverable.html：问题清单（含 L/D 截图）、归因结论、
 * 修复手段（仅已通过验证闭环的）、验证前后对比、待确认项、PR 预案。
 * 无 analysis.json 时生成骨架并标注待填写项，不伪造结论。
 */

const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const getOpt = (names, def) => {
  for (let i = 0; i < argv.length; i++) if (names.indexOf(argv[i]) > -1) return argv[i + 1];
  return def;
};
const OUT = path.resolve(argv[0] || '.');
const ANALYSIS_PATH = path.resolve(getOpt(['--analysis'], path.join(OUT, 'analysis.json')));
const BEFORE = getOpt(['--before'], null) ? path.resolve(getOpt(['--before'], null)) : null;

const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const report = readJson(path.join(OUT, 'report.json'));
if (!report) {
  console.error('找不到 report.json：' + path.join(OUT, 'report.json'));
  process.exit(1);
}
const shots = readJson(path.join(OUT, 'visual-shots.json')) || { pairs: [] };
const analysis = readJson(ANALYSIS_PATH);
const beforeReport = BEFORE ? readJson(path.join(BEFORE, 'report.json')) : null;
const beforeShots = BEFORE ? readJson(path.join(BEFORE, 'visual-shots.json')) : null;
const perf = readJson(path.join(OUT, 'perf.json'));

const rel = (dir, file) => dir ? esc(path.relative(OUT, path.join(dir, file))) : '';
const pairFor = (screen) => (shots.pairs || []).filter((p) => p.index === Number(screen))[0] || (shots.pairs || [])[0] || null;
const sum = (r) => (r && r.dark && r.dark.summary) || {};

function shotBlock(screen, label) {
  const p = pairFor(screen);
  if (!p) return '<p class="muted">无对应截图</p>';
  const range = p.contentRange ? p.contentRange.join(' - ') + 'px' : '整屏';
  return '<div class="shotpair"><div class="label">' + esc(label || ('屏 ' + p.index)) + ' · 正文区 ' + esc(range) + '</div>'
    + '<div class="duo"><figure><img src="' + esc(p.light) + '"><figcaption>Light · ' + esc(p.light) + '</figcaption></figure>'
    + '<figure><img src="' + esc(p.dark) + '"><figcaption>Dark · ' + esc(p.dark) + '</figcaption></figure></div></div>';
}

function beforeAfterBlock() {
  if (!BEFORE || !beforeReport || !beforeShots) return '<p class="muted">未提供 --before 基线目录，验证闭环的前后对比待补充。</p>';
  const a = sum(beforeReport), b = sum(report);
  const rows = [
    ['问题总数', a.issuesTotal, b.issuesTotal],
    ['critical + high', (a.bySeverity && a.bySeverity.critical || 0) + (a.bySeverity && a.bySeverity.high || 0), (b.bySeverity && b.bySeverity.critical || 0) + (b.bySeverity && b.bySeverity.high || 0)],
    ['低对比度文本', a.lowContrast, b.lowContrast],
    ['残留浅色底块', a.lightBlock, b.lightBlock],
  ].map((x) => '<tr><td>' + esc(x[0]) + '</td><td>' + esc(x[1]) + '</td><td>' + esc(x[2]) + '</td></tr>').join('');
  let html = '<table><tr><th>指标（仅辅助）</th><th>修复前</th><th>修复后</th></tr>' + rows + '</table>';
  html += '<p class="muted">数值下降不等于修复生效；最终以重新做的独立视觉盲判为准。</p>';
  const n = Math.min((beforeShots.pairs || []).length, (shots.pairs || []).length);
  for (let i = 0; i < n; i++) {
    const bp = beforeShots.pairs[i], ap = shots.pairs[i];
    html += '<div class="shotpair"><div class="label">屏 ' + i + ' · 修复前 / 修复后（Dark）</div><div class="duo">'
      + '<figure><img src="' + rel(BEFORE, bp.dark) + '"><figcaption>前 · ' + esc(bp.dark) + '</figcaption></figure>'
      + '<figure><img src="' + esc(ap.dark) + '"><figcaption>后 · ' + esc(ap.dark) + '</figcaption></figure></div></div>';
  }
  return html;
}

function perfBlock() {
  if (!perf) return '<p class="todo">未测量运行时开销：先运行 <code>node perf-check.js ' + esc(OUT) + '</code>，再重新生成。</p>';
  const h = perf.h5 || {}, s = perf.secondFast || {}, e = perf.environment || {};
  const v = perf.validate || {};
  const rows = [
    ['H5 · run', h.runMs, 'ms'],
    ['H5 · validate', v.ms, 'ms'],
    ['H5 · validate 告警数', v.resultCount, '条'],
    ['H5 · 堆增量（run 后 - 基线）', h.heapDeltaBytes, 'B'],
    ['秒开 · run + convertBg', s.totalMs == null ? '—' : s.totalMs, 'ms'],
    ['秒开 · 离屏 run', s.runMs, 'ms'],
    ['秒开 · convertBg（含 clone/append）', s.convertBgMs, 'ms'],
    ['秒开 · 批数', s.batches, '批'],
    ['秒开 · 堆峰值（采样点）', s.peakHeapBytes, 'B'],
    ['秒开 · 堆增量', s.heapDeltaBytes, 'B'],
  ].map((x) => '<tr><td>' + esc(x[0]) + '</td><td>' + esc(x[1] == null ? '—' : x[1]) + '</td><td>' + esc(x[2]) + '</td></tr>').join('');
  const env = 'Node ' + esc(e.node) + ' · Chromium ' + esc(e.chromium) + ' · 重复 ' + esc(e.repeats) + ' 次 · 每批 ' + esc(e.batchSize) + ' 个顶层节点 · CDP ' + (e.cdpAvailable ? '可用' : '不可用（堆数据为 null）');
  return '<table><tr><th>指标</th><th>数值</th><th>单位</th></tr>' + rows + '</table>'
    + '<p class="muted">' + env + '。口径与对比注意事项见 references/perf.md；数值下降不等于视觉改善，可读性仍以截图为准。</p>';
}

function issuesBlock() {
  if (!analysis || !(analysis.issues || []).length) {
    return '<p class="todo">待填写：在 ' + esc(ANALYSIS_PATH) + ' 写入 issues[]（见 references/deliverable.md）。</p>'
      + (shots.pairs || []).map((p) => shotBlock(p.index, '待判定 · 屏 ' + p.index)).join('');
  }
  return analysis.issues.map((it) => {
    const rows = [
      ['严重度', it.severity], ['纯视觉', it.visual], ['L→D 基准', it.lightToDark],
      ['量化数据', it.quantitative], ['置信度', it.confidence],
    ].map((x) => '<tr><th>' + esc(x[0]) + '</th><td>' + esc(x[1]) + '</td></tr>').join('');
    return '<article class="issue"><h3>#' + esc(it.id) + ' ' + esc(it.title) + '</h3>'
      + '<p class="muted">' + esc(it.position) + ' · 文本：' + esc(it.text) + '</p>'
      + '<table class="kv">' + rows + '</table>' + shotBlock(it.screen, '#' + it.id + ' 证据截图') + '</article>';
  }).join('');
}

function attributionBlock() {
  if (!analysis || !(analysis.attributions || []).length) return '<p class="todo">待填写：attributions[]（机制 / 源码位置 / 触发条件 / 判定）。</p>';
  return '<table><tr><th>#</th><th>机制</th><th>源码位置（符号名）</th><th>触发条件</th><th>判定</th></tr>'
    + analysis.attributions.map((a) => '<tr><td>#' + esc(a.issueId) + '</td><td>' + esc(a.mechanism) + '</td><td>' + esc(a.source) + '</td><td>' + esc(a.trigger) + '</td><td>' + esc(a.verdict) + '</td></tr>').join('') + '</table>';
}

function fixesBlock() {
  const verified = ((analysis && analysis.fixes) || []).filter((f) => f.verification && f.verification.status === 'verified');
  if (!verified.length) return '<p class="todo">暂无通过验证闭环的修复手段。未验证的候选修复已列入「待确认项」，不会作为结论给出。</p>';
  return verified.map((f) => '<article class="issue"><h3>#' + esc(f.issueId) + ' · ' + esc(f.side === 'algorithm' ? '算法侧' : '文章侧') + ' · 已验证</h3>'
    + '<p>' + esc(f.change) + '</p>'
    + '<p class="muted">目标：' + esc((f.files || []).join(', ')) + '</p>'
    + '<table class="kv">'
    + '<tr><th>验证前视觉</th><td>' + esc(f.verification.beforeVisual) + '</td></tr>'
    + '<tr><th>验证后视觉</th><td>' + esc(f.verification.afterVisual) + '</td></tr>'
    + '<tr><th>指标（辅助）</th><td>' + esc(f.verification.numeric) + '</td></tr>'
    + '<tr><th>验证产物</th><td>' + esc(f.verification.beforeReport) + ' → ' + esc(f.verification.afterReport) + '</td></tr>'
    + '</table></article>').join('');
}

function pendingBlock() {
  const pending = (analysis && analysis.pending) || [];
  const unverified = ((analysis && analysis.fixes) || []).filter((f) => !f.verification || f.verification.status !== 'verified');
  let html = '';
  if (!pending.length && !unverified.length) return '<p>无。</p>';
  if (pending.length) {
    html += '<h3>需要你确认的判断</h3><ol>' + pending.map((p) => '<li><b>' + esc(p.question) + '</b><br><span class="muted">原因：' + esc(p.why) + '</span><br>选项：' + esc((p.options || []).join(' / ')) + '<br>需要：' + esc(p.needs) + '</li>').join('') + '</ol>';
  }
  if (unverified.length) {
    html += '<h3>候选修复（未通过验证闭环，暂不作为结论）</h3><ul>' + unverified.map((f) => '<li>#' + esc(f.issueId) + ' ' + esc(f.change) + ' — 状态：' + esc(f.verification ? f.verification.status : '未验证') + '</li>').join('') + '</ul>';
  }
  html += '<p class="muted">请逐条回复确认；得到答复后更新 analysis.json 并重新生成本文档。未确认项不写入修复结论。</p>';
  return html;
}

function prBlock() {
  const fixes = (analysis && analysis.fixes) || [];
  const withPr = fixes.filter((f) => f.pr);
  if (!withPr.length) return '<p class="muted">暂无 PR 预案。</p>';
  return '<p class="warn">当前阶段只输出本 HTML 文档，不创建 PR、不推送、不修改主仓库工作树。以下内容供后续创建 PR 时直接使用。</p>'
    + '<table><tr><th>#</th><th>目标文件</th><th>改动</th><th>验证证据</th></tr>'
    + withPr.map((f) => '<tr><td>#' + esc(f.issueId) + '</td><td>' + esc(f.pr.target) + '</td><td>' + esc(f.pr.diff) + '</td><td>' + esc(f.pr.checks) + '</td></tr>').join('') + '</table>';
}

const c = (analysis && analysis.conclusion) || {};
const algo = (report.meta && report.meta.algorithmSource) || {};
const algoLabel = [algo.kind, algo.pkg && ('@' + (algo.pkg.version || algo.pkg.spec)), algo.repoVersion && ('repo@' + algo.repoVersion), algo.srcAvailable ? '含源码' : '不含 src'].filter(Boolean).join(' ');
const html = [
'<!doctype html>',
'<html lang="zh-CN"><head><meta charset="utf-8"><title>Dark Mode 交付文档</title>',
'<style>',
'body{margin:0;padding:28px;background:#111;color:#ddd;font:14px/1.7 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}',
'h1{font-size:22px;margin:0 0 6px}h2{font-size:17px;color:#bbb;border-left:3px solid #555;padding-left:9px;margin-top:34px}h3{font-size:15px;margin:18px 0 6px}',
'a{color:#8fb0d9}.meta{color:#888;font-size:12px;word-break:break-all;margin-bottom:20px}',
'.cards{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.card{background:#1b1b1b;border:1px solid #2c2c2c;border-radius:10px;padding:12px 16px;min-width:130px}.card b{display:block;font-size:22px}.card span{color:#888;font-size:12px}',
'table{width:100%;border-collapse:collapse;margin:10px 0 22px;background:#181818}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #262626;vertical-align:top}th{background:#202020;color:#aaa;font-size:12px}table.kv th{width:130px}',
'.issue{background:#191919;border:1px solid #2a2a2a;border-radius:10px;padding:14px 18px;margin:12px 0}',
'.duo{display:flex;gap:12px;overflow-x:auto}.duo figure{margin:0;flex:0 0 auto}.duo img{width:290px;border-radius:6px;border:1px solid #333;display:block}.duo figcaption{color:#888;font-size:12px;margin-top:4px}',
'.shotpair{margin:12px 0 20px}.label{color:#999;font-size:12px;margin:4px 0}',
'.muted{color:#888;font-size:12px}.todo{color:#e0a33a;background:#241f14;border:1px solid #4a3a18;padding:10px 12px;border-radius:8px}.warn{color:#e0a33a}',
'code{background:#242424;padding:1px 5px;border-radius:4px;font-size:12px}ol,ul{padding-left:22px}li{margin:6px 0}',
'</style></head><body>',
'<h1>Dark Mode 正文体检 · 交付文档</h1>',
'<div class="meta">URL ' + esc(report.url) + '<br>选择器 ' + esc(report.selector) + ' · 视口 ' + esc(report.viewport.width) + '×' + esc(report.viewport.height) + ' · 算法来源 ' + esc(algoLabel) + '<br>产物 ' + esc(OUT) + ' · 生成于 ' + esc(new Date().toISOString()) + '</div>',
analysis ? '' : '<p class="todo">骨架模式：未找到 ' + esc(ANALYSIS_PATH) + '。请按 references/deliverable.md 填写结构化判断结论后重新生成；本文档不会伪造结论。</p>',
'<div class="cards">',
'<div class="card"><b>' + esc(c.screens == null ? (shots.pairs || []).length : c.screens) + '</b><span>视觉盲判屏数</span></div>',
'<div class="card"><b>' + esc(c.unreadable == null ? '—' : c.unreadable) + '</b><span>不可读</span></div>',
'<div class="card"><b>' + esc(c.strained == null ? '—' : c.strained) + '</b><span>勉强</span></div>',
'<div class="card"><b>' + esc(c.decorationLost == null ? '—' : c.decorationLost) + '</b><span>装饰丢失</span></div>',
'<div class="card"><b>' + esc(c.numericOnly == null ? '—' : c.numericOnly) + '</b><span>数值异常但可读</span></div>',
'</div>',
'<p>' + esc(c.summary || '（待填写结论摘要）') + '</p>',
'<h2>一、问题清单（含截图）</h2>', issuesBlock(),
'<h2>二、归因结论</h2>', attributionBlock(),
'<h2>三、修复手段（已通过验证闭环）</h2>', fixesBlock(),
'<h2>四、验证闭环</h2>', beforeAfterBlock(),
'<h3>运行时开销（H5 / 秒开 / validate / 内存）</h3>', perfBlock(),
'<h2>五、待确认项</h2>', pendingBlock(),
'<h2>六、PR 预案（暂不执行）</h2>', prBlock(),
'<h2>附：产物与复现</h2>',
'<p class="muted">report.json / visual-shots.json / L-*.png / D-*.png 位于 ' + esc(OUT) + '；重新生成命令：<code>node render-deliverable.js ' + esc(OUT) + ' --analysis ' + esc(ANALYSIS_PATH) + (BEFORE ? ' --before ' + esc(BEFORE) : '') + '</code>。</p>',
'</body></html>'
].join('\n');

const target = path.join(OUT, 'deliverable.html');
fs.writeFileSync(target, html, 'utf8');
console.log('交付文档：' + target);
console.log(analysis ? '已载入结构化结论：' + ANALYSIS_PATH : '骨架模式：未找到 analysis.json，未填写结论');
if (BEFORE) console.log('验证基线：' + BEFORE);
