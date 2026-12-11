// hover 显示颜色：把算法挂在节点上的 data-darkmode-* expando 还原成 DM/LM 色值与对比度
import { byId, cell } from './dom';
import {
  CHANGED_COLOR,
  DEFAULT_DARK_BG_COLOR,
  DEFAULT_DARK_TEXT_COLOR,
  DEFAULT_LIGHT_BG_COLOR,
  DEFAULT_LIGHT_TEXT_COLOR,
  WARN_COLOR,
} from './config';
import { dm } from './darkmode';
import { validateFilter, validateOpt } from './validate';

// 算法会把色值等数据以 data-darkmode-* expando 挂在节点上
type ExpandoElement = HTMLElement & Record<string, unknown>;

interface ColorInfo {
  color?: string;
  bgcolor?: string;
  bgimage?: boolean;
  complementary?: string;
  originalColor?: string;
  originalBgcolor?: string;
}

const toFixed2 = (num: number): number => Math.trunc(num * 1000) / 1000;
const color2str = (color: unknown): string => {
  // 算法内部存的是颜色对象（不是库里的 rgb 实例），直接用它的 toString() 可能输出 hsl()/百分比等
  // 老 webview 不支持的写法，统一用对外 API 转成 rgb()/rgba()
  if (typeof color === 'string') return color;
  return dm.colorToCssString(color);
};
// 借 CSSOM 把配置里的 hex / rgba 默认色规范化成 rgb()/rgba()，才能和 expando 的色值直接比较
const normalizeCssColor = (css: string): string => {
  const probe = document.createElement('span');
  probe.style.color = css;
  return probe.style.color || css;
};
const dmTextDefault = normalizeCssColor(DEFAULT_DARK_TEXT_COLOR);
const dmBgDefault = normalizeCssColor(DEFAULT_DARK_BG_COLOR);
const lmTextDefault = normalizeCssColor(DEFAULT_LIGHT_TEXT_COLOR);
const lmBgDefault = normalizeCssColor(DEFAULT_LIGHT_BG_COLOR);

export const initMarker = (): void => {
  const marker = byId('dark_marker');
  const markerLines = marker.querySelectorAll('.marker_line');
  const container = byId('dark');

  container.addEventListener('mouseover', (e: MouseEvent) => {
    const target = e.target as ExpandoElement | null;
    if (!target || validateFilter(target)) return;

    const rect = target.getBoundingClientRect();
    const scrollTop = document.body.scrollTop || document.documentElement.scrollTop;
    marker.style.top = `${scrollTop + rect.top}px`;

    const colorObj: ColorInfo = {};
    Object.keys(target).forEach((key) => {
      if (key.indexOf('data-darkmode-color-') === 0) {
        colorObj.color = color2str(target[key]);
      } else if (key.indexOf('data-darkmode-bgcolor-') === 0) {
        colorObj.bgcolor = color2str(target[key]);
      } else if (key.indexOf('data-darkmode-bgimage-') === 0) {
        colorObj.bgimage = true;
      } else if (key.indexOf('data-darkmode-complementary-bgimagecolor-') === 0) {
        colorObj.complementary = color2str(target[key]);
      } else if (key.indexOf('data-darkmode-original-color-') === 0) {
        colorObj.originalColor = color2str(target[key]);
      } else if (key.indexOf('data-darkmode-original-bgcolor-') === 0) {
        colorObj.originalBgcolor = color2str(target[key]);
      }
    });
    const dmContrast = dm.getContrast(colorObj.color || DEFAULT_DARK_TEXT_COLOR, colorObj.bgcolor || DEFAULT_DARK_BG_COLOR);
    const lmContrast = dm.getContrast(colorObj.originalColor || DEFAULT_LIGHT_TEXT_COLOR, colorObj.originalBgcolor || DEFAULT_LIGHT_BG_COLOR);

    markerLines.forEach((line, idx) => {
      const lineEl = line as HTMLElement;
      switch (idx) {
        case 0: {
          // 显示「默认」说明没有算法记录的具体色值，此时不参与 DM/LM 差异高亮
          const dmColor = colorObj.color && colorObj.color !== dmTextDefault ? colorObj.color : '';
          cell(line, 0).style.backgroundColor = dmColor || DEFAULT_DARK_TEXT_COLOR;
          cell(line, 2).innerHTML = dmColor || '默认';
          lineEl.style.display = 'flex';
          lineEl.style.color = (dmColor && (dmColor || DEFAULT_DARK_TEXT_COLOR) !== (colorObj.originalColor || DEFAULT_LIGHT_TEXT_COLOR)) ? CHANGED_COLOR : '';
          break;
        }
        case 1: {
          const dmBg = colorObj.bgcolor && colorObj.bgcolor !== dmBgDefault ? colorObj.bgcolor : '';
          cell(line, 0).style.backgroundColor = dmBg || DEFAULT_DARK_BG_COLOR;
          cell(line, 2).innerHTML = dmBg || '默认';
          lineEl.style.display = 'flex';
          lineEl.style.color = (dmBg && (dmBg || DEFAULT_DARK_BG_COLOR) !== (colorObj.originalBgcolor || DEFAULT_LIGHT_BG_COLOR)) ? CHANGED_COLOR : '';
          break;
        }
        case 2:
          lineEl.style.display = colorObj.bgimage ? 'flex' : 'none';
          break;
        case 3: {
          const complementary = colorObj.complementary;
          if (complementary) {
            cell(line, 0).style.backgroundColor = complementary;
            cell(line, 2).innerHTML = complementary;
            lineEl.style.display = 'flex';
          } else {
            lineEl.style.display = 'none';
          }
          break;
        }
        case 4:
          cell(line, 1).innerHTML = String(toFixed2(dmContrast));
          lineEl.style.color = (dmContrast < validateOpt.minContrast && dmContrast < lmContrast) ? WARN_COLOR : '';
          lineEl.style.display = 'flex';
          break;
        case 5: {
          const lmColor = colorObj.originalColor && colorObj.originalColor !== lmTextDefault ? colorObj.originalColor : '';
          cell(line, 0).style.backgroundColor = lmColor || DEFAULT_LIGHT_TEXT_COLOR;
          cell(line, 2).innerHTML = lmColor || '默认';
          lineEl.style.display = 'flex';
          break;
        }
        case 6: {
          const lmBg = colorObj.originalBgcolor && colorObj.originalBgcolor !== lmBgDefault ? colorObj.originalBgcolor : '';
          cell(line, 0).style.backgroundColor = lmBg || DEFAULT_LIGHT_BG_COLOR;
          cell(line, 2).innerHTML = lmBg || '默认';
          lineEl.style.display = 'flex';
          break;
        }
        case 7:
          cell(line, 1).innerHTML = String(toFixed2(lmContrast));
          lineEl.style.display = 'flex';
          break;
      }
    });
  }, false);
};
