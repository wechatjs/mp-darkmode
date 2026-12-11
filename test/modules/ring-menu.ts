// 环形 contextMenu：页面右键在点击位置弹出同心多环扇形菜单，
// case 从 0°（12 点方向）起顺时针排：内环 6 个，之后每环容量翻倍（6 / 12 / 24 / 48 ...），
// 放不下就自动往外扩一环；点击扇形后平滑滚动到对应 case
import { byId } from './dom';

interface Ring {
  count: number;
  r1: number;
  r2: number;
}

export const initRingMenu = (): void => {
  const MENU_ID = 'ring_context_menu';
  const COLUMN_ID = 'dark'; // 三列结构一致，取其中一列枚举 case
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HOLE_RADIUS = 42; // 中心空洞半径
  const RING_WIDTH = 36; // 每环厚度
  const BASE_CAPACITY = 6; // 内环容量
  const LABEL_MIN_ANGLE = 9; // 小于这个角度就不显示编号，避免挤成一团
  const HUD_MARGIN = 14; // 外圈刻度/描边留白
  const HINT_DEFAULT = '点击跳转<br>对应case'; // 未悬停时的中心提示（一行放不下，拆两行）

  const closeMenu = (): void => {
    const menu = document.getElementById(MENU_ID);
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
  };

  // case 名称：去掉标题里我们自己插入的编号，避免和前缀的 #N 重复
  const caseName = (el: Element): string => {
    let text = '';
    Array.from(el.childNodes).forEach((node) => {
      const maybeEl = node as Element;
      if (node.nodeType === Node.ELEMENT_NODE && maybeEl.classList.contains('case_no')) return;
      text += node.textContent ?? '';
    });
    return text.replace(/\s+/g, ' ').trim();
  };

  // 规划每一环放几个 case：内环 6 个，往外每环容量翻倍，最后一环装剩余
  const planRings = (total: number): Ring[] => {
    const rings: Ring[] = [];
    let capacity = BASE_CAPACITY;
    let rest = total;
    while (rest > 0) {
      const idx = rings.length;
      const count = Math.min(capacity, rest);
      rings.push({
        count,
        r1: HOLE_RADIUS + idx * RING_WIDTH,
        r2: HOLE_RADIUS + (idx + 1) * RING_WIDTH,
      });
      rest -= count;
      capacity *= 2;
    }
    return rings;
  };

  // 角度转坐标：0° 指向 12 点，顺时针为正
  const polar = (radius: number, angle: number): [number, number] => {
    const rad = (angle - 90) * Math.PI / 180;
    return [radius * Math.cos(rad), radius * Math.sin(rad)];
  };

  // 环形扇形的 path
  const sectorPath = (r1: number, r2: number, a1: number, a2: number): string => {
    const p1 = polar(r2, a1);
    const p2 = polar(r2, a2);
    const p3 = polar(r1, a2);
    const p4 = polar(r1, a1);
    const largeArc = a2 - a1 > 180 ? 1 : 0;
    return `M${p1[0].toFixed(2)},${p1[1].toFixed(2)}` +
      `A${r2},${r2} 0 ${largeArc} 1 ${p2[0].toFixed(2)},${p2[1].toFixed(2)}` +
      `L${p3[0].toFixed(2)},${p3[1].toFixed(2)}` +
      `A${r1},${r1} 0 ${largeArc} 0 ${p4[0].toFixed(2)},${p4[1].toFixed(2)}Z`;
  };

  const openMenu = (clientX: number, clientY: number): void => {
    closeMenu();

    const column = document.getElementById(COLUMN_ID);
    if (!column) return;
    const targets = Array.from(column.querySelectorAll<HTMLElement>('.mp_artical_style_section_title'));
    const total = targets.length;
    if (!total) return;

    const rings = planRings(total);
    const radius = rings[rings.length - 1].r2; // 整圈外半径
    const outer = radius + HUD_MARGIN; // 留出外圈刻度/描边的空间

    // 圆心收敛到视口内，避免贴边时被裁掉
    const pad = outer + 8;
    const cx = Math.min(Math.max(clientX, pad), Math.max(pad, window.innerWidth - pad));
    const cy = Math.min(Math.max(clientY, pad), Math.max(pad, window.innerHeight - pad));

    const menu = document.createElement('div');
    menu.className = 'ring_menu';
    menu.id = MENU_ID;
    menu.style.left = `${cx - outer}px`;
    menu.style.top = `${cy - outer}px`;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(outer * 2));
    svg.setAttribute('height', String(outer * 2));
    svg.setAttribute('viewBox', `${-outer} ${-outer} ${outer * 2} ${outer * 2}`);

    // 中心孔底色，避免透出页面内容
    const hole = document.createElementNS(SVG_NS, 'circle');
    hole.setAttribute('r', String(HOLE_RADIUS));
    hole.setAttribute('fill', 'rgba(5, 17, 30, 0.96)');
    svg.appendChild(hole);

    const hint = document.createElement('div');
    hint.className = 'ring_menu_hint';
    hint.innerHTML = HINT_DEFAULT;

    // 单个扇形 + 编号；每次调用都有独立作用域，不再依赖 var 的函数作用域
    const addSector = (ring: Ring, sectorIndex: number, targetIndex: number): void => {
      const step = 360 / ring.count; // 每个扇形占的角度，如 12 个就是 30°
      const labelRadius = (ring.r1 + ring.r2) / 2;
      const startAngle = sectorIndex * step;
      const endAngle = startAngle + step;
      const midAngle = (startAngle + endAngle) / 2;
      const target = targets[targetIndex];
      const no = targetIndex + 1;

      const sector = document.createElementNS(SVG_NS, 'path');
      sector.setAttribute('d', sectorPath(ring.r1, ring.r2, startAngle, endAngle));
      sector.setAttribute('class', 'ring_menu_sector');
      sector.addEventListener('mouseenter', () => {
        hint.textContent = `#${no} ${caseName(target)}`;
      });
      sector.addEventListener('mouseleave', () => {
        hint.innerHTML = HINT_DEFAULT;
      });
      sector.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenu();
        // 标题是 sticky 的，getBoundingClientRect().top 返回吸附后的视口位置，不能当文档偏移用；
        // 改取外层 .case_wrp（普通块）定位，再减掉始终吸顶的 .demo_title 高度
        const stickyTitle = byId('dark_title').parentElement;
        const stickyHeight = stickyTitle ? stickyTitle.offsetHeight : 0;
        const anchor = target.closest<HTMLElement>('.case_wrp') || target;
        const top = anchor.getBoundingClientRect().top + window.pageYOffset - stickyHeight - 8;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      });
      svg.appendChild(sector);

      if (step >= LABEL_MIN_ANGLE) {
        const pos = polar(labelRadius, midAngle);
        const label = document.createElementNS(SVG_NS, 'text');
        label.setAttribute('x', String(Math.round(pos[0])));
        label.setAttribute('y', String(Math.round(pos[1])));
        label.setAttribute('class', 'ring_menu_label');
        label.textContent = `#${no}`;
        svg.appendChild(label);
      }
    };

    let caseIndex = 0;
    rings.forEach((ring) => {
      for (let i = 0; i < ring.count; i += 1) {
        addSector(ring, i, caseIndex + i);
      }
      caseIndex += ring.count;
    });

    // HUD 装饰：外圈细环 + 0°/90°/180°/270° 四个方位刻度
    const outline = document.createElementNS(SVG_NS, 'circle');
    outline.setAttribute('r', String(radius));
    outline.setAttribute('fill', 'none');
    outline.setAttribute('stroke', 'rgba(90, 220, 255, 0.5)');
    outline.setAttribute('stroke-width', '1');
    svg.appendChild(outline);

    [0, 90, 180, 270].forEach((angle) => {
      const from = polar(radius + 3, angle);
      const to = polar(radius + 9, angle);
      const tick = document.createElementNS(SVG_NS, 'line');
      tick.setAttribute('x1', from[0].toFixed(2));
      tick.setAttribute('y1', from[1].toFixed(2));
      tick.setAttribute('x2', to[0].toFixed(2));
      tick.setAttribute('y2', to[1].toFixed(2));
      tick.setAttribute('stroke', 'rgba(130, 235, 255, 0.75)');
      tick.setAttribute('stroke-width', '2');
      svg.appendChild(tick);
    });

    menu.appendChild(svg);
    menu.appendChild(hint);
    document.body.appendChild(menu);
  };

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(e.clientX, e.clientY);
  });
  document.addEventListener('click', (e) => {
    const target = e.target as Element | null;
    if (!target || !target.closest || !target.closest(`#${MENU_ID}`)) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.keyCode === 27) closeMenu();
  });
  window.addEventListener('resize', closeMenu);
};
