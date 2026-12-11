// 秒开（分批渲染）完整场景：
//  1) 离屏阶段：在内存里创建 DOM（不 append 到 document），先跑一遍 run。
//     此时节点不在布局树里、getBoundingClientRect 无意义，所以 delayBgJudge = true，
//     把「背景图/渐变区域与文字是否重叠」的位置判断推迟。
//  2) 分批渲染：把离屏 DOM clone 后分批 append 到 document。对齐秒开实际做法，
//     clone 后要把挂在 JS 属性上的 expando 也复制过去（cloneNode 本身不复制）。
//  3) 每批 append 完成后调 convertBg(nodes)，用 className 把 clone 后的新 DOM
//     update 到背景堆栈 / 文字队列里，再执行 contains 等需要 UI 的判断与子树重算。
//
// 可用 URL 参数：fast=1 只开本地列秒开、online_fast=1 只开 online 列秒开、batch=N（每批 case 数）
//                mode=dark|light|auto（auto 省略配置里的 mode，跟随设备深浅色；不传默认 dark）
// 参数在 ./darkmode.ts 解析；两列互不影响
import type { DarkmodeApi, RunOptions } from './types';

export interface SecondFastOptions {
  batchSize: number;
}

// 两列（本地版 / online 版）各自的算法配置差异
export interface SecondFastConfig {
  column: string;              // 统计里标记列名
  offscreenId: string;         // 离屏容器 id，两列不能重名
  cssSelectorsPrefix: string;  // #dark / #dark_online
  defaultDarkTextColor: string;
  defaultDarkBgColor?: string;
  mode?: string;                // 算法配置的 mode；undefined 表示不下发（跟随设备深浅色）
  end?: RunOptions['end'];      // 演示用：传给本地版 dm.init；锁定的旧版包不支持 end
}

export interface SecondFastStats {
  column: string;
  batchSize: number;
  batches: number;
  offscreenNodes: number;
  offscreenExpando: number;
  clonedExpando: number;
  runMs: number;
  convertBgMs: number;
  liveNodes: number;
  liveExpando: number;
}

// expando 既可能是 JS 属性（默认 setAttr），也可能是 HTML attribute（自定义钩子）
const expandoCount = (el: Element): number => {
  const js = Object.keys(el).filter(k => k.indexOf('data-darkmode-') === 0);
  const attrs = Array.from(el.attributes).map(a => a.name).filter(k => k.indexOf('data-darkmode-') === 0);
  return new Set([...js, ...attrs]).size;
};
const countAll = (els: Element[]): number => els.reduce((n, el) => n + expandoCount(el), 0);

// 对齐秒开实际的 _cloneNode：cloneNode 不会复制挂在 JS 属性上的 expando，
// 需要用 Object.getOwnPropertyNames 把自有属性逐个复制到 twin。
// 秒开框架是逐节点浅克隆 + 复制；这里整棵深克隆后按结构一一对应复制，效果等价。
const cloneWithExpando = (node: HTMLElement): HTMLElement => {
  const twin = node.cloneNode(true) as HTMLElement;
  const srcNodes = [node, ...Array.from(node.querySelectorAll<HTMLElement>('*'))];
  const dstNodes = [twin, ...Array.from(twin.querySelectorAll<HTMLElement>('*'))];
  for (let i = 0; i < srcNodes.length; i += 1) {
    for (const key of Object.getOwnPropertyNames(srcNodes[i])) {
      (dstNodes[i] as any)[key] = (srcNodes[i] as any)[key];
    }
  }
  return twin;
};

export const runSecondFast = (dm: DarkmodeApi, container: HTMLElement, opt: SecondFastOptions, config: SecondFastConfig): SecondFastStats => {
  // ---------- 阶段 1：离屏创建 DOM 并 run ----------
  const offscreen = document.createElement('div');
  offscreen.id = config.offscreenId;
  offscreen.className = container.className;
  offscreen.innerHTML = container.innerHTML;
  container.replaceChildren(); // 模拟「内容还在内存里、尚未渲染」

  const offscreenNodes = Array.from(offscreen.querySelectorAll<HTMLElement>('*'));

  dm.init({
    // mode 为 undefined（URL 的 mode=auto）时省略，算法改用 prefers-color-scheme
    ...(config.mode === undefined ? {} : { mode: config.mode }),
    // end 回调由调用方注入：run 触发 'run'，每批 convertBg 触发 'convertBg'（LM 下也会触发）
    ...(config.end ? { end: config.end } : {}),
    cssSelectorsPrefix: config.cssSelectorsPrefix,
    defaultDarkTextColor: config.defaultDarkTextColor,
    defaultDarkBgColor: config.defaultDarkBgColor,
    whitelist: { attribute: ['data-no-dark'] },
    needJudgeFirstPage: false,
    delayBgJudge: true,
    container,
  });

  const t0 = performance.now();
  dm.run(offscreenNodes);
  const runMs = performance.now() - t0;
  const offscreenExpando = countAll(offscreenNodes);

  // ---------- 阶段 2：clone 后分批 append ----------
  // cases.tpl 的顶层是「case 标题 + case 内容块」交替，按这个配对作为一个 case 单元
  const kids = Array.from(offscreen.children) as HTMLElement[];
  const groups: HTMLElement[][] = [];
  for (let i = 0; i < kids.length;) {
    const group = [kids[i]];
    if (kids[i].classList.contains('mp_artical_style_section_title')
      && kids[i + 1] && kids[i + 1].classList.contains('mp_artical_style_section')) {
      group.push(kids[i + 1]);
      i += 2;
    } else {
      i += 1;
    }
    groups.push(group);
  }
  const batches: HTMLElement[][] = [];
  for (let i = 0; i < groups.length; i += opt.batchSize) {
    batches.push(groups.slice(i, i + opt.batchSize).reduce<HTMLElement[]>((acc, g) => acc.concat(g), []));
  }

  let clonedExpando = 0;
  const t1 = performance.now();
  batches.forEach(group => {
    group.forEach(src => {
      const clone = cloneWithExpando(src);
      container.appendChild(clone);
      // update() 按 className 重绑，所以本批所有节点（含 clone 根）都要传进去
      const own = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];
      clonedExpando += countAll(own);

      // convertBg：每个 clone（含 case 标题）都要参与重绑，且 els 必须包含 clone 根自身，
      // 否则带 text/bg className 的根节点永远无法被 update() 重绑
      dm.convertBg(own);
    });
  });
  const convertBgMs = performance.now() - t1;

  const liveNodes = [container, ...Array.from(container.querySelectorAll<HTMLElement>('*'))];
  return {
    column: config.column,
    batchSize: opt.batchSize,
    batches: batches.length,
    offscreenNodes: offscreenNodes.length,
    offscreenExpando,
    clonedExpando,
    runMs: +runMs.toFixed(1),
    convertBgMs: +convertBgMs.toFixed(1),
    liveNodes: liveNodes.length,
    liveExpando: countAll(liveNodes),
  };
};
