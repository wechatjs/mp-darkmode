/**
 * @name 校验器
 *
 * @function validate 校验
 * @param {HTMLElement}    container 要校验的容器节点
 * @param {ValidateOption} opt       校验配置
 * @param {ValidateFilter} [filter]  过滤器
 * @return {ValidateResult[]} 校验结果
 *
 */

import type {
  ValidateOption,
  ValidateFilter,
  ValidateResult
} from '../darkmode.d';

// 常量
import {
  COLORATTR,
  BGCOLORATTR,
  ORIGINAL_COLORATTR,
  ORIGINAL_BGCOLORATTR,
  BGGRADIENT_MIXCOLORATTR,

  URL_REGEXP,

  WHITESPACE_SPLIT_REGEXP,
  WHITESPACE_GLOBAL_REGEXP,

  VALIDATE_IGNORE_RULES
} from './constant';

// Darkmode配置
import config, {
  getStyle,
  getAttr,
} from './config';

import {
  ColorParser,
  colorToCssString,
  getContrast,
  mixColors,
  type ColorParam,
} from './color';

import { hasTextNode } from './domUtils';

export function validate(container: HTMLElement, opt: ValidateOption = {}, filter?: ValidateFilter): ValidateResult[] {
  // 全文级忽略规则：取值与节点级 data-ignore-dm 一致（空格分隔），两者取并集
  const globalIgnoreRules = (opt.ignoreRules || '').split(WHITESPACE_SPLIT_REGEXP).filter(Boolean);
  // 把任意色值（css 字符串 / ColorInstance）规范化成浏览器统一的 css 色值，便于比较。
  // 复用同一个脱离文档的临时节点，避免每个节点都创建元素。
  const colorProbe = document.createElement('span');
  const normalizeColor = (value: unknown): string => {
    const parsed = ColorParser(value as ColorParam);
    if (!parsed) return '';
    colorProbe.style.color = ''; // 清空，防止上次的合法值残留
    colorProbe.style.color = colorToCssString(parsed);
    return colorProbe.style.color;
  };
  const treeWalker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT, node => {
    if (!(node instanceof HTMLElement)) return NodeFilter.FILTER_REJECT; // 忽略非元素节点
    if (getStyle(node, 'display') === 'none') return NodeFilter.FILTER_REJECT; // 忽略不可见节点以及其所有子节点
    if (URL_REGEXP.test(getStyle(node, 'backgroundImage') || '') || URL_REGEXP.test(getStyle(node, 'webkitBorderImage') || getStyle(node, 'borderImage') || '')) return NodeFilter.FILTER_REJECT; // 忽略有背景图片的节点以及其所有子节点
    if (node instanceof SVGElement) return NodeFilter.FILTER_REJECT; // 忽略SVG节点以及其所有子节点
    if (filter?.(node)) return NodeFilter.FILTER_SKIP; // 忽略filter(node)返回true的节点
    return NodeFilter.FILTER_ACCEPT;
  });
  const cases: ValidateResult[] = [];
  while (treeWalker.nextNode()) {
    const currentNode = treeWalker.currentNode;
    if (currentNode instanceof HTMLElement) {
      const ignoreRules = globalIgnoreRules.concat((currentNode.dataset.ignoreDm || '').split(WHITESPACE_SPLIT_REGEXP).filter(Boolean));

      if (ignoreRules.indexOf(VALIDATE_IGNORE_RULES.LOW_CONTRAST) === -1 && Array.prototype.some.call(currentNode.childNodes, child => child.nodeType === 3 && child.nodeValue.replace(WHITESPACE_GLOBAL_REGEXP, '').length)) { // 有文本内容，校验对比度
        const dmContrast = getContrast(getAttr(currentNode, COLORATTR) || config.defaultDarkTextColor, getAttr(currentNode, BGCOLORATTR) || config.defaultDarkBgColor);
        // 只报「转换后对比度不达标且比 Light Mode 更差」的节点：原文自身就低对比度时，
        // 说明问题来自内容而非算法，不该算作 Dark Mode 转换的违规
        if (dmContrast < (opt.minContrast || 1.5)) {
          const lmContrast = getContrast(getAttr(currentNode, ORIGINAL_COLORATTR) || config.defaultLightTextColor, getAttr(currentNode, ORIGINAL_BGCOLORATTR) || config.defaultLightBgColor);
          if (dmContrast < lmContrast) {
            cases.push({
              dom: currentNode,
              key: 'darkmode-low-contrast',
              violateRules: '文字与背景色对比度太低（参考文档#4.1.1使用对比度适中的颜色）',
              dmContrast,
              lmContrast,
            });
          }
        }
      }

      if (ignoreRules.indexOf(VALIDATE_IGNORE_RULES.TEXT_BG_GRADIENT) === -1 && getAttr(currentNode, BGGRADIENT_MIXCOLORATTR)) {
        cases.push({
          dom: currentNode,
          key: 'darkmode-no-gradient',
          violateRules: '文字背景尽量不要使用渐变（参考文档#4.1.2如非必要，文字背景尽量不要使用渐变）',
        });
      }

      // expando 记录的 DM 前景色与实际渲染前景色不一致：
      // 用于验证 COLORATTR 的可信度。内部排查用，默认不启用，需显式传 opt.validateExpando。
      // 只检查「算法实际参与颜色决策、且子树里有文本」的节点：算法仅从内联样式提取前景色，
      // 无内联 color / -webkit-text-fill-color 时渲染色由平台或外部样式决定；无文本节点
      // 的颜色不可见（如只含 <br> 的包装层），COLORATTR 只是继承传递的内部上下文，
      // 两者本就不该相等（否则会大量误报）。hasTextNode 与 sdk.convert 的判定口径一致。
      // COLORATTR 存的是「文字色按 normal 模式合成到底色上」的等效色，直接和 css 里的原始色值比
      // 会把半透明色 / 已合成实色的差异当成错误；因此两侧都用当前节点的 DM 底色各做一次
      // mixColors，比较实际呈现色。-webkit-text-fill-color 优先级高于 color，优先取它。
      if (opt.validateExpando) {
        const expandoColor = getAttr(currentNode, COLORATTR);
        const hasInlineColor = !!(getStyle(currentNode, 'color') || getStyle(currentNode, 'webkitTextFillColor'));
        if (expandoColor && hasInlineColor && hasTextNode(currentNode)) {
          const bgColor = getAttr(currentNode, BGCOLORATTR) || config.defaultDarkBgColor;
          const computedStyle = window.getComputedStyle(currentNode);
          const fillColor = computedStyle.webkitTextFillColor;
          const renderedColor = ColorParser(fillColor) ? fillColor : computedStyle.color;
          const normalizedExpando = normalizeColor(mixColors([bgColor, expandoColor]));
          const normalizedRendered = normalizeColor(mixColors([bgColor, renderedColor]));
          if (normalizedExpando && normalizedRendered && normalizedExpando !== normalizedRendered) {
            cases.push({
              dom: currentNode,
              key: 'darkmode-expando-mismatch',
              violateRules: `expando 记录的 DM 前景色 ${normalizedExpando} 与实际呈现色 ${normalizedRendered} 不一致（COLORATTR 可信度存疑）`,
            });
          }
        }
      }

      if (config.whitelist.attribute.some(attribute => currentNode.hasAttribute(attribute))) {
        cases.push({
          dom: currentNode,
          key: 'darkmode-whitelist',
          violateRules: '注意，此处包含白名单属性，会跳过darkmode算法转换（参考文档#4.5.1 指定节点跳过算法转换）',
        });
      }
    }
  }
  return cases;
};
