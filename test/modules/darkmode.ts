// 算法接入：新版是页面先加载的 UMD 全局，旧版从锁定的 npm 包 import。
// 旧版 UMD 的 exports 带 __esModule 却没有 default，default import 会拿到 undefined，只能用 namespace import
import * as DarkmodeOnline from 'mp-darkmode-online';
import { byId } from './dom';
import { DEFAULT_DARK_BG_COLOR, DEFAULT_DARK_TEXT_COLOR } from './config';
import { runSecondFast } from './secondfast';
import type { DarkmodeApi } from './types';

// src/darkmode.d.ts 已 declare global 声明了 UMD 变量 Darkmode，这里不能重复声明；
// demo 的部分用法比公共类型宽松（NodeList、无参 reset 等），用别名断言到本文件的接口
export const dm = Darkmode as unknown as DarkmodeApi;

// end 回调用法示例：一次处理结束（含系统深浅色切换后库内部自动触发的那次）都会调用。
// type：'run'（dom 分支）/ 'convertBg'（bg 分支，秒开每批一次）；isDarkmode 为本次结束时的模式。
// 校验钩子在 finish() 里先于 clear() 执行；clear() 按 isDarkmode 判断：Light Mode 那次
// 不能 clear（会取消媒体查询监听，系统切深色时无节点可处理）；Dark Mode 那次释放内存，
// 包括 mode=auto 下系统切换后由库内部触发的转换。秒开的 run 回合还在分批 append 之前，
// 此时 clear 会清掉队列/堆栈打断后续 convertBg，所以按 bgTotal 等分批阶段结束再清。
// clear() 会取消 mql 监听，但已注入的 DM CSS 带 @media (prefers-color-scheme: dark)，
// 仍随设备配色生效/失效，页面表现不变。
interface EndEvent {
  type: 'run' | 'convertBg';
  isDarkmode: boolean;
  at: number;
}
const endEvents: EndEvent[] = [];
(window as any).__END_EVENTS__ = endEvents;

// 一次完整处理结束时要跑的钩子（校验等），由 main.ts 在 runDarkmode 之前注册；
// 必须排在 clear() 之前：clear 会释放算法内部状态，之后再校验就晚了
const endHooks: Array<() => void> = [];
export const onEnd = (hook: () => void): void => {
  endHooks.push(hook);
};
const finish = (label: string, shouldClear: boolean): void => {
  endHooks.forEach((hook) => hook());
  if (!shouldClear) return;
  dm.clear();
  console.log(`[ demo ] clear() 已在 end 回调里调用（${label}）：DM CSS 与页面表现保留`);
};
const makeOnEnd = (bgTotal = 0) => {
  let bgSeen = 0;
  return (type: 'run' | 'convertBg', isDarkmode: boolean): void => {
    endEvents.push({ type, isDarkmode, at: Date.now() });
    // convertBg 每批都触发，只给 run（含系统切换）打日志，避免刷屏
    if (type === 'run') {
      console.log(`[ demo ] end(run, isDarkmode=${isDarkmode})，累计 end 事件 ${endEvents.length} 次，见 window.__END_EVENTS__`);
    }
    // 所有批次都计数（含 Light Mode 回合），用于判断秒开的分批阶段是否结束
    if (type === 'convertBg') bgSeen += 1;
    // 一次完整处理结束才校验：H5 是 run 回合；秒开是最后一批 convertBg，
    // 或系统切换触发的 run（此时分批阶段已结束）。中途每批不校验，避免全量遍历刷屏
    const passDone = bgTotal > 0
      ? (type === 'run' && bgSeen >= bgTotal) || (type === 'convertBg' && bgSeen === bgTotal)
      : type === 'run';
    if (!passDone) return;
    // 先校验、再按 isDarkmode 决定是否释放内存；Light Mode 回合不 clear
    finish(bgTotal > 0 ? '秒开批次结束' : 'DM run 结束', isDarkmode);
  };
};

// 分别跑一次旧版 / 本地版算法，把耗时与首屏耗时写进列标题，顺带跑一遍对外 API 自测
export const runDarkmode = (): void => {
  let begin = 0;
  let fp = 0;

  // 秒开（分批渲染）场景由 URL 参数开启；默认仍是 H5 一次性渲染。
  // 两列各用各的开关：fast=1 只管本地列，online_fast=1 只管 online 对比列，
  // 彼此解耦，可以只让一列跑秒开做对照；两个参数同时给则两列都跑秒开
  const params = new URLSearchParams(location.search);
  const secondFast = params.get('fast') === '1';
  const onlineSecondFast = params.get('online_fast') === '1';
  const secondFastOpt = { batchSize: Math.max(1, Number(params.get('batch')) || 1) };
  // mode 只映射算法配置里的 mode：不传时保持 demo 默认的强制 dark；auto 表示省略该配置，
  // 两列算法改用 prefers-color-scheme 跟随设备；dark / light 原样下发
  const modeParam = params.get('mode');
  let modeValue: string | undefined = 'dark';
  if (modeParam === 'auto') {
    modeValue = undefined;
  } else if (modeParam === 'dark' || modeParam === 'light') {
    modeValue = modeParam;
  } else if (modeParam !== null) {
    console.warn(`[ demo ] 未知的 mode=${modeParam}，按默认 dark 处理（仅支持 dark / light / auto）`);
  }
  const autoMode = modeValue === undefined;
  const modeOpt = autoMode ? {} : { mode: modeValue };

  // online对比版本（锁定的旧版包没有 end 回调，这里不下发；只本地版演示 end 用法）
  const containerOnline = byId('dark_online');
  begin = Date.now();
  if (onlineSecondFast) {
    const statsOnline = runSecondFast(DarkmodeOnline as unknown as DarkmodeApi, containerOnline, secondFastOpt, {
      column: 'online',
      offscreenId: 'offscreen_dark_online',
      cssSelectorsPrefix: '#dark_online',
      defaultDarkTextColor: '#989898',
      mode: modeValue,
    });
    byId('dark_online_title').innerText += ` (秒开online: run ${statsOnline.runMs}ms / convertBg ${statsOnline.convertBgMs}ms / ${statsOnline.batches} 批)`;
    (window as any).__SECONDFAST_ONLINE__ = statsOnline;
  } else {
    DarkmodeOnline.run(containerOnline.querySelectorAll('*'), { // 运行Dark Mode转换算法
      ...modeOpt,
      cssSelectorsPrefix: '#dark_online',
      defaultDarkTextColor: '#989898',
      whitelist: {
        attribute: ['data-no-dark']
      },
      showFirstPage: () => {
        fp = Date.now() - begin;
      }
    });
    byId('dark_online_title').innerText += ` (cost: ${Date.now() - begin}ms, first page: ${fp}ms)`;
  }

  const container = byId('dark');
  begin = Date.now();
  // 秒开时每个顶层 src 触发一次 convertBg，clear 要等最后一批结束（见 makeOnEnd）
  const bgTotal = secondFast ? container.children.length : 0;
  const endHandler = makeOnEnd(bgTotal);
  if (autoMode) console.log('[ demo ] mode=auto：跟随设备深浅色，end 回调里按 isDarkmode 决定是否 clear()');

  if (secondFast) {
    const stats = runSecondFast(dm, container, secondFastOpt, {
      column: 'local',
      offscreenId: 'offscreen_dark',
      cssSelectorsPrefix: '#dark',
      defaultDarkTextColor: DEFAULT_DARK_TEXT_COLOR,
      defaultDarkBgColor: DEFAULT_DARK_BG_COLOR,
      mode: modeValue,
      end: endHandler,
    });
    byId('dark_title').innerText += ` (秒开: run ${stats.runMs}ms / convertBg ${stats.convertBgMs}ms / ${stats.batches} 批)`;
    (window as any).__SECONDFAST__ = stats;
  } else {
    // H5本地版本
    dm.run(container.querySelectorAll('*'), { // 运行Dark Mode转换算法
      ...modeOpt,
      cssSelectorsPrefix: '#dark',
      defaultDarkTextColor: DEFAULT_DARK_TEXT_COLOR,
      defaultDarkBgColor: DEFAULT_DARK_BG_COLOR,
      whitelist: {
        attribute: ['data-no-dark']
      },
      showFirstPage: () => {
        fp = Date.now() - begin;
      },
      end: endHandler,
      // setStyle: (node, styles) => {
      //   Object.assign(node.style, styles);
      // },
      // setClass: (node, className) => {
      //   node.setAttribute('class', className);
      // },
      // setAttr: (node, attr, value) => {
      //   node.setAttribute(attr, value);
      // },
      // getAttr: (node, attr) => {
      //   return node.getAttribute(attr);
      // },
    });
    byId('dark_title').innerText += ` (cost: ${Date.now() - begin}ms, first page: ${fp}ms)`;
  }

  // 完整秒开（离屏 run -> clone 分批 append -> 每批 convertBg）见 ./secondfast.ts，由 URL 参数开启

  // 测试getDmBgColor和getDmFontColor
  console.log('[ demo ] getDmBgColor: rgb(254, 233, 94) →', dm.getDmBgColor('rgb(254, 233, 94)'));
  console.log('[ demo ] getDmFontColor: red →', dm.getDmFontColor('red'));
  console.log('[ demo ] getDmBgColor: #2B77BF →', dm.getDmBgColor('#2B77BF'));
  console.log('[ demo ] getDmFontColor: #48A6E2 →', dm.getDmFontColor('#48A6E2'));
  console.log('[ demo ] getContrast: rgba(255, 255, 255, 0) & rgb(128, 128, 128) →', dm.getContrast('rgba(255, 255, 255, 0)', 'rgb(128, 128, 128)'));

  // clear() 已移到 end 回调里（见 makeOnEnd）：按 isDarkmode 判断，Dark Mode 回合释放内存、
  // Light Mode 回合不清；H5 在 run 回合、秒开在分批阶段结束后清。与 reset() 不同，它保留
  // 已注入的 DM CSS 与页面表现；clear() 会取消 mql 监听，但 DM CSS 带
  // @media (prefers-color-scheme: dark)，仍随设备配色生效/失效。旧版 online 包没有导出 clear。
};

export const initOnlineReset = (): void => {
  byId('reset_online').addEventListener('click', () => {
    // 旧版 1.2.x 未导出 reset，缺 API 时保持静默
    if (DarkmodeOnline.reset) DarkmodeOnline.reset();
  });
};
