# mp-darkmode 源码地图（归因用）

> 归因前先看 `report.json` 的 `meta.algorithmSource`。`srcAvailable: false`（来源为 npm 包）时包内没有 `src/`：用包内 `docs/cn/*`、`dist/darkmode.d.ts` 与未压缩 `dist/darkmode.js` 的符号名定位机制，不引用本文件的 `src/` 行号，并在结论标注「源码归因受限」。
>
> 行号随版本漂移。定位时优先用**符号名**搜索（例如 `rg "adjustTextBrightness" src/`），再用读到的行号引用；不要照搬本文件的行号当结论。

## 1. 项目定位

不改原始 HTML / 内联样式；JS 遍历 DOM → 动态生成 `<style>` 注入 `<head>` → 用 `!important` 规则把浅色文章「翻译」成深色。产物是 UMD `dist/darkmode.min.js`，全局 `Darkmode`。核心转换只处理 4 类颜色：背景色、字体色、边框色、文字阴影色。

入口与调度：`src/darkmode.ts`（`run / init / convertBg / updateStyle / getContrast / getDmBgColor / getDmFontColor / colorToCssString / extend / reset / validate / htmlClass`）。`switchToDarkmode` 是中枢：`type:'dom'` 遍历节点调用 `sdk.convert()`，`type:'bg'` 二次处理背景图/渐变下的文字。

模块依赖（来自 `docs/ai/architecture.html` §八）：

```text
darkmode.ts        入口/调度
  └─ global.ts     单例容器（sdk / config / cssUtils / domUtils / plugins / bgStack / tnQueue / validator）
       ├─ sdk.ts           核心转换算法
       ├─ color.ts         颜色解析/混合/感知亮度/反推前景色
       ├─ config.ts        配置与默认颜色
       ├─ constant.ts      常量、阈值、正则、私有属性名
       ├─ cssUtils.ts      CSS 生成与 <style> 注入、首屏/非首屏样式表
       ├─ domUtils.ts      节点集合、首屏判断、延迟队列
       ├─ bgNodeStack.ts / textNodeQueue.ts   背景图区域与文字的视觉位置判断
       ├─ plugins.ts       插件钩子
       └─ validator.ts     效果校验
```

## 2. 关键符号 → 归因入口

| 现象 | 先看符号 | 文件 |
| --- | --- | --- |
| 颜色没被转换 / 属性不支持 | `CSS_PROP_SERIES` / `CSS_PROP_LIST` / `COLOR_REGEXP` / `URL_REGEXP` | `src/modules/constant.ts` |
| 节点整个被跳过 | `whitelist`、`sdk.convert()` 开头的白名单判断、`init()` 里 whitelist 合并 | `src/modules/config.ts`、`src/modules/sdk.ts`、`src/darkmode.ts` |
| 背景色转得不对 | `adjustBackgroundBrightness()`、`_isInvertGrayColor()`、`_adjustBrightness()` 的 `isBgColor` 分支 | `src/modules/sdk.ts` |
| 文字色转得不对 / 黑底黑字 | `adjustTextBrightness()`、`_adjustBrightness()` 的 `isTextColor/isBorderColor` 分支 | `src/modules/sdk.ts` |
| 文字阴影不对 | `_adjustBrightness()` 的 `isTextShadow` 分支、`keepLmForBgImage` | `src/modules/sdk.ts` |
| 半透明色变实色 / 颜色漂移 | `getFrontColor()`、`adjustBrightnessTo()`、`mixColors()`、`getColorPerceivedBrightness()` | `src/modules/color.ts` |
| 渐变被压成纯色 / 装饰丢失 | `_updateBgWithGradient()`、`mixColors(colors,'mix')`、渐变色值 replace 回调 | `src/modules/sdk.ts` |
| 背景图区域亮块 / 补色 | `linear-gradient(imgBgColor, imgBgColor)` 补色分支、`COMPLEMENTARY_BGIMAGECOLORATTR` | `src/modules/sdk.ts` |
| 绝对定位导致底色继承错 | `bgStack.contains()`、首屏 `getBoundingClientRect()` | `src/modules/bgNodeStack.ts`、`src/modules/domUtils.ts` |
| 生成样式没生效 | `cssUtils.genCss()` / `genCssKV()` / `insertAdjacentHTML`、选择器前缀 `html.data_color_scheme_dark` | `src/modules/cssUtils.ts`、`src/modules/constant.ts` |
| `!important` 相关 | `IMPORTANT_REGEXP`、convert 里清除 `!important` 的逻辑 | `src/modules/constant.ts`、`src/modules/sdk.ts` |
| validate 告警口径 | `validate()`、三类 `key`、`data-ignore-dm` 与 `opt.ignoreRules` | `src/modules/validator.ts` |
| 阈值含义 | `WHITE_LIKE_COLOR_BRIGHTNESS=250`、`MAX_LIMIT_BGCOLOR_BRIGHTNESS=190`、`MIN_LIMIT_OFFSET_BRIGHTNESS=65`、`HIGH_BGCOLOR_BRIGHTNESS=100`、`HIGH_BLACKWHITE_HSL_BRIGHTNESS=40`、`LOW_BLACKWHITE_HSL_BRIGHTNESS=22`、`IGNORE_ALPHA=0.05` | `src/modules/constant.ts` |
| 默认色 | LM 底 `#fff` / LM 字 `#191919`；DM 底 `#191919` / DM 字 `rgba(255,255,255,0.6)` | `src/modules/constant.ts`、`src/modules/config.ts` |

私有 expando 属性（`constant.ts`，名字带随机数后缀，不是 CSS 变量）：`COLORATTR` / `BGCOLORATTR`（转换后已 mix 色）、`ORIGINAL_COLORATTR` / `ORIGINAL_BGCOLORATTR`（原 LM 色）、`BGIMAGEATTR`、`BGGRADIENT_MIXCOLORATTR`、`COMPLEMENTARY_BGIMAGECOLORATTR`。父节点处理完背景后会把颜色写到自身与所有子节点，子节点据此算对比度。

调试时可在页面里读：

```js
Darkmode.colorToCssString(el['data-darkmode-bgcolor-...'])  // 键名带随机后缀，用 Object.keys 前缀匹配
```

## 3. 机制速览

- **样式落地**：不改内联样式，给节点加 `js_darkmode__N` class，生成 `.js_darkmode__N{ prop: value !important; }`；强制 `mode:'dark'` 时选择器加 `html.data_color_scheme_dark` 前缀，跟随系统时包在 `@media (prefers-color-scheme: dark)` 里。
- **颜色反色**：不是 RGB 取反。基于感知亮度 `(R*299+G*587+B*114)/1000`；黑白灰且亮度 > 40 / 感知亮度 > 250 做亮度取反，> 190 压到 190，< 22 抬到 22；文字色按与背景的亮度差（阈值 65）决定是否调亮/调暗，接近白色保持高亮。
- **渐变**：先 mix 出代表色，深色下统一转成纯色，几何分布丢失。
- **背景图**：不做内容识别。在图下方垫一层 `linear-gradient(imgBgColor, imgBgColor)` 补色；LM 原底色是黑白灰时补 LM 原色，否则补 DM 新色。SVG 跳过。
- **白名单**：默认 `tagName: ['MPCPS','IFRAME']`、`attribute: []`；`data-no-dark` 是调用方传入 `whitelist.attribute` 的约定，不是内置默认。仅作用于当前节点（后代有内联样式仍会转换）。
- **validate**：TreeWalker 遍历，跳过隐藏 / 背景图 / SVG 节点；三类告警 `darkmode-low-contrast`（默认 1.5，且比 LM 更差才报）、`darkmode-no-gradient`、`darkmode-whitelist`；`data-ignore-dm` 或 `opt.ignoreRules` 可豁免。

## 4. 文档与回归资产

| 路径 | 用途 |
| --- | --- |
| `docs/cn/principle.md` | 处理原则与阈值口径 |
| `docs/cn/bestPractices.md` | 给创作者的 bad case 与规避写法（文章侧修复依据） |
| `docs/cn/API.md` | `validate / reset / run / extend` 等 API |
| `docs/ai/architecture.html` | 模块架构、近期变更记录 |
| `TODO.md` | 已知未修 bug 与算法调参实测记录（判定算法侧问题的权威清单） |
| `test/tpl/cases.tpl` | 69+ 真实文章摘出的 case；修复算法后在此补 case |
| `test/tpl/layout.tpl`、`npm run demo` | 三列对比 demo（Light / 线上 Dark / 本地 Dark） |
| `docs/cn/upgrade-to-v2.md`、`docs/cn/develop.md` | 改算法后用真实文章回归的流程 |
