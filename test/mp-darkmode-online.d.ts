// 这里只声明 demo 实际用到的 API（对比包自带的完整 d.ts 与本仓库的全局 Darkmode 声明重名）。
// 对比版本锁定在 package.json 的 devDependencies.mp-darkmode-online（npm: alias），换版本改那里即可。
declare module 'mp-darkmode-online' {
  export function run(nodes: NodeListOf<Element> | Element[], opt?: Record<string, unknown>): void;
  export function init(opt: Record<string, unknown>): void;
  export function convertBg(nodes: NodeListOf<Element> | Element[]): void;
  // 保留存在性判断，兼容未导出 reset 的对比版本
  export const reset: (() => void) | undefined;
}
