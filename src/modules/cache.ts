/**
 * @name 有界缓存
 *
 * @class Cache 基于 Map 插入顺序的 FIFO 缓存：条目数达到上限时淘汰最早插入的项，
 *   避免长页面里缓存键种类持续累积。命中不刷新顺序，保持简单的插入序语义。
 *
 * @method get 读取缓存，未命中返回 undefined
 * @method set 写入缓存，超过上限时先淘汰最早插入项
 * @method clear 清空缓存（供 reset 调用）
 * @attr size 当前条目数
 */

export default class Cache<K, V> {
  private readonly max: number;
  private readonly store = new Map<K, V>();

  constructor(max: number) {
    this.max = Math.max(1, max);
  }

  get size(): number {
    return this.store.size;
  }

  get(key: K): V | undefined {
    return this.store.get(key);
  }

  set(key: K, value: V): void {
    if (this.store.size >= this.max) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, value);
  }

  clear(): void {
    this.store.clear();
  }
}
