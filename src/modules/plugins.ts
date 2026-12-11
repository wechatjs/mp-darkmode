/**
 * @name 插件基类
 *
 * @class Plugin
 *
 * @attr {number}  loopTimes  已遍历次数（全部节点遍历结束算一次）
 * @attr {boolean} isDarkmode 是否为Dark Mode
 *
 * @method addCss 添加样式
 * @param {string}   className             DOM节点类名
 * @param {KvList[]} kvList                css键值对列表
 * @param {string}   kvList[0].key         css属性
 * @param {string}   kvList[0].value       css值
 * @param {boolean}  [needMediaQuery=true] 是否需要添加Dark Mode媒体查询
 * @return void
 *
 */

import {
  type KvList,
  PluginBaseAbstract,
  PLUGIN_HOOK,
  type PluginAbstract,
  type PluginConstructor,
} from '../darkmode.d';

// 常量
import {
  PLUGIN_PAGE_STYLE_ATTR,
} from './constant';

import {
  cssUtils, // 样式相关操作工具对象
  plugins, // 插件系统
  sdk
} from './global';

let cssNeedMQ: string[] = [];
let cssNoMQ: string[] = [];

class Plugin extends PluginBaseAbstract {
  constructor() {
    super();
  }

  // 遍历次数（全部节点遍历结束算一次）
  get loopTimes() {
    return plugins.loopTimes;
  }

  // 是否为Dark Mode
  get isDarkmode() {
    return sdk.isDarkmode;
  }

  // 添加样式
  addCss(className: string, kvList: KvList, needMediaQuery = true) {
    (needMediaQuery ? cssNeedMQ : cssNoMQ).push(cssUtils.genCss(className, kvList.map(({
      key,
      value
    }) => cssUtils.genCssKV(key, value)).join('')));
  }
}

/**
 * @name 插件系统
 *
 * @class Plugins
 *
 * @attr {number} length             已挂载的插件数量
 * @attr {number} loopTimes          已遍历次数（全部节点遍历结束算一次）
 * @attr {string} firstPageStyle     首屏样式
 * @attr {string} otherPageStyle     非首屏样式
 * @attr {string} firstPageStyleNoMQ 首屏样式（不需要加媒体查询）
 * @attr {string} otherPageStyleNoMQ 非首屏样式（不需要加媒体查询）
 *
 * @method extend 挂载插件
 * @param {PluginConstructor} plugin 插件构造函数
 * @return void
 *
 * @method emit 执行插件钩子
 * @param {PLUGIN_HOOK} name 钩子名称
 * @param {any[]}       args 钩子参数
 * @return void
 *
 * @method addCss 写入插件样式
 * @param {boolean} [isFirstPageStyle=false] 是否首屏样式
 * @return void
 *
 * @method clear 清空插件模块级待写入的 CSS 数组
 * @return void
 *
 * @method reset 重置
 * @return void
 *
 */

export default class Plugins {
  _plugins: PluginAbstract[] = []; // 已挂载的插件列表

  length = 0; // 已挂载的插件数量
  loopTimes = 0; // 已遍历次数（全部节点遍历结束算一次）
  [PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE] = '';
  [PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE] = '';
  [PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE_NO_MQ] = '';
  [PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE_NO_MQ] = '';

  constructor() {}

  // 挂载插件
  extend(plugin: PluginConstructor) {
    this._plugins.push(new (plugin(Plugin))());
    this.length++;
  }

  // 执行插件钩子
  emit(name: PLUGIN_HOOK, ...args: any[]) {
    this._plugins.forEach(plugin => {
      plugin[name]?.(...args);
    });
  }

  // 写入插件样式
  addCss(isFirstPageStyle: boolean = false) {
    if (isFirstPageStyle) {
      this[PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE] += cssNeedMQ.join('');
      this[PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE_NO_MQ] += cssNoMQ.join('');
    } else {
      this[PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE] += cssNeedMQ.join('');
      this[PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE_NO_MQ] += cssNoMQ.join('');
    }
  }

  // 清空插件模块级待写入的 CSS 数组（每次 convert 开头也会调用）
  clear() {
    cssNeedMQ = [];
    cssNoMQ = [];
  }

  // 重置
  reset() {
    this._plugins = [];
    this.length = 0;
    this.loopTimes = 0;
    this[PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE] = '';
    this[PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE] = '';
    this[PLUGIN_PAGE_STYLE_ATTR.FIRST_PAGE_STYLE_NO_MQ] = '';
    this[PLUGIN_PAGE_STYLE_ATTR.OTHER_PAGE_STYLE_NO_MQ] = '';
    this.clear();
  }
};
