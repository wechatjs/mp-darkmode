/**
 * @name 文本节点队列
 *
 * @class TextNodeQueue
 *
 * @constructor
 * @param {string} prefix 类名前缀
 *
 * @attr {string} prefix 类名前缀
 *
 * @method push 文本节点入队（延迟模式进 _pendingTexts，否则直接进 _queue）
 * @param {HTMLElement} el 文本节点对象
 * @return void
 *
 * @method forEach 遍历，遍历过的文本节点出队
 * @param {Callback} callback 回调
 * @return void
 *
 * @method update 从 _pendingTexts 队首连续段重绑并移入 _queue
 * @param {HTMLElement[]} els      要更新的节点对象列表
 * @param {string}        bgPrefix 背景类名前缀，用于顺带筛出带 bg className 的节点
 * @return {HTMLElement[]} els 中带 bg className 的节点（供 bgStack.update 使用）
 *
 * @method clear 清空待重绑文字项（不重置 _idx），无可判断背景时使用
 * @return void
 *
 * @method reset 重置
 * @return void
 *
 */

// Darkmode配置
import config, {
  getClass,
  addClass,
} from './config';

type Callback = (el: HTMLElement) => void;

interface QueueItem {
  el: HTMLElement;
  className: string;
}

export default class TextNodeQueue {
  prefix: string;

  _queue: QueueItem[] = []; // 已重绑、等待 contains 处理的文字项
  // 延迟模式下按文档序待重绑的文字项。本批 els 对应的项构成队首连续段，
  // 命中即移入 _queue；批次之间不做清空。
  _pendingTexts: QueueItem[] = [];
  _idx = 0; // 索引值

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  // 文本节点入队
  push(el: HTMLElement) {
    const className = `${this.prefix}${this._idx++}`;
    addClass(el, className);
    const item: QueueItem = { el, className };
    (config.delayBgJudge ? this._pendingTexts : this._queue).push(item);
  }

  // 遍历，遍历过的文本节点出队。进入 _queue 的项都已完成重绑，无需再判 updated；
  // callback 是 bg 分支的 contains(③)，期间不会向 _queue 入新项，遍历完直接清空。
  forEach(callback: Callback) {
    this._queue.forEach(item => {
      typeof callback && callback(item.el);
    });
    this._queue = [];
  }

  // 更新队列的节点对象，主要解决前后节点不一致的问题。
  // 本批 els 只解析一次 class：建 text 索引，并顺带收集带 bg className 的节点返回，
  // 让 bgStack.update 无需再遍历整批节点。
  // _pendingTexts 的队首连续段按 className O(1) 命中，命中即移入 _queue；
  // 遇到第一个未命中的项就停（后面的项属于后续批次）。
  update(els: HTMLElement[], bgPrefix: string): HTMLElement[] {
    const index = new Map<string, HTMLElement>();
    const bgNodes: HTMLElement[] = [];
    for (let i = 0; i < els.length; i += 1) {
      const el = els[i];
      if (el.nodeType !== 1) continue;
      const classes = getClass(el, true);
      let hasBgClass = false;
      for (let j = 0; j < classes.length; j += 1) {
        const cls = classes[j];
        // 只索引本类前缀；!has 保留「同一 className 取 els 中第一个匹配节点」的原语义
        if (cls.indexOf(this.prefix) === 0 && !index.has(cls)) index.set(cls, el);
        if (cls.indexOf(bgPrefix) === 0) hasBgClass = true;
      }
      if (hasBgClass) bgNodes.push(el);
    }
    while (this._pendingTexts.length) {
      const item = this._pendingTexts[0];
      const found = index.get(item.className);
      if (!found) break;
      item.el = found;
      this._queue.push(item);
      this._pendingTexts.shift();
    }
    return bgNodes;
  }

  // 清空待重绑项（不重置 _idx，保持 className 唯一性）；
  // 没有任何需要位置判断的背景时调用，避免它们卡在 pending 队首挡住后续批次。
  clear() {
    this._queue = [];
    this._pendingTexts = [];
  }

  // 重置
  reset() {
    this.clear();
    this._idx = 0;
  }
};
