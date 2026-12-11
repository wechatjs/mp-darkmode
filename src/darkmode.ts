/**
 * @name Darkmode主入口
 *
 * @function run 初始化Dark Mode配置并运行Dark Mode处理
 * @param {HTMLElement[]} nodes       要处理的节点列表
 * @param {ConfigOption}  [opt={}]    Dark Mode配置，详见init配置说明；仅在尚未初始化时生效
 * @param {HTMLElement}   [container] 新增节点所属的容器节点，传入时会从该容器的祖先链重建样式继承关系
 * @return void
 *
 * @function init 初始化Dark Mode配置
 * @param {ConfigOption} [opt={}] Dark Mode配置
 * @return void
 *
 * @function convertBg 处理背景
 * @param {HTMLElement[]} nodes 要处理的节点列表
 * @return void
 *
 * @function updateStyle 更新节点Dark Mode样式
 * @param {HTMLElement}            node   要更新的节点
 * @param {Record<string, string>} styles 更新的样式键值对对象，如：{ color: '#ddd' }
 * @return void
 *
 * @function getContrast 获取前景色在背景色上的对比度
 * @param {string} fontColor 前景色（文字颜色），支持css颜色格式，可带透明度
 * @param {string} bgColor   背景色，支持css颜色格式
 * @return {number} 颜色对比度，取值范围为`[1, 21]`；前景色带透明度时先按 normal 模式合成到背景色上
 *
 * @function getDmBgColor 根据 Light Mode 背景色转换生成 Dark Mode 背景色
 * @param {string} lmBgColor 要转换的背景颜色，支持css颜色格式
 * @param {string} [dmBgColorExist=config.defaultDarkBgColor] 已有的背景颜色，支持css颜色格式，不传则用默认底色
 * @return {string | null} Dark Mode背景颜色，传入值非法则返回null
 *
 * @function getDmFontColor 根据 Light Mode 前景色转换生成 Dark Mode 前景色
 * @param {string} lmFontColor 要转换的字体颜色，支持css颜色格式
 * @param {string} [dmBgColor=config.defaultDarkFontColor] 背景颜色，支持css颜色格式，不传则用默认底色
 * @return {string | null} Dark Mode字体颜色，传入值非法则返回null
 *
 * @function colorToCssString 把颜色对象转成 css 色值（rgb()/rgba()）
 * @param {ColorInstance} color 颜色实例
 * @return {string} css字符串
 *
 * @function extend 挂载插件
 * @param {Array} pluginList 插件列表
 * @return void
 *
 * @function clear 释放一次处理结束后仍驻留的算法内存（颜色缓存、待处理队列/栈、DOM 节点引用），
 *                 并取消系统深色模式媒体查询监听；不动配置、已注入的样式表与 html class，
 *                 页面当前表现不变；无入参无返回值
 * @return void
 *
 * @function reset 重置
 * @param {HTMLElement[]} [nodes] 要重置的节点列表
 * @return void
 *
 * @function validate 校验
 * @param {HTMLElement}    container 要校验的容器节点
 * @param {ValidateOption} [opt]     校验配置
 * @param {ValidateFilter} [filter]  过滤器
 * @return {ValidateResult[]} 校验结果
 *
 * @string htmlClass 强制暗黑模式时给 html 添加的 class，供调用方自行控制开关时机（如编辑器场景）
 *
 */

// Object.hasOwn polyfill：color-string / colorjs.io 等依赖在模块初始化时即调用 Object.hasOwn，
// 而该 API 在 iOS 15.4 以下不支持，因此必须作为最顶部、最先执行的 import
import 'object.hasown/auto';

import type {
  ConfigOption,
  ValidateOption,
  ValidateFilter,
  ValidateResult,
  PluginConstructor,
} from './darkmode.d';

// 常量
import {
  MEDIA_QUERY,
  HTML_CLASS,

  COLORATTR,
  BGCOLORATTR,
  ORIGINAL_COLORATTR,
  ORIGINAL_BGCOLORATTR,
  BGIMAGEATTR,
  BGGRADIENT_MIXCOLORATTR,
  COMPLEMENTARY_BGIMAGECOLORATTR,

  PAGE_HEIGHT,

  DM_CLASSNAME_GLOBAL_REGEXP,
} from './modules/constant';

// Darkmode配置
import config, {
  getClass,
  setClass,
  addClass,
  removeClass,
  getAttr,
  setAttr,
  removeAttr,
} from './modules/config';

import {
  plugins, // 插件系统
  tnQueue, // 文本节点队列
  bgStack, // 需要判断位置的背景节点堆栈
  cssUtils, // 样式相关操作工具对象
  domUtils, // 节点相关操作工具对象
  sdk, // SDK
  validator, // 校验器
} from './modules/global';

import {
  getChildrenAndIt
} from './modules/domUtils';

// 颜色操作相关API
import {
  colorToCssString as toCssString,
  getContrast as calcContrast,
  clearColorCache,
  type ColorInstance,
} from './modules/color';

interface SwitchToDarkmodeOptions {
  force?: boolean;
  type: 'dom' | 'bg';
  isSwitch?: boolean; // 是否由系统深浅色切换触发（仅 mql 监听入口传 true）
}

// Dark Mode切换
let mql: MediaQueryList | null = null;
const switchToDarkmode = (mqlObj: MediaQueryList | null, opt: SwitchToDarkmodeOptions = {
  type: 'dom'
}) => {
  opt.force && (cssUtils.isFinish = false); // 如果是强制运行Dark Mode处理逻辑，则重置为未运行

  if (cssUtils.isFinish) return; // 已运行过Dark Mode处理逻辑则不再运行

  try {
    if (config.mode) {
      sdk.isDarkmode = config.mode === 'dark';
    } else {
      if (!mqlObj) return;
      sdk.isDarkmode = mqlObj.matches;
    }

    // 一次处理开始的通知，与尾部 end 对称：两个分支、两种模式都触发；
    // isFinish 短路或 !mqlObj 提前返回时不触发。type / isDarkmode 与 end 同口径，
    // isSwitch 仅由 mql 监听入口显式标记（见 onColorSchemeChange）。
    config.begin?.(opt.type === 'bg' ? 'convertBg' : 'run', sdk.isDarkmode, !!opt.isSwitch);

    if (opt.type === 'dom') { // 处理节点
      Array.prototype.forEach.call(domUtils.get(), node => {
        if (sdk.isDarkmode) {
          const className = getClass(node);
          if (className) {
            setClass(node, className.replace(DM_CLASSNAME_GLOBAL_REGEXP, '')); // 过滤掉原有的Dark Mode class，避免外部复制文章时把文章内的Dark Mode class也复制过去导致新文章在Dark Mode下样式错乱
          }
        }

        if (sdk.isDarkmode || plugins.length) {
          if (!config.needJudgeFirstPage) { // 不需要判断首屏
            cssUtils.addCss(sdk.convert(node)); // 写入非首屏样式
          } else { // 判断首屏
            const rect = node.getBoundingClientRect();
            const top = rect.top;
            const bottom = rect.bottom;
            if (top <= 0 && bottom <= 0) { // 首屏前面
              cssUtils.addCss(sdk.convert(node)); // 写入非首屏样式
            } else if ((top > 0 && top < PAGE_HEIGHT) || (bottom > 0 && bottom < PAGE_HEIGHT)) { // 首屏
              domUtils.addFirstPageNode(node); // 记录首屏节点
              cssUtils.addCss(sdk.convert(node), true); // 写入首屏样式
            } else { // 首屏后面，理论上，这里最多只会进来一次
              config.needJudgeFirstPage = false; // 至此，不需要再判断首屏了

              // 显示首屏
              cssUtils.writeStyle(true); // 写入首屏样式表
              domUtils.showFirstPageNodes(); // 显示首屏节点
              config.showFirstPage?.(); // 执行首屏回调

              cssUtils.addCss(sdk.convert(node)); // 写入非首屏样式
            }
          }
        }
      });

      plugins.loopTimes++;
    } else if (opt.type === 'bg') { // 处理背景
      sdk.isDarkmode && tnQueue.forEach((text: HTMLElement) => bgStack.contains(text, bg => {
        cssUtils.addCss(cssUtils.genCss(bg.className, bg.cssKV)); // 写入非首屏样式
        typeof bg.cb === 'function' && bg.cb(bg);

        // 还得处理该背景下的所有新老节点
        const els = [bg.elOld];
        bg.elOld !== bg.el && els.push(bg.el);
        els.forEach(el => {
          const inheritAttrs = [
            [COLORATTR, getAttr(el, COLORATTR) ?? null],
            [BGCOLORATTR, getAttr(el, BGCOLORATTR) ?? null],
            [ORIGINAL_COLORATTR, getAttr(el, ORIGINAL_COLORATTR) ?? null],
            [ORIGINAL_BGCOLORATTR, getAttr(el, ORIGINAL_BGCOLORATTR) ?? null],
            [BGIMAGEATTR, getAttr(el, BGIMAGEATTR) ?? null],
            [COMPLEMENTARY_BGIMAGECOLORATTR, getAttr(el, COMPLEMENTARY_BGIMAGECOLORATTR) ?? null],
          ];
          const children = getChildrenAndIt(el, true);
          children.forEach(child => { // 重置继承属性
            inheritAttrs.forEach(([attr, value]) => {
              if (value === null) {
                removeAttr(child, attr);
              } else {
                setAttr(child, attr, value);
              }
            });
          });
          children.forEach(child => { // 重新运行Dark Mode处理逻辑
            cssUtils.addCss(sdk.convert(child, undefined, false, true));
          });
        });
      }));
    }

    if (config.needJudgeFirstPage || (!config.needJudgeFirstPage && !domUtils.showFirstPage)) {
      // config.needJudgeFirstPage === ture，表示需要判断首屏但是正文长度没超过一屏
      // config.needJudgeFirstPage === false && domUtils.showFirstPage === false，表示不需要判断首屏且没有做首屏优化
      config.showFirstPage?.(); // 执行首屏回调
    }
    cssUtils.writeStyle(); // 写入非首屏样式表
    domUtils.emptyFirstPageNodes(); // 清空记录的首屏节点

    if (!sdk.isDarkmode) { // Light Mode
      // 首次加载页面时为Light Mode，标记为不需要判断首屏
      config.needJudgeFirstPage = false;

      // 首次加载页面时为Light Mode，标记为不延迟判断背景
      config.delayBgJudge = false;

      // domUtils.get() 取节点优先级：_els → _delayEls → config.container。Light Mode 下
      // 按 container 决定 _els 的去处，两条策略互斥（container 不是「要不要延迟」的开关）：
      // 1) 无 container：搬进 _delayEls，切 DM 时直接复用 run(nodes)，省一次 DOM 查询。
      // 2) 有 container（秒开）：run() 传的是离屏节点，页面显示的是之后 append 的 clone，
      //    必须清空 _els。若误走 delay，废弃引用会占住优先级更高的 _delayEls，get()
      //    就永远走不到 container 分支（修复前仅 run() 就切深浅色时，页面节点 0 个）。
      // 清空放在 run() 末尾而非 convertBg()：业务方可能只 run() 就切了深浅色。
      if (opt.type === 'dom' && domUtils.length) {
        if (config.container === null) {
          domUtils.delay(); // 复用 run(nodes) 引用
        } else {
          domUtils.set([]); // 废弃离屏引用，切 DM 时从 config.container 重取
        }
      }
    }

    // 一次处理结束的通知：系统深浅色切换触发的转换也走这里，业务方据此调用 clear()。
    // type 用业务语义：dom 分支（含 mql 自动切换）为 'run'，bg 分支（convertBg 每批）为 'convertBg'。
    // 注意 Light Mode 下也会触发（isDarkmode=false），此时算法只把节点转入延迟队列，
    // 业务方不应在此时 clear()，否则系统切深色时无节点可处理。
    // 三个入参与 begin 同口径，isSwitch 同样取自 opt.isSwitch。
    config.end?.(opt.type === 'bg' ? 'convertBg' : 'run', sdk.isDarkmode, !!opt.isSwitch);
  } catch (e: any) {
    console.log('An error occurred when running the dark mode conversion algorithm\n', e);
    config.error?.(e);
  }
};

// 系统深浅色切换的监听入口：显式标记 isSwitch，不靠内部节点状态反推；
// 也避免把内部函数直接当 listener 暴露（MediaQueryListEvent 会被误当作 mqlObj 入参）。
const onColorSchemeChange = () => switchToDarkmode(mql, { type: 'dom', isSwitch: true });

// 现代浏览器用 addEventListener('change')；老 webview 的 MediaQueryList 没有该方法，
// 退回废弃的 addListener/removeListener。通过一个本地类型访问降级分支，
// 避免编辑器把主路径也标为 deprecated。降级不可删：iOS 13 已支持 prefers-color-scheme，
// 但 MediaQueryList 要到 iOS 14 才继承 EventTarget 从而获得 addEventListener。
type LegacyMql = {
  addListener: (fn: () => void) => void;
  removeListener: (fn: () => void) => void;
};
const asLegacyMql = (obj: MediaQueryList): LegacyMql => obj as unknown as LegacyMql;

const addMqlListener = (obj: MediaQueryList) => {
  if (typeof obj.addEventListener === 'function') {
    obj.addEventListener('change', onColorSchemeChange);
  } else {
    asLegacyMql(obj).addListener(onColorSchemeChange);
  }
};

// 取消系统深色模式媒体查询监听（clear / reset 共用；mql 为 null 时幂等）
const removeMqlListener = () => {
  if (mql) {
    if (typeof mql.removeEventListener === 'function') {
      mql.removeEventListener('change', onColorSchemeChange);
    } else {
      asLegacyMql(mql).removeListener(onColorSchemeChange);
    }
    mql = null;
  }
};

// 初始化Dark Mode配置并运行Dark Mode处理（已初始化时跳过 init，避免重复打印提示日志）
// nodes 传空数组时，会从 config.container 动态读取要处理的节点（见 domUtils.get）
// container 用于粘贴等增量场景：传入时会从该容器的祖先链重建继承上下文（nodes 须已在 container 内）
export function run(nodes: HTMLElement[], opt: ConfigOption = {}, container?: HTMLElement) {
  !config.hasInit && init(opt); // 初始化配置

  domUtils.set(nodes);

  // 粘贴等增量场景：传入 container 时，从祖先链重建继承上下文，使片段节点获得正确的继承色
  // （须放在 set 之后、switchToDarkmode 之前；不能放 init，因增量 run 可能已初始化过而跳过 init）
  if (container && nodes.length) {
    sdk.rebuildAncestorExpando(nodes, container);
  }

  switchToDarkmode(mql, {
    force: true,
    type: 'dom'
  });
};

// 初始化Dark Mode配置
export function init(opt: ConfigOption = {}) {
  if (config.hasInit) { // 只可设置一次配置
    console.log('Dark Mode can only be initialized once');
    return;
  }

  config.hasInit = true; // 记录为配置已设置

  const tagName = config.whitelist.tagName;
  const attribute = config.whitelist.attribute;
  if (opt.whitelist) {
    opt.whitelist.tagName instanceof Array && opt.whitelist.tagName.forEach(item => {
      item = item.toUpperCase();
      tagName.indexOf(item) === -1 && tagName.push(item);
    });
    opt.whitelist.attribute instanceof Array && opt.whitelist.attribute.forEach(item => {
      attribute.indexOf(item) === -1 && attribute.push(item);
    });
  }

  if (opt.mode && ['dark', 'light'].indexOf(opt.mode) > -1) {
    config.set('string', opt, 'mode');
    opt.mode === 'dark' && addClass(document.getElementsByTagName('html')[0], HTML_CLASS);
  }

  config.set('function', opt, 'begin');
  config.set('function', opt, 'showFirstPage');
  config.set('function', opt, 'error');
  config.set('function', opt, 'end');
  config.set('boolean', opt, 'needJudgeFirstPage');
  config.set('boolean', opt, 'delayBgJudge');
  config.set('boolean', opt, 'noEmit');
  config.set('dom', opt, 'container');
  config.set('string', opt, 'cssSelectorsPrefix');
  config.setDefaultColor(opt);
  config.set('function', opt, 'getStyle');
  config.set('function', opt, 'setStyle');
  config.set('function', opt, 'getClass');
  config.set('function', opt, 'setClass');
  config.set('function', opt, 'getAttr');
  config.set('function', opt, 'setAttr');

  sdk.init();

  if (!config.mode && !mql && window.matchMedia) {
    // 匹配媒体查询
    mql = window.matchMedia(MEDIA_QUERY);
    addMqlListener(mql); // 监听
  }
};

// 处理背景
export function convertBg(nodes: HTMLElement[]) {
  if (config.container !== null) {
    // _els 已在 run() 末尾（Light Mode 分支）或 domUtils.get()（Dark Mode）清空，
    // 系统切深浅色时 get() 会从 config.container 重取页面实际节点，这里不再重复清空。
    if (!bgStack.length) {
      // 没有需要位置判断的背景，文字队列也不会命中 contains；
      // 清空待重绑项，避免它们卡在 pending 队首挡住后续批次
      tnQueue.clear();
    } else {
      // 文字队列先跑：一次遍历 els 建 text 索引，并顺带筛出带 bg className 的节点
      bgStack.update(tnQueue.update(nodes, bgStack.prefix)); // 只遍历筛出的节点
    }
  }

  switchToDarkmode(mql, {
    force: true,
    type: 'bg'
  });
};

// 更新节点Dark Mode样式
export function updateStyle(node: HTMLElement, styles: Record<string, string>) {
  if (!cssUtils.isFinish) return; // 没有运行过Dark Mode处理逻辑则无需运行
  cssUtils.addCss(sdk.convert(node, styles ? Object.keys(styles).map(key => [key, styles[key]]) : undefined, true));
  cssUtils.writeStyle();
};

// 获取前景色在背景色上的对比度
export function getContrast(fontColor: string, bgColor: string): number {
  return calcContrast(fontColor, bgColor);
};

// 根据 Light Mode 背景色转换生成 Dark Mode 背景色
export function getDmBgColor(lmBgColor: string, dmBgColorExist: string = config.defaultDarkBgColor): string | null {
  if (!config.hasInit) { // 未初始化则阈值未预计算，结果会出错，提示业务方先调用 init
    console.warn('Dark Mode should be initialized by calling `init()` or `run()` before using `getDmBgColor()`');
    return null;
  }
  const dmBgColor = sdk.adjustBackgroundBrightness(lmBgColor, dmBgColorExist);

  return dmBgColor ? toCssString(dmBgColor) : null;
};

// 根据 Light Mode 前景色转换生成 Dark Mode 前景色
export function getDmFontColor(lmFontColor: string, dmBgColor: string = config.defaultDarkBgColor): string | null {
  if (!config.hasInit) { // 未初始化则阈值未预计算，结果会出错，提示业务方先调用 init
    console.warn('Dark Mode should be initialized by calling `init()` or `run()` before using `getDmFontColor()`');
    return null;
  }
  const dmFontColor = sdk.adjustTextBrightness(lmFontColor, dmBgColor);

  return dmFontColor ? toCssString(dmFontColor) : null;
};

// 把颜色对象转成 css 色值（rgb()/rgba()）
// 算法内部的颜色对象（节点上的 data-darkmode-* 属性、插件钩子回调里的 fontColor/bgColor 等）
// 直接 toString() 可能输出 hsl()/百分比等老 webview 不支持的写法，用这个统一转成 rgb()/rgba()
export function colorToCssString(color: ColorInstance): string {
  return toCssString(color);
}

// 挂载插件
export function extend(pluginList: PluginConstructor[]) {
  pluginList.forEach(plugin => plugins.extend(plugin));
};

// 释放算法内存：跑完 run（H5）或 run + convertBg（秒开）后调用，清掉仍驻留的
// 颜色缓存、待处理队列/栈与 DOM 节点引用，并取消系统深色模式媒体查询监听（本次处理生命周期
// 已结束，不再响应系统切换）；但保留已注入的样式表、html class、config 与 DOM 节点上的 expando，
// 所以调用后页面当前表现不变。
// 与 reset() 的分界：这里只清内存，算法生成的 DM CSS（注入的 <style>）原样保留；
// 需要连 DM CSS 一起清除、让页面回到未转换状态，请用 reset()。
// cssUtils.clear() 会一并清掉内部 watch() 回调（sdk.convert 的 needReset 场景临时注册）；
// 保留各单例的 _idx 避免 className 冲突。注意：调用后本次处理生命周期即结束，
// 不能再增量 run 或补调 convertBg。
export function clear(): void {
  clearColorCache();  // 色值解析 / 颜色名替换 / 异空间转换三个缓存
  plugins.clear();    // 插件模块级的 cssNeedMQ / cssNoMQ
  tnQueue.clear();    // _queue / _pendingTexts
  bgStack.clear();    // _stack / _pendingBgs / _directStack
  cssUtils.clear();   // 未写入的 CSS 中间产物与内部 watch() 回调
  domUtils.clear();   // _els / _firstPageEls / _delayEls
  sdk.clear();        // _inheritTargets
  removeMqlListener(); // 取消系统深浅色切换监听，避免清空状态后再被触发
};

// 重置：各单例的 reset() 内部已包含同模块的 clear()，故这里只需单独清不归属任何单例的
// 颜色缓存；在此之外移除算法注入的 DM <style>、html 暗黑 class、取消媒体查询监听、
// 清理节点 expando，使页面回到未转换状态。
export function reset(nodes: HTMLElement[]) {
  clearColorCache(); // 颜色缓存由 color.ts 模块级持有，需单独清
  config.reset(); // 内部会重置 config.hasInit = false，使下次可重新 init
  plugins.reset();
  tnQueue.reset();
  bgStack.reset();
  cssUtils.reset();
  domUtils.reset();
  sdk.reset();
  removeMqlListener();

  removeClass(document.getElementsByTagName('html')[0], HTML_CLASS);

  nodes?.forEach(node => {
    removeAttr(node, COLORATTR);
    removeAttr(node, BGCOLORATTR);
    removeAttr(node, ORIGINAL_COLORATTR);
    removeAttr(node, ORIGINAL_BGCOLORATTR);
    removeAttr(node, BGIMAGEATTR);
    removeAttr(node, BGGRADIENT_MIXCOLORATTR);
    removeAttr(node, COMPLEMENTARY_BGIMAGECOLORATTR);
  });
};

// 校验
export function validate(container: HTMLElement, opt?: ValidateOption, filter?: ValidateFilter): ValidateResult[] {
  return validator.validate(container, opt, filter);
};

// 对外暴露强制暗黑模式时给 html 添加的 class，供调用方自行控制开关时机（如编辑器场景）
export { HTML_CLASS as htmlClass };
