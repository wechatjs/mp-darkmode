// case 结构：run 前给三列标题补编号/折叠 icon，run 后把「标题 + 内容块」包成独立容器，
// 并维护三列共享的折叠状态。
import { byId } from './dom';
import { COLUMN_IDS } from './config';

export interface CaseModel {
  columnTitles: HTMLElement[][];
  // 返回 dom 所属 case 的索引（仅折叠态），否则 -1
  foldedCaseOf(dom: HTMLElement): number;
}

type FoldListener = () => void;
const foldListeners: FoldListener[] = [];

// 折叠/展开会改变校验红点的锚点，由 main.ts 注册校验模块的重算回调
export const onFoldChange = (listener: FoldListener): void => {
  foldListeners.push(listener);
};

// 给每一列的 case 标题补上折叠 icon 和编号（icon 在编号左侧），方便按编号在三列之间定位同一个 case
// 必须在 Dark Mode 转换之前执行，这样新增节点也会被一并转换
export const decorateCaseTitles = (): void => {
  COLUMN_IDS.forEach((id) => {
    const column = byId(id);
    const titles = column.querySelectorAll<HTMLElement>('.mp_artical_style_section_title');
    for (let i = 0; i < titles.length; i += 1) {
      const caseNo = document.createElement('span');
      caseNo.className = 'case_no';
      caseNo.textContent = `#${i + 1}`;
      const fold = document.createElement('span');
      // 纯装饰节点，跳过算法转换（否则 border-color 被改写，三角形会变形），也不参与校验
      fold.className = 'case_fold validate_ignore';
      fold.setAttribute('aria-hidden', 'true');
      fold.setAttribute('data-no-dark', '');
      titles[i].insertBefore(caseNo, titles[i].firstChild);
      titles[i].insertBefore(fold, caseNo);
    }
  });
};

// case 标题 sticky 的吸附范围应止于自己的 case：给每对「标题 + 内容块」包一层容器，
// 否则所有标题共享 .rich_media_content 这一个 containing block，会全部叠在吸附线上。
// 必须放在两次 run 之后：新增的包裹层不参与颜色转换，保证新旧两列对比的是同一份 DOM
export const initCases = (): CaseModel => {
  const columnTitles = COLUMN_IDS.map((id) => Array.from(byId(id).querySelectorAll<HTMLElement>('.mp_artical_style_section_title')));
  const columnSections = columnTitles.map((titles) => titles.map((title) => {
    const next = title.nextElementSibling as HTMLElement | null;
    return next && next.classList.contains('mp_artical_style_section') ? next : null;
  }));
  columnSections.forEach((sections, col) => {
    sections.forEach((section, idx) => {
      if (!section) return;
      const title = columnTitles[col][idx];
      const parent = title.parentNode;
      if (!parent) return;
      const wrp = document.createElement('div');
      wrp.className = 'case_wrp validate_ignore';
      // 记下 case 索引，校验结果的红点/跳转要据此反查所属 case
      wrp.dataset.caseIdx = String(idx);
      parent.insertBefore(wrp, title);
      wrp.appendChild(title);
      wrp.appendChild(section);
    });
  });

  // 折叠态按 case 共享：点任一列标题，三列同一 case 一起展开/收起
  const folded = columnTitles[0].map(() => false);
  const applyFold = (idx: number): void => {
    const isFolded = folded[idx];
    columnTitles.forEach((titles, col) => {
      titles[idx].classList.toggle('folded', isFolded);
      const section = columnSections[col][idx];
      if (section) section.classList.toggle('folded', isFolded);
    });
    // 折叠改变了红点锚点，主动重算一次（不必等 ResizeObserver 的异步回调）
    foldListeners.forEach((listener) => listener());
  };
  // 校验结果节点若落在已折叠的 case 里（display:none），红点和跳转都要改锚到该 case 的标题。
  // 标题是 sticky，位置会随滚动吸附；一律用外层 wrapper 的文档位置来算才不会漂移
  const foldedCaseOf = (dom: HTMLElement): number => {
    const wrp = dom.closest<HTMLElement>('.case_wrp');
    const idx = wrp && wrp.dataset.caseIdx !== undefined ? Number(wrp.dataset.caseIdx) : -1;
    return idx >= 0 && folded[idx] ? idx : -1;
  };
  const caseRoot = document.querySelector<HTMLElement>('.rich_media_area_primary_inner');
  caseRoot?.addEventListener('click', (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    // 标题里的「文章来源」等链接照常打开，不触发折叠
    if (!target || target.closest('a')) return;
    const title = target.closest<HTMLElement>('.mp_artical_style_section_title');
    if (!title) return;
    for (let col = 0; col < columnTitles.length; col += 1) {
      const idx = columnTitles[col].indexOf(title);
      if (idx < 0) continue;
      folded[idx] = !folded[idx];
      applyFold(idx);
      return;
    }
  });

  // sticky 标题要贴在 .demo_title 下沿，按实际高度写 CSS 变量（字体/换行变化也不跑偏）
  const syncDemoTitleHeight = (): void => {
    const demoTitle = byId('dark_title').parentElement;
    if (demoTitle) {
      document.documentElement.style.setProperty('--demo-title-h', `${demoTitle.offsetHeight}px`);
    }
  };
  syncDemoTitleHeight();
  window.addEventListener('resize', syncDemoTitleHeight);

  return { columnTitles, foldedCaseOf };
};
