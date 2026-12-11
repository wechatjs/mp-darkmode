/**
 * @name 样式相关操作工具对象
 *
 * @class CssUtils
 *
 * @attr {boolean} isFinish 是否运行过Dark Mode处理逻辑（写入过非首屏样式表则表示已运行过）
 *
 * @method genCssKV 生成css键值对
 * @param {string} key css属性
 * @param {string} val css值
 * @return {string} css键值对
 *
 * @method genCss 生成css，包括css选择器
 * @param {string} className DOM节点类名
 * @param {string} cssKV     css键值对
 * @return {string} css
 *
 * @method addCss 加入css
 * @param {string}  css                      css样式
 * @param {boolean} [isFirstPageStyle=false] 是否首屏样式
 * @return void
 *
 * @method writeStyle 写入样式表
 * @param {boolean} [isFirstPageStyle=false] 是否首屏样式
 * @return void
 *
 * @method watch 监听生成css键值对
 * @param {string} key  css属性
 * @param {Function} cb 回调函数
 * @return void
 *
 * @method unwatch 取消监听生成css键值对
 * @param {string} key css属性
 * @return void
 *
 * @method clear 清空尚未写入的 CSS 中间产物与 watch() 注册的回调
 * @return void
 *
 * @method reset 移除已写入的样式表并重置状态
 * @return void
 *
 */

// 常量
import {
  MEDIA_QUERY,
  STYLE_ID,
  HTML_CLASS,
  PLUGIN_PAGE_STYLE_ATTR,
} from './constant';

// Darkmode配置
import config from './config';

import {
  plugins, // 插件系统
  sdk
} from './global';

enum CssUtilsPrivateAttr {
  FIRST_PAGE_STYLE = '_firstPageStyle',
  OTHER_PAGE_STYLE = '_otherPageStyle',
}

type StyleItem = {
  target: CssUtils | typeof plugins;
  key: (PLUGIN_PAGE_STYLE_ATTR | CssUtilsPrivateAttr)[];
  needMediaQuery: boolean;
};

export default class CssUtils {
  [CssUtilsPrivateAttr.FIRST_PAGE_STYLE] = ''; // 首屏样式
  [CssUtilsPrivateAttr.OTHER_PAGE_STYLE] = ''; // 非首屏样式

  _watcher: { [property: string]: () => void } = {}; // 监听器，用于监听生成css键值对
  _styleIdx = 0; // 样式表索引值

  isFinish = false; // 是否运行过Dark Mode处理逻辑（写入过非首屏样式表则表示已运行过）

  constructor() {}

  // 生成css键值对
  genCssKV(key: string, val: string): string {
    this._watcher[key]?.();
    return `${key}: ${val} !important;`;
  }

  // 生成css，包括css选择器
  genCss(className: string, cssKV: string): string {
    return `${config.mode === 'dark' ? `html.${HTML_CLASS} ` : ''}${config.cssSelectorsPrefix && `${config.cssSelectorsPrefix} `}.${className}{${cssKV}}`;
  }

  // 加入css
  addCss(css: string, isFirstPageStyle = false) {
    this[isFirstPageStyle ? CssUtilsPrivateAttr.FIRST_PAGE_STYLE : CssUtilsPrivateAttr.OTHER_PAGE_STYLE] += css;
    plugins.addCss(isFirstPageStyle);
  }

  // 写入样式表
  writeStyle(isFirstPageStyle = false) {
    !isFirstPageStyle && sdk.isDarkmode && (this.isFinish = true); // 在Dark Mode下一旦写入了非首屏样式表，则认为已经运行过Dark Mode处理逻辑

    // 获取样式表内容
    const styles = [
      ...(sdk.isDarkmode ? [{
        target: this,
        key: [CssUtilsPrivateAttr.FIRST_PAGE_STYLE, CssUtilsPrivateAttr.OTHER_PAGE_STYLE],
        needMediaQuery: true
      }] : []),
      {
        target: plugins,
        key: [PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE, PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE],
        needMediaQuery: true
      }, {
        target: plugins,
        key: [PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE_NO_MQ, PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE_NO_MQ],
        needMediaQuery: false
      },
    ].map(({
      target,
      key: [first, other],
      needMediaQuery
    }: StyleItem) => {
      let style = '';
      if (!isFirstPageStyle) { // 如果是写入非首屏样式表，则连同首屏样式一起写入
        if (target instanceof CssUtils) {
          style = target[other as CssUtilsPrivateAttr] = target[first as CssUtilsPrivateAttr] + target[other as CssUtilsPrivateAttr];
          // 清空内存中的数据
          target[first as CssUtilsPrivateAttr] = '';
          target[other as CssUtilsPrivateAttr] = '';
        } else {
          style = target[other as PLUGIN_PAGE_STYLE_ATTR] = target[first as PLUGIN_PAGE_STYLE_ATTR] + target[other as PLUGIN_PAGE_STYLE_ATTR];
          // 清空内存中的数据
          target[first as PLUGIN_PAGE_STYLE_ATTR] = '';
          target[other as PLUGIN_PAGE_STYLE_ATTR] = '';
        }
      } else {
        if (target instanceof CssUtils) {
          style = target[first as CssUtilsPrivateAttr];
          // 清空内存中的数据
          target[first as CssUtilsPrivateAttr] = '';
        } else {
          style = target[first as PLUGIN_PAGE_STYLE_ATTR];
          // 清空内存中的数据
          target[first as PLUGIN_PAGE_STYLE_ATTR] = '';
        }
      }

      if (style) return (config.mode === 'dark' || !needMediaQuery) ? style : `@media ${MEDIA_QUERY} {${style}}`;
      return '';
    }).join('');

    // 写入样式表
    styles && !config.noEmit && document.head.insertAdjacentHTML('beforeend', `<style id="${STYLE_ID}_${this._styleIdx++}" type="text/css">${styles}</style>`);
  }

  // 监听生成css键值对
  watch(key: string, cb: () => void) {
    this._watcher[key] = cb;
  }

  // 取消监听生成css键值对
  unwatch(key: string) {
    delete this._watcher[key];
  }

  // 清空尚未写入的 CSS 中间产物与内部 watch() 回调。
  // 两个 CSS 字符串在 writeStyle 后本就为空，这里作为中途 clear 的兜底；
  // _watcher 由 sdk.convert 的 needReset 场景临时注册，正常路径会 unwatch，异常路径需在此兜底。
  clear() {
    this[CssUtilsPrivateAttr.FIRST_PAGE_STYLE] = '';
    this[CssUtilsPrivateAttr.OTHER_PAGE_STYLE] = '';
    this._watcher = {};
  }

  // 移除已写入的样式表并重置状态
  reset() {
    for (let i = 0; i < this._styleIdx; i++) {
      const style = document.getElementById(`${STYLE_ID}_${i}`);
      style?.parentNode?.removeChild(style);
    }
    this.clear();
    this.isFinish = false;
    this._styleIdx = 0;
  }
};
