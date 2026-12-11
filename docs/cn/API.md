[English](../en/API.md) | 简体中文

API
==============================

### `Darkmode.run(nodes[, options, container])`

- `nodes` &lt;HTMLElement[]&gt; 要进行 Dark Mode 转换的 DOM 节点数组。
- `options` &lt;Object&gt; Dark Mode 转换算法配置项，默认 `{}`。仅在尚未初始化时生效（已 `init()` 则跳过，不会重复提示）。
  - `options.begin` &lt;Function&gt; 一次处理开始时触发的回调，包括系统深浅色切换后由库内部触发的那次转换。
    - `type` &lt;string&gt; 触发类型 `'run'` 或 `'convertBg'`。
    - `isDarkmode` &lt;boolean&gt; 本次处理是否为 Dark Mode。
    - `isSwitch` &lt;boolean&gt; 本次转换是否由系统深浅色切换触发（区别于业务主动调用 `run()`）。
  - `options.showFirstPage` &lt;Function&gt; 首屏处理完成时触发的回调。
  - `options.error` &lt;Function&gt; 发生 error 时触发的回调。
    - `err` &lt;Error&gt; 错误对象。
  - `options.end` &lt;Function&gt; 一次处理结束时触发的回调，包括系统深浅色切换后由库内部触发的那次转换。
    - `type` &lt;string&gt; 触发类型 `'run'` 或 `'convertBg'`。
    - `isDarkmode` &lt;boolean&gt; 本次处理结束时是否为 Dark Mode。
    - `isSwitch` &lt;boolean&gt; 本次转换是否由系统深浅色切换触发（区别于业务主动调用 `run()`）。
  - `options.mode` &lt;string&gt; 强制指定的颜色模式（`dark` | `light`），指定后不再监听系统颜色。
  - `options.whitelist` &lt;Object&gt; 节点白名单，在白名单内的 DOM 将不会被转换。
    - `options.whitelist.tagName` &lt;string Array&gt; 标签名列表。
    - `options.whitelist.attribute` &lt;string Array&gt; 属性列表。
  - `options.needJudgeFirstPage` &lt;boolean&gt; 是否需要判断首屏，默认 `true`。
  - `options.delayBgJudge` &lt;boolean&gt; 是否延迟背景判断，默认 `false`。
  - `options.noEmit` &lt;boolean&gt; 是否不生成 &lt;style&gt;，默认 `false`。
  - `options.container` &lt;HTMLElement&gt; 延迟执行转换时使用的容器，默认 `null`。
  - `options.cssSelectorsPrefix` &lt;string&gt; CSS 选择器前缀，默认 `''`。
  - `options.defaultLightWebviewColor` &lt;string&gt; Light Mode 下 webview 颜色，默认 `#fff`。
  - `options.defaultLightBgColor` &lt;string&gt; Light Mode 下背景颜色，默认 `#fff`。
  - `options.defaultLightTextColor` &lt;string&gt; Light Mode 下字体颜色，默认 `#191919`。
  - `options.defaultDarkWebviewColor` &lt;string&gt; Dark Mode 下 webview 颜色，默认 `#000`。
  - `options.defaultDarkBgColor` &lt;string&gt; Dark Mode 下背景颜色，默认 `#191919`。
  - `options.defaultDarkTextColor` &lt;string&gt; Dark Mode 下字体颜色，默认 `#a3a3a3`。
  - `options.getStyle` &lt;Function&gt; 自定义「读取节点内联样式」的方法，默认 `null`（使用原生 DOM）。
  - `options.setStyle` &lt;Function&gt; 自定义「设置节点内联样式」的方法，默认 `null`（使用原生 DOM）。
  - `options.getClass` &lt;Function&gt; 自定义「读取节点 class」的方法，默认 `null`（使用原生 DOM）。
  - `options.setClass` &lt;Function&gt; 自定义「设置节点 class」的方法，默认 `null`（使用原生 DOM）。
  - `options.getAttr` &lt;Function&gt; 自定义「读取节点属性」的方法，默认 `null`（使用原生 DOM）。
  - `options.setAttr` &lt;Function&gt; 自定义「设置节点属性」的方法，默认 `null`（使用原生 DOM）。
- `container` &lt;HTMLElement&gt; 新增节点所属的容器节点，传入时会从该容器的祖先链重建样式继承关系。

> 以上 6 个钩子用于在**非标准浏览器环境**（如自定义渲染器、虚拟 DOM、SSR、编辑器等「类 DOM」对象）中接管算法对 DOM 的读写；不配置时全部走原生 DOM，行为不变。

初始化并运行 Dark Mode 转换算法。**注意：可多次运行转换算法，但配置只可设置一次。**

```javascript
Darkmode.run(document.body.querySelectorAll('*'), {
  mode: 'dark', // 强制指定深色模式
  ... // 其它配置项
});
```

### `Darkmode.init(options)`

- `options` 和 `Darkmode.run()` 中的 `options` 参数一致。

你也可以只初始化 Dark Mode 配置，之后再运行转换算法。**注意：为了避免因不同配置而导致转换产出的差异，配置只可设置一次。**

```javascript
Darkmode.init({
  begin: (type, isDarkmode, isSwitch) => { // Dark Mode 转换开始时触发；type 为触发场景，isDarkmode 表示是否为 Dark Mode，isSwitch 表示是否由系统深浅色切换触发
    console.log('begin', type, isDarkmode, isSwitch);
  },
  showFirstPage: () => { // 首屏处理完成时触发的回调
    console.log('showFirstPage');
  },
  error: err => { // 发生error时触发的回调，err为错误对象
    console.error(err);
  },
  end: (type, isDarkmode, isSwitch) => { // Dark Mode 转换结束时触发；type 为触发场景，isDarkmode 表示是否为 Dark Mode，isSwitch 表示是否由系统深浅色切换触发
    console.log('end', type, isDarkmode, isSwitch);
  },
  mode: 'dark', // 强制指定深色模式
  whitelist: { // 节点白名单，在白名单内的 DOM 将不会被转换
    tagName: ['a'], // 不转换 a 标签节点
    attribute: ['data-no-dark'], // 不转换带 data-no-dark 属性的节点
  },
  needJudgeFirstPage: true, // 是否需要判断首屏
  delayBgJudge: false, // 是否延迟背景判断
  container: null, // 延迟执行转换时使用的容器
  cssSelectorsPrefix: '', // css 选择器前缀
  defaultLightWebviewColor: '#fff', // Light Mode 下 webview 颜色
  defaultLightBgColor: '#fff', // Light Mode 下背景颜色
  defaultLightTextColor: '#191919', // Light Mode 下字体颜色
  defaultDarkWebviewColor: '#000', // Dark Mode 下 webview 颜色
  defaultDarkBgColor: '#191919', // Dark Mode 下背景颜色
  defaultDarkTextColor: '#a3a3a3', // Dark Mode 下字体颜色
});
```

### `Darkmode.convertBg(nodes)`

- `nodes` &lt;HTMLElement[]&gt; 要处理的背景节点列表（可包含非背景节点）。

处理背景。当配置项中的 `delayBgJudge = true` 时，可手动指定运行背景判断的时机。

```javascript
Darkmode.convertBg(document.body.querySelectorAll('*'));
```

### `Darkmode.updateStyle(node, styles)`

- `node` &lt;HTMLElement&gt; 要更新的节点。
- `styles` &lt;Object&gt; 更新的样式键值对对象，如：`{ color: '#ddd' }`。

更新节点 Dark Mode 样式。

```javascript
Darkmode.updateStyle(node, {
  color: '#191919',
  backgroundColor: '#fff',
});
```

### `Darkmode.getContrast(fontColor, bgColor) => contrast`

- `fontColor` &lt;string&gt; 前景色（文字颜色），支持 css 颜色格式，可带透明度。
- `bgColor` &lt;string&gt; 背景色，支持 css 颜色格式。
- return `contrast` &lt;number&gt; 颜色对比度，取值范围为`[1, 21]`。

获取前景色在背景色上的对比度。前景色带透明度时，会先按 `normal` 模式与背景色合成得到实际呈现色，再计算对比度；两个色值都不透明时等价于直接比较。

```javascript
Darkmode.getContrast('#fff', '#000'); // return 21
Darkmode.getContrast('rgba(255, 255, 255, 0)', 'rgb(128, 128, 128)'); // return 1
```

### `Darkmode.getDmBgColor(lmBgColor[, dmBgColorExist]) => dmBgColor`

- `lmBgColor` &lt;string&gt; 要转换的 Light Mode 背景色，支持 css 颜色格式。
- `dmBgColorExist` &lt;string&gt; 已有的 Dark Mode 背景底色，支持 css 颜色格式，默认为配置的 `defaultDarkBgColor`。
- return `dmBgColor` &lt;string | null&gt; 转换后的 Dark Mode 背景色；传入非法颜色时返回 `null`。

根据 Light Mode 背景色计算出 Dark Mode 背景色。**注意：需先调用 `Darkmode.init()` 或 `Darkmode.run()` 完成初始化，否则会打印警告并返回 `null`。**

```javascript
Darkmode.getDmBgColor('#fff'); // 由白色背景算出 Dark Mode 背景色
```

### `Darkmode.getDmFontColor(lmFontColor[, dmBgColor]) => dmFontColor`

- `lmFontColor` &lt;string&gt; 要转换的 Light Mode 字体色，支持 css 颜色格式。
- `dmBgColor` &lt;string&gt; 作为计算字体对比度的 Dark Mode 背景底色，支持 css 颜色格式，默认为配置的 `defaultDarkBgColor`。
- return `dmFontColor` &lt;string | null&gt; 转换后的 Dark Mode 字体色；传入非法颜色时返回 `null`。

根据 Light Mode 字体色和 Dark Mode 背景色计算出合适的 Dark Mode 字体色。**注意：需先调用 `Darkmode.init()` 或 `Darkmode.run()` 完成初始化，否则会打印警告并返回 `null`。**

```javascript
Darkmode.getDmFontColor('#191919'); // 由深色字体算出 Dark Mode 字体色
```

### `Darkmode.colorToCssString(color) => cssColor`

- `color` &lt;object&gt; 算法内部的颜色对象，如节点上 `data-darkmode-*` 属性里存的、或插件钩子回调中收到的 `fontColor` / `bgColor`。
- return `cssColor` &lt;string&gt; 转换后的 css 色值，统一为 `rgb()` / `rgba()` 形式。

把颜色对象转成 css 色值。这些对象直接 `toString()` 可能输出 `hsl()`、百分比等老 webview 不支持的写法，用这个方法可以统一成 `rgb()` / `rgba()`。

```javascript
// 调试时读取节点上算法存下的颜色
Object.keys(el).forEach((key) => {
  if (key.indexOf('data-darkmode-color-') === 0) {
    console.log(Darkmode.colorToCssString(el[key])); // 'rgb(128, 127, 127)'
  }
});
```

### `Darkmode.extend(pluginList)`

- `pluginList` &lt;Plugin Array&gt; 要挂载的插件列表。

挂载插件。

```javascript
Darkmode.extend([pluginA, pluginB, pluginC]);
```

### `Darkmode.clear()`

无入参，无返回值。

可以在算法跑完后调用，释放算法内部仍驻留的内存：三个颜色热路径缓存（色值解析 / 颜色名替换 / 异空间转换，上限各 256 项）、文字队列与背景堆栈（含 pending 区）、`domUtils` 持有的 DOM 节点列表、插件模块级 CSS 数组，以及 SDK 暂存的继承目标节点引用。

**会**取消系统深色模式的媒体查询监听（本次处理生命周期结束，算法不再响应系统深浅色切换），但**不会**重置配置、移除已注入的样式表、清理 DOM 节点上的私有属性，也不会改动 `html` 的暗黑 class 与已转换的页面表现。各单例的 className 序号会保留以避免冲突；算法内部临时注册的回调与尚未写入的 CSS 中间产物会一并清掉。调用后颜色 API / 后续 `run()` 会按需重新填充缓存。

**与 `reset()` 的区别**：`clear()` 仅仅释放内存（两者都会取消系统媒体查询监听），算法生成的 DM CSS（已注入的 `<style>`、`html` 暗黑 class）与页面表现原样保留；`reset()` 会连 DM CSS 一起清除，使页面回到未转换状态。

**注意：**调用后本次处理生命周期即结束，**不能再增量 `run()` 或补调 `convertBg()`**；如需重新处理，请先 `reset()` 再 `init()` / `run()`。

```javascript
Darkmode.clear();
```

### `Darkmode.reset(nodes)`

- `nodes` &lt;HTMLElement[]&gt; 已进行 Dark Mode 转换的 DOM 节点数组。

重置：除释放全部内存外，**额外清除算法生成的 DM CSS**（移除算法注入的 `<style>` 与 `html` 暗黑 class），并卸载已挂载的插件、取消媒体查询监听、清理节点私有属性，使页面回到未转换状态。

```javascript
Darkmode.reset(document.body.querySelectorAll('*'));
```

### `Darkmode.validate(container[, options, filter])`

- `container` &lt;HTMLElement&gt; 要校验的容器节点。
- `options` &lt;Object&gt; 校验配置。
  - `options.minContrast` &lt;number&gt; 文字与背景色的最小对比度。
  - `options.ignoreRules` &lt;string&gt; 全文生效的忽略规则，取值与节点的 `data-ignore-dm` 属性一致，多个用空格分隔：`low-contrast` 忽略低对比度校验、`text-bg-gradient` 忽略文字背景渐变校验。节点上的 `data-ignore-dm` 仍然生效，两者取并集。
- `filter` &lt;Function&gt; 过滤器，返回 `true` 则跳过该节点。
  - `node` &lt;HTMLElement&gt; 被校验的节点。
- return `result` &lt;Object Array&gt; 校验不通过的结果列表。
  - `result[].dom` &lt;HTMLElement&gt; 校验不通过的节点。
  - `result[].key` &lt;string&gt; 校验不通过的原因。
  - `result[].violateRules` &lt;string&gt; 校验不通过的描述。
  - `result[].dmContrast` &lt;number&gt; 仅 `darkmode-low-contrast` 结果有，转换后的 Dark Mode 对比度。
  - `result[].lmContrast` &lt;number&gt; 仅 `darkmode-low-contrast` 结果有，Light Mode 下的对比度。

校验 Dark Mode 算法转换后的效果。其中 `darkmode-low-contrast`（低对比度）只在**转换后的对比度低于 `options.minContrast`，且比 Light Mode 下更低**时才告警；原文自身对比度就低的内容属于内容问题，不算算法违规。结果里会带上实际算出的 `dmContrast` / `lmContrast`。

```javascript
const result = Darkmode.validate(document.body, {
  minContrast: 1.5,
  ignoreRules: 'text-bg-gradient' // 全文都不检查文字背景渐变
}, node => node.classList.contains('dm-ignore'));
```

### `Darkmode.htmlClass`

- &lt;string&gt; 强制 Dark Mode（`mode: 'dark'`）时给 `<html>` 节点添加的 class 名。

对外暴露该常量，供调用方在需要自行控制 Dark Mode 开关时机时使用（例如编辑器场景，配合 `setClass` 钩子由调用方决定何时给 `<html>` 加/删该 class）。

```javascript
document.getElementsByTagName('html')[0].classList.add(Darkmode.htmlClass);
```
