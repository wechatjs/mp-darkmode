export const byId = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`缺少节点 #${id}`);
  return el;
};

// children 是 HTMLCollection，取出的元素按 HTMLElement 使用
export const cell = (line: Element, idx: number): HTMLElement => line.children[idx] as HTMLElement;
