// 校验结果：面板、常驻红点、跳转定位，以及跟随布局变化的重算。
import { byId } from './dom';
import { DARK_COLUMN_INDEX } from './config';
import { dm } from './darkmode';
import type { CaseModel } from './cases';
import type { ValidateOptions, ValidateResult } from './types';

export const validateOpt: ValidateOptions = {
  minContrast: 2,
  ignoreRules: 'text-bg-gradient',
  validateExpando: true,
};
export const validateFilter = (node: HTMLElement): boolean => node.classList.contains('validate_ignore');

interface DotPosition {
  dom: HTMLElement;
  y: number;
  foldedIdx: number; // -1 表示节点所在 case 未折叠
}

interface DotGroup {
  y: number;
  lastY: number;
  count: number;
  dom: HTMLElement;
  foldedIdx: number;
}

export interface ValidateController {
  scheduleDots: () => void;
  refreshValidate: () => void;
}

// 校验：注册在 run 的 end 回调里、clear() 之前执行（见 darkmode.ts 的 onEnd）。
// case 结构要等两次 run 完成后才有，用 getter 延迟获取；按钮只作为「查看结果」的入口
export const initValidate = (getCases: () => CaseModel | undefined): ValidateController => {
  const validatePanel = byId('validate_panel');
  const validateBadge = byId('validate_badge');
  const validateDots = byId('validate_dots');
  const container = byId('dark');
  let validateResults: ValidateResult[] = [];

  const jumpToValidateNode = (dom: HTMLElement): void => {
    const caseModel = getCases();
    const foldedIdx = caseModel ? caseModel.foldedCaseOf(dom) : -1;
    // 折叠 case 里的节点 display:none，scrollIntoView 无效；改跳到该 case 的标题。
    // 用 wrapper 做滚动锚点（标题 sticky 时自身位置会吸附），红框仍打在标题上
    const target = foldedIdx >= 0 && caseModel ? caseModel.columnTitles[DARK_COLUMN_INDEX][foldedIdx] : dom;
    const anchor = foldedIdx >= 0 ? (target.parentElement as HTMLElement) : dom;
    anchor.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    target.classList.add('validate_flash');
    setTimeout(() => target.classList.remove('validate_flash'), 1600);
  };

  const renderValidatePanel = (): void => {
    validatePanel.innerHTML = '';
    validateBadge.textContent = validateResults.length ? String(validateResults.length) : '';
    validateBadge.style.display = validateResults.length ? 'inline-block' : 'none';
    if (!validateResults.length) {
      const empty = document.createElement('span');
      empty.className = 'validate_empty';
      empty.textContent = '校验通过，无问题';
      validatePanel.appendChild(empty);
      return;
    }
    validateResults.forEach((item, idx) => {
      const row = document.createElement('a');
      row.href = 'javascript:;';
      row.className = 'validate_item';
      row.title = item.violateRules;
      const no = document.createElement('span');
      no.className = 'validate_idx';
      no.textContent = String(idx + 1);
      const key = document.createElement('span');
      key.className = 'validate_key';
      key.textContent = String(item.key || '').replace('darkmode-', '');
      const text = document.createElement('span');
      text.className = 'validate_text';
      text.textContent = (item.dom.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20) || item.dom.tagName.toLowerCase();
      row.appendChild(no);
      row.appendChild(key);
      row.appendChild(text);
      row.addEventListener('click', (e) => {
        e.preventDefault();
        jumpToValidateNode(item.dom);
      });
      validatePanel.appendChild(row);
    });
  };

  // 相近位置的多个失败节点合并成一个红点，避免刷屏；红点表示该位置附近有问题
  const renderValidateDots = (): void => {
    validateDots.innerHTML = '';
    if (!validateResults.length) return;
    const baseTop = (validateDots.parentElement as HTMLElement).getBoundingClientRect().top;
    const positions: DotPosition[] = validateResults
      .map((item) => {
        const caseModel = getCases();
        const foldedIdx = caseModel ? caseModel.foldedCaseOf(item.dom) : -1;
        // 折叠 case 的问题统一落到标题行：标题会 sticky，用不随滚动漂移的 wrapper 定位
        const anchor = foldedIdx >= 0 && caseModel ? (caseModel.columnTitles[DARK_COLUMN_INDEX][foldedIdx].parentElement as HTMLElement) : item.dom;
        return { dom: item.dom, y: anchor.getBoundingClientRect().top - baseTop, foldedIdx };
      })
      .sort((a, b) => a.y - b.y);
    const groups: DotGroup[] = [];
    positions.forEach((p) => {
      const last = groups[groups.length - 1];
      // 同一折叠 case 聚成一个点；折叠区与未折叠区（以及不同 case）不混在一起
      if (last && last.foldedIdx === p.foldedIdx && p.y - last.lastY < 48) {
        last.count += 1;
        last.lastY = p.y;
      } else {
        groups.push({ y: p.y, lastY: p.y, count: 1, dom: p.dom, foldedIdx: p.foldedIdx });
      }
    });
    groups.forEach((g) => {
      const dot = document.createElement('span');
      dot.className = 'validate_dot';
      // 折叠 case 的红点对齐标题行中线，其余保持原位置；样式与普通红点完全一致
      const caseModel = getCases();
      const offset = g.foldedIdx >= 0 && caseModel
        ? Math.max(0, (caseModel.columnTitles[DARK_COLUMN_INDEX][g.foldedIdx].offsetHeight - 9) / 2)
        : 0;
      dot.style.top = `${g.y + offset}px`;
      dot.title = `附近 ${g.count} 个校验问题（点击跳转）`;
      dot.addEventListener('click', () => jumpToValidateNode(g.dom));
      validateDots.appendChild(dot);
    });
  };

  // 图片/字体加载、内容插入、窗口缩放都会改变问题节点的纵向位置，load 事件太早且只触发一次，
  // 用 ResizeObserver 持续跟随布局变化重算红点位置
  let dotRaf = 0;
  const scheduleDots = (): void => {
    if (dotRaf) return; // 同一帧内的多次通知合并成一次，避免 ResizeObserver loop
    dotRaf = requestAnimationFrame(() => {
      dotRaf = 0;
      renderValidateDots();
    });
  };
  const validateObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleDots) : null;

  const refreshValidate = (): void => {
    validateResults = dm.validate(container, validateOpt, validateFilter) || [];
    renderValidatePanel();
    renderValidateDots();
    // 问题节点自身尺寸变化也要能触发重算（容器总高度不变但内部重排的情况）
    if (validateObserver) {
      validateResults.forEach((item) => validateObserver.observe(item.dom));
    }
  };

  byId('reset').addEventListener('click', () => {
    dm.reset();
    validateResults = [];
    renderValidatePanel();
    renderValidateDots();
  });

  // 首次校验由 run 的 end 回调触发（在 clear 之前）；observe() 会立即回调一次，
  // 此后布局每次变化都会重算红点
  if (validateObserver) {
    validateObserver.observe(container);
    validateObserver.observe(container.parentElement as HTMLElement);
    validateObserver.observe(document.body);
  } else {
    window.addEventListener('resize', scheduleDots);
  }

  return { scheduleDots, refreshValidate };
};
