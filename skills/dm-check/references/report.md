# 报告结构与判读

## 1. 输出文件

| 文件 | 用途 |
| --- | --- |
| `report.json` | 结构化数据，归因时以此为准 |
| `report.html` | 体检原始数据可视化（量化表格 + 截图墙） |
| `deliverable.html` | 最终交付文档，由 `scripts/render-deliverable.js` 生成；含问题清单+截图、归因、已验证修复、验证对比、待确认项、PR 预案，见 `references/deliverable.md` |
| `L-00.png …` | Light Mode 基准分屏截图，每屏 780px 步长，最多 30 屏 |
| `D-00.png …` | Dark Mode 转换后的分屏截图，与 L 同编号、同滚动位置 |
| `perf.json` | 由 `scripts/perf-check.js` 生成：H5 run、秒开 run+convertBg、validate 耗时与 CDP 内存采样，见 `references/perf.md` |

## 2. report.json 字段

顶层：

| 字段 | 含义 |
| --- | --- |
| `url` / `selector` / `viewport` / `bundle` | 输入与视口（390×844、iPhone + 微信 UA） |
| `meta` | `tool` / `version` / `skillDir` / `repo` / `algorithmSource` / `bundle` / `darkCss` / `source`（页面来源）；`algorithmSource.srcAvailable: false` 表示无 `src/`、符号级归因受限 |
| `startedAt` / `finishedAt` | 时间戳 |
| `contentBox` | 正文容器在页面中的绝对纵向范围 `top / bottom / height`，用于判断哪些屏属于正文 |
| `shots[]` | 每张截图的索引：`file / prefix / index / scrollY / overlapsContent / contentRange`；`contentRange` 是该屏内正文的像素区间（相对截图顶部） |
| `light.shots` | Light 截图数量 |
| `dark.run` | `Darkmode.run()` 的 `{ok:true}` 或 `{error}`；有 error 时后续数值不可信 |
| `dark.shots` | Dark 截图数量 |

`dark` 下的量化字段：

| 字段 | 含义 |
| --- | --- |
| `nodeCount` | 遍历的正文节点数（root + 所有后代） |
| `rootColor` | 正文容器计算后的 `color` |
| `lightBlock[]` | 深色下有效底色亮度 `lum > 0.5` 的块（算法应转未转）；含 `bg / path / text / inline` |
| `lowContrast[]` | 有直接文本且 WCAG 对比度 `< 4.5` 的节点，按 ratio 升序；含 `color / bg / onImg / path / text / inline` |
| `ignoreDm[]` | 带 `data-ignore-dm` 的节点 |
| `images[]` | 所有 `img` 的 `data-src`（或 `currentSrc/src`）、`naturalWidth/Height` |
| `validate[]` | `Darkmode.validate(root)` 结果，含 `key / msg / text / path` |
| `issues[]` | 统一问题清单，按严重度排序后保留前 300 条 |
| `issuesTotal` / `issuesTruncated` | 问题原始总数 / 是否截断 |
| `summary` | `bySeverity`、`byType`、`lightBlock`、`lowContrast`、`lowContrastOnImage`、`images`、`validate` 计数 |

`issues[]` 每条：

```json
{
  "type": "low-contrast",
  "severity": "critical|high|medium|info",
  "tag": "span",
  "path": "span < section[xxx] < section",
  "text": "前 40 字文本",
  "inline": "节点内联 style 前 160 字",
  "evidence": { "ratio": 1.42, "color": "rgb(...)", "bg": "rgb(...)", "onImg": false, "reason": "..." }
}
```

`path` 是自该节点向上最多 4 层的标签链，带 `data-tools`（排版工具标识）与 `data-ignore-dm`；定位原文时优先用 `text` + `inline`。

`meta.algorithmSource` 记录算法来源：`kind`（`repo` / `npm` / `repo+npm`）、`repo` + `repoVersion`、`pkg`（`spec` / `version` / `dir` / `hasSrc` / `docDir` / `devBundle`）、`srcAvailable`、`attribution`。归因前先读它：`srcAvailable: false` 时不得引用 `src/` 行号，改用包内 `docs/`、类型声明与未压缩 `dist/darkmode.js` 的符号名。

## 3. 阈值与算法口径

> **量化数值不是正确性判据**。本节所有阈值只用于定位数值异常与解释成因；「转换后文字是否可读」以纯视觉判读为准，顺序与仲裁规则见 `references/visual-review.md`。

| 口径 | 值 | 出处 |
| --- | --- | --- |
| 体检对比度阈值 | 4.5:1（WCAG AA 正文） | 脚本 `ANALYZE` |
| 浅底块判定 | 相对亮度 `lum > 0.5` | 脚本 `ANALYZE` |
| 兜底页面底色 | `#191919`（`rgb(25,25,25)`） | `src/modules/constant.ts` `DEFAULT_DARK_BGCOLOR` |
| `validate()` 默认阈值 | `minContrast = 1.5`，且只在「转换后比 Light Mode 更差」时告警 | `src/modules/validator.ts` |
| 有效底色计算 | 沿祖先链按 alpha 混合 `background-color`；遇 `background-image` 立即标记 `onImg` 并退回 `#191919` | 脚本 `effBg()` |

**两套阈值不要混淆**：`lowContrast[]` 是绝对可读性（4.5），`validate[]` 的 `darkmode-low-contrast` 是「算法是否让情况变坏」（1.5 + 与 LM 比较）。`validate` 为空不代表文章没问题。

## 4. issue 类型

| type | 默认严重度 | 含义 |
| --- | --- | --- |
| `low-contrast` | ratio < 2 critical；< 3 high；其余 medium；`onImg:true` 时降一级 | 深色下文字对比度不足 |
| `light-block` | high | 残留浅色底块 |
| `validate:darkmode-low-contrast` | high | 算法转换后比原文更差 |
| `validate:darkmode-no-gradient` | medium | 文字背景用了渐变 |
| `validate:darkmode-whitelist` | medium | 命中白名单属性，跳过转换 |
| `text-on-gradient` | medium | 文字节点自身带渐变背景，装饰会被压成纯色 |
| `svg-skipped` | medium | SVG 不转换，可能黑笔画不可见 |
| `inline-important` | medium | 内联 `!important` 使公共样式失效 |
| `text-on-bgimage` / `text-under-bgimage` | info | 落在背景图区域，底色取决于图案 |
| `skip-whitelist` | info | `data-no-dark` / `MPCPS` / `IFRAME` 跳过转换 |
| `absolute-positioned` | info | 绝对定位可能破坏 DFS 视觉顺序 |
| `ignore-dm` | info | 节点声明忽略校验规则 |

`info` 是提示，不计入「必须修复」；`critical/high` 优先处理。

## 5. 误报边界

- `onImg: true` 的低对比度是**估算**：文字落在背景图 / 渐变上时，脚本用 `#191919` 兜底，实际底色由图案决定。脚本已将其 severity 降一级并在 `evidence.needsVisualCheck` 标记；最终以 `D-*.png` 的纯视觉判断定性：视觉可读则不列为缺陷，视觉不可读则即使数值达标也要列为问题。
- 图片内文字、透明底图里的黑色笔画、装饰性渐变格子：算法不做内容识别，报告只给 `images[]` 统计与 `info` 提示，结论必须人工确认。
- 隐藏节点（`display:none` / `visibility:hidden`）被跳过；`visibility: visible !important` 之类的排版写法仍在统计内。
- 颜色解析只匹配 `rgb()/rgba()`；`lch/oklch/lab/color()` 由算法支持，但体检脚本的 `parse()` 不解析，`lowContrast` 可能漏报这些色值。
- 半透明前景按普通 alpha 混合估算，未覆盖全部混合模式。
- 分屏截图以 780px 步长滚动，屏与屏交界处的元素可能被切分；长文最多 30 屏。
- 报告是 `mode:'dark'` 强制深色 + 注入客户端 `dark.css` 的模拟结果，与真机 webview 存在差异。

## 6. 判读与截图比对步骤

> 本节在步骤 4 完成独立视觉盲判之后才执行；不要先读量化结果再去看图。

1. 先看 `dark.run` 是否成功、`meta.repo` 是否定位到仓库、`meta.bundle` 是否是预期版本。
2. 用 `summary.bySeverity` 判断整体严重度；`issuesTruncated` 为 true 时说明只保留了最严重的 300 条。
3. 按 `issues[]` 顺序，把 `path / text / inline` 与 `report.html` 的问题表格对齐。
4. 用 `shots[]` 过滤出正文屏（`prefix === 'D' && overlapsContent === true`），`contentRange` 之外的区域不参与判断。
5. 打开同编号 `L-xx.png` 与 `D-xx.png` 对照：Light 有而 Dark 丢失的语义（装饰、图标、分隔线）、Dark 新增的亮块、Dark 下看不清的文字都要单独记录，这些往往不在量化字段里。按 `references/visual-review.md` 用多模态能力做可读性复核。
6. 需要复核时加 `--no-dark-css` 跑对照组：若问题只在注入 `dark.css` 时出现，成因在客户端样式而非转换算法。

提取示例：

```bash
jq '.dark.summary' dm-check-output/report.json
jq '.dark.issues[] | select(.severity=="critical" or .severity=="high")' dm-check-output/report.json
jq '.dark.lightBlock[:10], .dark.validate[:10]' dm-check-output/report.json
jq '.shots[] | select(.prefix == "D" and .overlapsContent)' dm-check-output/report.json
```
