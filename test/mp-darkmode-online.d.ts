// 旧版 mp-darkmode 包未随包提供类型声明；这里只声明 demo 实际用到的 API。
// 对比版本锁定在 package.json 的 devDependencies.mp-darkmode-online（npm: alias），换版本改那里即可。
declare module 'mp-darkmode-online' {
  export function run(nodes: NodeListOf<Element> | Element[], opt?: Record<string, unknown>): void;
  export function init(opt: Record<string, unknown>): void;
  export function convertBg(nodes: NodeListOf<Element> | Element[]): void;
  // 1.2.x 没有导出 reset，重置按钮要做存在性判断
  export const reset: (() => void) | undefined;
}
