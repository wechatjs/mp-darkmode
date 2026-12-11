# 症状 → 原因 → 修复

## 0. 先定性：三类问题

| 类别 | 判定依据 | 修复归属 |
| --- | --- | --- |
| **内容侧** | 文章排版写法触发算法已知限制：渐变、背景图、`!important`、SVG、绝对定位、白底图片承载文字、白名单 | 作者/编辑改 HTML 内联样式，参照 `docs/cn/bestPractices.md` |
| **算法侧** | 阈值/分支在合理排版下仍给出错误颜色；或命中 `TODO.md` 的已知未修 bug | 改 `src/`，重构建 + 真实文章回归 |
| **环境侧** | 只在注入 `dark.css`、旧版产物、图片未加载、本地 HTML 下出现 | 修正体检条件，不算文章或算法问题 |

判定顺序：先看 `dark.run` / `meta.bundle` / 截图是否加载完整 → 排除环境侧 → 再看是否命中内容侧写法 → 最后才判算法侧。`validate()` 为空不能作为「算法没问题」的证据；`darkmode-low-contrast` 告警也不能单独证明算法有 bug（它只说明转换后比原文更差）。

**最终可读性判定以纯视觉为准**：本节讨论的是「问题归属与修复」，不是「是否正确」。视觉不可读但量化无异常时，仍按 §1.1 归因并给修复；量化异常但视觉可读时，只记观察项。

## 1. 问题对照表

| 症状（报告证据） | 机制原因（源码符号） | 文章侧修复 | 算法侧修复 |
| --- | --- | --- | --- |
| `light-block`：深色下残留浅底块 | 节点被 `whitelist` / `data-no-dark` 跳过（`sdk.convert`）；颜色属性不在 `CSS_PROP_LIST`；色值不被 `COLOR_REGEXP` 匹配（正则只含 `rgb/rgba/lch/oklch/lab/color()`）；背景写在 `background` 简写且含 `url()` 走背景图分支；创作者 `!important` 压制公共样式；`<img>` 自带白底 | 用 `background-color: rgb(...)` 明确写底色；去掉 `!important` 与 `data-no-dark`；给图片换透明底或加深色底；避免用图片/背景图画整块浅底 | 扩展 `CSS_PROP_LIST` / `COLOR_REGEXP`；调整 `whitelist`；检查 `cssUtils.genCss` 生成的选择器前缀是否生效 |
| `low-contrast`（`onImg:false`）：黑底黑字 / 灰底灰字 | `adjustTextBrightness()` 按与背景的感知亮度差决定是否调字色，`MIN_LIMIT_OFFSET_BRIGHTNESS=65`；中间灰底色被 `HIGH_BGCOLOR_BRIGHTNESS=100` 判成「暗背景」而调亮字体，实测对比度可低至 2.1（`TODO.md`）；半透明前景经 `getFrontColor()` 反推溢出被实色化 | 提高文字与底色的明暗差；避免中灰底配中灰字；背景样式写到同一个容器上（避免每个文本节点各写一份背景） | 校准 `adjustTextBrightness` / `adjustBackgroundBrightness` 阈值；修 `getFrontColor()` 的 alpha 可达区间（把目标色夹到 `[bg*(1-a), bg*(1-a)+255*a]` 再反推） |
| `low-contrast`（`onImg:true` 或 `text-on-bgimage`） | 文字落在 `background-image` 区域，`effBg()` 用 `#191919` 兜底估算；实际底色由补色 `COMPLEMENTARY_BGIMAGECOLORATTR` 与图案决定；`_isInvertGrayColor()` 的 LM/DM 取色时序不一致会让补色回退 LM（`TODO.md` 14–17） | 给背景图容器写明确 `background-color`，避免透明底图 + 黑色笔画；文字区域不用背景图承载 | 统一 `keepLmForBgImage` 与补色取色所用的色值（预先 `mixColors` 或提前写 `ORIGINAL_BGCOLORATTR`） |
| `text-on-gradient` / `validate:darkmode-no-gradient`：渐变装饰丢失、格子背景消失 | `_updateBgWithGradient()` 先 `mixColors` 出代表色，深色下把渐变压成纯色；底色用单一标量 `BGCOLORATTR` 表达不了渐变几何分布 | 渐变只用于无文字的纯装饰区域；文字底改纯色或背景图；格子/条纹改用图片并处理好透明度 | 需支持渐变几何分布，改动面大；已知各 color stop 换算漂移（`TODO.md` 12–13），短期按内容侧规避 |
| `svg-skipped`：SVG 图标在深色下看不见/白块 | `sdk.ts` 明确跳过 `SVGElement`；`CSS_PROP_SERIES` 里 `SVG_COLOR` 整段被注释 | `stroke="currentColor" fill="currentColor"`，或给 SVG 容器加底色 | 启用 SVG 颜色处理分支（需评估动画状态风险） |
| `inline-important`：局部样式不跟随深色 | 算法靠 `!important` 覆盖内联样式；创作者自带的 `!important` 会让平台公共样式失效（`bestPractices.md` §5.2） | 去掉 `!important`，用普通内联样式表达 | 无（约定层面） |
| `skip-whitelist` / `validate:darkmode-whitelist`：整块内容保持浅色 | `config.whitelist` 默认 `MPCPS` / `IFRAME`；`data-no-dark` 通过 `whitelist.attribute` 生效，只跳过当前节点 | 去掉跳过属性；把需要深色的结构调整到非白名单标签 | 调整 `whitelist`；注意 `config.getDefaultConfig()` 已是工厂函数，不要再引入引用类型污染 |
| `absolute-positioned`：文字底色算错 | 算法按 DOM 深度优先顺序透传颜色，背景图区域靠 `bgNodeStack` 的 `getBoundingClientRect()` 相交判断；绝对定位破坏视觉与结构顺序一致性 | 保持正确的嵌套关系，不用绝对定位把文字挪到无所属关系的背景上 | 增强视觉区域判定（`delayBgJudge` / `convertBg`） |
| `images[]` 里有大量白底长图，Dark 下刺眼 / 图内文字看不清 | 算法不做图片内容识别（`bestPractices.md` §3.1）；透明底图里的黑色笔画与 `#191919` 对比不足（§3.2） | 图内文字改为真文本；换透明底 / 深色笔画；给图片容器加深色底 | 无（不做内容识别是性能取舍） |
| `validate:darkmode-low-contrast` 但 `lowContrast[]` 没对应项 | `validate()` 默认 `minContrast=1.5`，且只在「转换后比 LM 更差」时告警；体检脚本用 4.5 绝对值；两者口径不同 | 优先按 4.5 的绝对可读性改配色 | 若合理排版下转换后反而更差，检查 `adjustTextBrightness` 分支 |
| 全篇大量 `light-block` 且颜色一致 | 环境侧：`dark.css` 未注入 / 正文容器选错 / 产物版本过旧 | 用 `--no-dark-css` 对照，检查 `-s` 与 `meta.bundle` | 无 |

## 1.1 视觉独有症状（量化覆盖不到，只能靠看截图）

| 截图观感 | 成因（源码 / 文档） | 修复 |
| --- | --- | --- |
| 图片里的小字看不清 | 算法不做图片内容识别（`docs/cn/bestPractices.md` §3.1） | 图内文字改成真文本，或换成深色笔画 / 加深色底 |
| 透明底图里的黑色笔画、图标消失 | 与深色底 `#191919` 对比不足（§3.2） | 换浅色笔画、给图片容器加底色 |
| SVG 图标或白名单卡片内文字看不见 | SVG 整体跳过（`sdk.ts`）；`MPCPS` / `IFRAME` 命中 `config.whitelist` | `currentColor` + 加底色；去掉跳过属性 |
| 文字压在背景图/渐变上，量化没报却读不清 | `effBg()` 用 `#191919` 兜底估算，真实底色由图案与补色决定 | 给容器写明确 `background-color`，或把文字移出背景图区域 |
| 渐变、条纹、分隔线消失但文字仍可读 | `_updateBgWithGradient()` 把渐变 mix 成纯色 | 记为「装饰丢失」，不要算作可读性缺陷 |
| 细字、半透明字、描边/阴影丢失后发糊 | `getFrontColor()` 实色化、`text-shadow` 时序问题（`TODO.md`） | 提高字号与不透明度；算法侧按 `TODO.md` 条目修 |

视觉发现必须先与同编号 `L-xx.png` 对照：Light 里同样看不清的属于内容原有问题，不算 Dark Mode 引入。

视觉独有问题同样要给出源码归因与文章侧/算法侧修复，不得因量化没报警就只写「待人工确认」。

## 2. 已知未修 bug（`TODO.md`，可直接判为算法侧）

归因时若症状吻合，直接引用 `TODO.md` 对应条目，不要当成文章排版问题：

1. 渐变各 color stop 换算漂移：`replace` 回调第一次替换就把混合色写回 `BGCOLORATTR`，后续 stop 基准已变；带 alpha 的 stop 会漂移。
2. 渐变底色用平均色近似；落在背景图上的渐变会被 JND(`contrast < 1.1`) 短路而完全不转换；中间灰底色被文字色阈值误判，对比度只有 2.1。
3. 背景图区域「是否保持 LM 观感」判据时序不一致：`keepLmForBgImage` 与补色 `imgBgColor` 取到不同色值；同节点 `text-shadow` 分支因此空操作。
4. 半透明前景色反推溢出被实色化（`alpha < 0.5` 常见），丢失透明度。
5. `COLOR_REGEXP_GLOBAL` 带 `g` 标志且模块级复用，`lastIndex` 在异常/重入时会污染后续节点。
6. `covert()` 的 `cssKVList` 只支持 `rgb()/rgba()` 色值，不支持 hex/hsl 等；`-webkit-text-fill-color` 时应忽略子元素 `color` 尚未实现。
7. `updateStyle()` 修改背景色相关属性时未递归更新后续节点色值。
8. `adjustBrightnessTo()` 调参实测：等比缩放、补单通道、保色相、混白、HSL 解 L 四版对比，建议从「混白」入手；`TODO.md` 有完整结论。

## 3. 修复落地流程

### 文章侧（作者/编辑）

1. 用 `issues[].path` + `text` + `inline` 定位原文节点，对照 `L-xx.png` / `D-xx.png` 确认视觉影响。
2. 按第 1 节表格改内联样式或结构；一次只改一类问题，避免混淆归因。
3. 重新抓落地页（`--file` 或 URL）跑体检，**按 `references/visual-review.md` 重做独立视觉盲判**，确认对应位置的「不可读 / 勉强」已消失；`dark.summary.bySeverity` 与 `byType` 只作辅助对比，不能单独证明修复生效。
4. 图片内文字、装饰语义、真机差异仍列「待人工确认」。

### 算法侧（需改 mp-darkmode 源码）

1. 在仓库里用符号名定位（见 `references/source-map.md`），确认是阈值问题、分支问题还是数据结构问题；先查 `TODO.md` 是否已有实测结论，避免重复试错。
2. 改动后用同一篇文章做前后对比基线：

   ```bash
   cd <repo>
   npm run pub
   node {SKILL_DIR}/scripts/dm-check.js "<url>" --repo <repo> -o /tmp/dm-after
   # 先按 visual-review.md 重做视觉盲判并对比视觉判读表；再对比 dark.summary / dark.lightBlock / dark.lowContrast 作辅助
   npm run demo      # 生成页面；配合 npm run server 在 http://localhost:9527/test/dist/demo.html 看三列对比
   ```

3. 把该文章里的最小结构补进 `test/tpl/cases.tpl`，重新 `npm run demo`，作为后续回归基准（`TODO.md` 里的「优化转换规则」case 就是这么来的）。
4. 改颜色阈值时必须全量回归：`TODO.md` 记录了多次「局部改好但 demo 22 处变暗 / 351 处变鲜艳」的失败尝试。
5. 改算法后还要对比 `perf.json` 基线：H5 run、秒开 `totalMs`、validate、堆增量与 DM CSS 规则数，避免只优化可读性却让耗时或内存劣化（见 `references/perf.md`）。

## 4. 输出归因时的措辞模板

```text
#<n> <type>：<机制名>（<文件>:<行> / <符号名>）→ <触发条件>。
判定：<内容侧 | 算法侧 | 待确认>。
证据：纯视觉 <可读/勉强/不可读> @ D-xx.png <位置>；L-xx.png 对照 <现象>；report.json dark.<字段>=<数值>（仅用于定位）。
修复：文章侧 <具体改法>；算法侧 <模块/分支 + 回归命令>。
```
