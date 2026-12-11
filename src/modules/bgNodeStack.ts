/**
 * @name 需要判断位置的背景节点堆栈
 *
 * @class BgNodeStack
 *
 * @constructor
 * @param {string} prefix 类名前缀
 *
 * @attr {string} prefix       类名前缀
 * @attr {RegExp} classNameReg 类名正则表达式
 * @attr {number} length       待处理背景项总数（_stack + _pendingBgs）；为 0 时 convertBg 可跳过 update
 *
 * @method push 背景节点入栈；必定重叠者就地处理，延迟模式进 _pendingBgs、否则进 _stack
 * @param {HTMLElement} el    背景节点对象
 * @param {string}      cssKV css键值对
 * @param {Callback}    [cb]  命中回调（就地处理时立即执行，入栈时延迟到 convertBg）
 * @return {string} 就地处理时返回要追加到 bgCss 的 CSS 规则，入栈时返回空串
 *
 * @method contains 判断节点是否在背景节点的区域
 * @param {HTMLElement} el       要判断的节点对象（非背景节点）
 * @param {Callback}    callback 如果在背景节点区域内，则执行该回调函数
 * @return void
 *
 * @method shouldQueueText 文本节点是否需要入队参与矩形判断
 * @param {HTMLElement} el 候选文字节点
 * @return {boolean} 是否需要入队
 *
 * @method update 从 _pendingBgs 队首连续段重绑并 unshift 进 _stack
 * @param {HTMLElement[]} els 要更新的节点对象列表
 * @return void
 *
 * @method clear 清空待处理项（不重置 _idx）
 * @return void
 *
 * @method reset 重置
 * @return void
 *
 */

// Darkmode配置
import config, {
  getStyle,
  getClass,
  addClass,
} from './config';
import { cssUtils } from './global';

type Callback = (item: StackItem) => void;

// 单节点自身是否处于正常文档流：无绝对/固定/sticky 定位、relative 无偏移、无负 margin、
// 无 transform、无 float。只看这一个节点，不沿祖先链查找。
// 与算法其它部分一致，只读内联声明（getStyle 默认取 node.style），不读 computed，避免被平台样式干扰。
// 内联未声明的属性为空串，按 CSS 初始值处理（position:static / transform:none / float:none / 偏移与 margin 为 0）。
const isNodeInFlow = (el: HTMLElement): boolean => {
  const prop = (k: string): string => getStyle(el, k) || '';
  const pos = prop('position').trim().toLowerCase();
  const tf = prop('transform') || prop('webkitTransform');
  const flt = prop('float') || prop('cssFloat');
  let normal = true;
  // 最小控制面：只拦截明确会破坏「父子矩形必定重叠」的定位值。
  // static 与未声明、inherit / initial / revert / unset、以及未来新增的取值都按正常处理，避免误伤。
  // relative 只在带非零偏移时才改变位置。
  if (pos === 'absolute' || pos === 'fixed' || pos === 'sticky') normal = false;
  else if (pos === 'relative' && ['top', 'left', 'right', 'bottom'].some(k => {
    const v = parseFloat(prop(k));
    return !isNaN(v) && Math.abs(v) > 0.5;
  })) normal = false;
  else if (['marginTop', 'marginLeft', 'marginRight', 'marginBottom'].some(k => ((parseFloat(prop(k)) || 0) < -0.5))) normal = false;
  else if (tf && tf !== 'none') normal = false;
  else if (flt && flt !== 'none') normal = false;
  return normal;
};

const rectsOverlap = (a: DOMRect, b: DOMRect): boolean => !(
  a.top >= b.bottom || a.bottom <= b.top || a.left >= b.right || a.right <= b.left
);

// 背景节点是否存在「正常排版的 DOM 后代文字」：存在则两者必定矩形重叠，可在 run 阶段就地处理。
// 背景图片 / 渐变节点的高度由子节点或内联 height 撑起，不依赖外部资源加载，布局在 run 阶段即稳定。
const isDirectBg = (el: HTMLElement): boolean => {
  // push 的三条调用路径都对 SVG 关闭，无需再判 el instanceof SVGElement；
  // 但后代里仍可能有 SVG 元素，下面的子节点过滤要保留
  if (!isNodeInFlow(el)) return false;
  // TreeWalker 按文档序惰性遍历，找到第一个合格后代文字即返回；
  // 不必像 querySelectorAll('*') 那样先构建整棵子树的节点列表
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node instanceof HTMLElement && !(node instanceof SVGElement)
      && (node.textContent || '').replace(/\s/g, '').length) {
      // 只检查「文字 → 背景节点」之间的路径：背景节点之上的祖先异常会让父子一起移动，
      // 不影响相对重叠；背景节点自身已在上面校验过，所以到 el 即停（不再包含 el）。
      let cur: HTMLElement | null = node;
      let pathInFlow = true;
      while (cur && cur !== el) {
        if (!isNodeInFlow(cur)) { pathInFlow = false; break; }
        cur = cur.parentElement;
      }
      if (pathInFlow) return true;
    }
    node = walker.nextNode();
  }
  return false;
};

interface StackItem {
  elOld: HTMLElement;
  el: HTMLElement;
  className: string;
  cssKV: string;
  cb?: Callback;
  rect?: DOMRect;
}

export default class BgNodeStack {
  prefix: string;
  classNameReg: RegExp;

  _stack: StackItem[] = []; // 已重绑、需要判断位置的背景堆栈（跨批累积，命中才出栈）
  // 延迟模式下按文档序待重绑的背景项。本批 els 对应的项构成队首连续段，
  // 命中即 unshift 进 _stack；批次之间不做清空。
  _pendingBgs: StackItem[] = [];
  // 就地处理过的背景节点（FIFO）。按文档序遍历时其子树是连续区间，
  // shouldQueueText 只判断栈首，过期即出队，每个背景最多出队一次。
  _directStack: HTMLElement[] = [];
  _idx = 0; // 索引值

  constructor(prefix: string) {
    this.prefix = prefix;
    this.classNameReg = new RegExp(`${this.prefix}\\d+`);
  }

  // 待处理背景项总数；为 0 说明整篇没有需要位置判断的背景，convertBg 可跳过两个 update
  get length() {
    return this._stack.length + this._pendingBgs.length;
  }

  // 背景节点入栈。必定重叠者：run 阶段生成 class、立即执行 cb，并返回补色 CSS；
  // 其余照常入栈，返回空串（调用方直接把返回值追加到 bgCss 即可）
  push(el: HTMLElement, cssKV: string, cb?: Callback): string {
    const className = `${this.prefix}${this._idx++}`;
    addClass(el, className);
    if (isDirectBg(el)) {
      // 只有延迟模式会走 shouldQueueText，H5 下不必登记，避免累积节点引用
      if (config.delayBgJudge) this._directStack.push(el);
      cb?.({ elOld: el, el, className, cssKV });
      return cssUtils.genCss(className, cssKV);
    }
    const item: StackItem = {
      elOld: el,
      el,
      className,
      cssKV,
      cb
    };
    if (config.delayBgJudge) this._pendingBgs.push(item);
    else this._stack.unshift(item);
    return '';
  }

  // 判断节点是否在背景节点的区域
  contains(el: HTMLElement, callback: Callback) {
    const idxStack: number[] = [];
    let rect: DOMRect | null = null; // 只有需要做矩形判断时才取，避免栈为空时白算

    this._stack.forEach((item, i) => {
      if (!rect) rect = el.getBoundingClientRect();
      if (!item.rect) item.rect = item.el.getBoundingClientRect();
      if (rectsOverlap(rect, item.rect)) { // 表示节点在背景图内
        idxStack.unshift(i);
      }
    });

    while (idxStack.length) {
      const idx = idxStack.shift();
      if (idx === undefined) continue;
      const item = this._stack.splice(idx, 1)[0];
      callback(item);
    }
  }

  // 文本队列入队规则：只保留需要参与矩形判断的文字节点。
  // 判定必须是静态的：run 阶段按文档序遍历，文字节点之后的背景尚未入栈，
  // 不能在此刻用 rect 粗筛来决定豁免，否则会漏掉后续背景 / 跨层叠命中。
  //  - SVG 节点不参与（算法不处理 SVG 的 fill / stroke）
  //  - 非正常排版的文字可能与祖先背景不重叠，必须保留做矩形判断
  //  - 落在 _directStack 栈首背景子树内的文字已被就地处理覆盖，无需入队
  //  - 其余文字保守保留（可能被跨层叠背景覆盖）
  shouldQueueText(el: HTMLElement): boolean {
    if (el instanceof SVGElement) return false;
    if (!isNodeInFlow(el)) return true;
    // 按文档序遍历时 direct 背景的 DOM 子树是连续区间：栈首一旦不再包含 el，
    // 后续节点也永远不会落回它里面，可直接出队；无需沿 parentElement 逐层查找。
    while (this._directStack.length) {
      if (this._directStack[0].contains(el)) return false;
      this._directStack.shift();
    }
    return true;
  }

  // 更新堆栈的节点对象，主要解决前后节点不一致的问题。
  // 与 _pendingTexts 同理：els 只解析一次建索引，队首连续段按 className O(1) 命中，
  // 命中项 unshift 进 _stack 保持原有 LIFO 顺序；_stack 跨批累积，只有 contains 命中才移除。
  update(els: HTMLElement[]) {
    const index = new Map<string, HTMLElement>();
    for (let i = 0; i < els.length; i += 1) {
      const el = els[i];
      if (el.nodeType !== 1) continue;
      const classes = getClass(el, true);
      for (let j = 0; j < classes.length; j += 1) {
        const cls = classes[j];
        if (cls.indexOf(this.prefix) === 0 && !index.has(cls)) index.set(cls, el);
      }
    }
    while (this._pendingBgs.length) {
      const item = this._pendingBgs[0];
      const found = index.get(item.className);
      if (!found) break;
      item.el = found;
      this._stack.unshift(item);
      this._pendingBgs.shift();
    }
  }

  // 清空待处理项（不重置 _idx，保持 className 唯一性）
  clear() {
    this._stack = [];
    this._pendingBgs = [];
    this._directStack = [];
  }

  // 重置
  reset() {
    this.clear();
    this._idx = 0;
  }
};
