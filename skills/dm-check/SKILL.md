---
name: dm-check
description: 以纯视觉可读性为最终判据，检查公众号文章落地页正文在 Dark Mode 下的文字是否看得清，并结合量化数据与 mp-darkmode 源码做多角度归因与修复。当用户给出文章 URL（或落地页 HTML）并要求检查正文深色模式异常、看不清、黑底黑字、残留浅色底块、低对比度、渐变丢失，或要求做 dm-check 体检、分析某篇文章深色适配失败原因、给出改法时使用。触发词：dm-check、深色模式体检、文章正文检查、文字是否可读、Dark Mode 问题、mp-darkmode 归因。
version: 1.0.0
---

# dm-check：文章 Dark Mode 正文体检与源码归因

## 目标

给定一个公众号文章落地页 URL，产出一份 `deliverable.html` 交付文档：① 问题清单（内嵌 L/D 截图，以纯视觉可读性为最终判据，量化与源码机制作为独立视角参与对照）；② 归因结论；③ 通过验证闭环的修复手段；④ 验证前后对比与待确认项。当前阶段只输出文档，不创建 PR。

## 严格约束

- 每条结论必须能追溯到 L/D 截图、`report.json` 字段或源码中的具体证据。证据不足时标注「需人工确认」，禁止凭印象下结论。
- **最终判据是纯视觉**：文字能否读清以人眼看 `D-*.png` 为准。量化数值与 `Darkmode.validate()` 只用于定位和解释，不得用来推翻视觉结论，也不得单独证明「没问题」。视觉判读必须先独立形成（盲判），再看量化结果；规则见 `references/visual-review.md`。
- 区分「内容侧问题（创作者排版写法）」与「算法侧缺陷（转换规则）」。`Darkmode.validate()` 的 `darkmode-low-contrast` 只在「转换后对比度不达标且比 Light Mode 更差」时告警，不能据此直接断言算法有 bug。
- 不修改线上文章；未经用户明确要求，不修改 mp-darkmode 源码，只给可执行的修复建议与验证命令。
- **修复手段必须通过验证闭环**：在本地副本应用候选修复、重跑体检、重做独立视觉盲判，只有视觉改善的才写入「修复手段」；未验证的进入「待确认项」。
- 不能确定的判断一律列入 `pending` 并在回复里逐条向用户确认，不得自行假定或补空。
- 当前阶段只产出 HTML 文档：不创建 PR、不推送、不修改主仓库工作树；PR 预案仅记录改动点与验证证据。
- 不写死仓库路径和 skill 路径；用 `{SKILL_DIR}`、`--repo` 和环境变量探测，规则见 `references/setup.md`。
- 前置条件缺失时按 `references/setup.md` 降级并如实说明置信度，禁止伪造报告数据。
- 视觉结论必须写明截图编号、屏内位置与可辨认文本；无图像查看能力时按 `references/visual-review.md` 降级，禁止编造所见。

## 输入

| 输入 | 说明 |
| --- | --- |
| 文章落地页 URL | 必填，通常 `https://mp.weixin.qq.com/s/...` |
| 本地落地页 HTML | 可选，URL 打不开时用 `--file <path>` |
| 用户补充描述 | 可选，「哪里不对」用于对照截图定位 |
| 算法源码来源 | `--repo <path>` / `MP_DARKMODE_REPO` 指定本地仓库；`--pkg mp-darkmode@<version>` / `MP_DARKMODE_PKG` 指定 npm 包版本；都不指定则在目标环境自动探测仓库（可用 `MP_DARKMODE_SEARCH_DIRS` 扩展搜索目录） |
| 常用选项 | `-o` 输出目录、`-s` 正文选择器（默认 `#js_content`）、`-w` 视口宽（默认 390）、`-b` 算法产物、`--no-dark-css`、`--keep-open` |
| 性能测量 | `scripts/perf-check.js <out> --repeat 3 --batch 1`；`--no-second-fast` 跳过秒开 |

## 工作流

### 步骤 1：定位资源

1. 确定 `{SKILL_DIR}`：它是本 `SKILL.md` 所在目录的占位符，**不是任何产品的变量**。按任一方式取得即可：宿主加载 skill 时注入的目录路径；或在项目根目录、用户 home、常见配置目录下查找 `dm-check/SKILL.md`，其父目录即 `{SKILL_DIR}`（候选如 `<project>/skills/`、`<project>/.claude/skills/`、`~/.cursor/skills/`、`~/.codex/skills/`、`~/.agents/skills/`，以目标 agent 的实际约定为准）；或直接执行脚本——`scripts/dm-check.js` 用 `__dirname/..` 自解析自身目录，无需事先知道路径。完整列表见 `references/setup.md`。
2. 确定**用于分析的算法源码来源**（三级，详见 `references/setup.md` 第 2 节）：① 外部指定项目路径 `--repo <path>` 或 `MP_DARKMODE_REPO`；② 外部指定 npm 包版本 `--pkg mp-darkmode@<version>` 或 `MP_DARKMODE_PKG`；③ 都未指定时在目标环境自动探测算法仓库（当前目录向上、HOME 常见位置、`MP_DARKMODE_SEARCH_DIRS`）。产物优先级为 `-b` > 指定包 > 本地仓库。读取 `report.json` 的 `meta.algorithmSource` 确认实际来源与版本；若来源为 npm 包，`src/` 不可用，归因只能用包内 `docs/`、类型声明与未压缩 `dist/darkmode.js` 的符号名，不引用 `src/` 行号，并在结论标注「源码归因受限」。

### 步骤 2：前置检查

按 `references/setup.md` 检查 Node、Playwright/chromium、`dist/darkmode.min.js`、深色模拟 CSS。缺 `dist` 时在仓库执行 `npm run pub`；缺 Playwright 时安装，或改走浏览器工具降级路径。指定 `--pkg` 时脚本自动 `npm pack` 解包并缓存，需要 npm ≥ 7、系统 `tar` 与 registry 访问；离线环境用 `DM_CHECK_PKG_CACHE` 预置包目录或改用 `--repo` / `-b`。

### 步骤 3：执行体检

```bash
node {SKILL_DIR}/scripts/dm-check.js "<url>" --repo "<repo>" -o "<out>"
```

脚本会强制 `data-src` 懒加载、模拟 iPhone 390×844 + 微信 UA、在注入算法前采集原文内联写法、注入客户端深色样式、运行 `Darkmode.run([...], { mode: 'dark' })`、逐节点算对比度并调用 `Darkmode.validate()`，输出 `report.json`、`report.html`、`visual-shots.json`（纯视觉判读清单，刻意不含量化结果）、`L-*.png`（Light 基准）、`D-*.png`（Dark）。

### 步骤 3.5：测量运行时开销

在体检产物目录运行 `node {SKILL_DIR}/scripts/perf-check.js <out> --repeat 3 --batch 1`，测 H5 `run` 耗时、秒开 `run + convertBg` 耗时、`validate` 耗时与 CDP 内存采样（基线 / 转换后 / 结束后 / 分批峰值），产出 `<out>/perf.json`，交付文档会自动读取渲染。口径与对比注意见 `references/perf.md`。长文很慢时可加 `--no-second-fast` 跳过秒开，并在结论里标注。

### 步骤 4：独立视觉判读（盲判，最终判据）

读 `references/visual-review.md`。**此阶段只读 `visual-shots.json` 与 L/D 截图，禁止读 `report.json` 的 `dark.issues` / `dark.summary` / `dark.lowContrast` / `dark.validate`**，避免被数值锚定。按 `pairs` 分批读图（先 L 后 D），只看 `contentRange` 内的正文区，独立判断每处文字「不可读 / 勉强 / 可读」，记录屏号、位置、可辨认文本、装饰变化和置信度，形成视觉判读表。图多时每批 2–3 对，先记录结论再继续；无图像能力时按该文档降级，不伪造视觉结论。

### 步骤 5：量化报告与多角度仲裁

读 `references/report.md`，此时才读 `report.json`。按 `path / text / inline` 把视觉判读表与 `dark.issues` / `dark.lowContrast` / `dark.lightBlock` / `dark.validate` 对齐，逐条给出四个视角（纯视觉、L→D 基准、量化数据、源码机制）的结论，并按 `references/visual-review.md` 的仲裁规则定最终判定：视觉不可读即列为问题，量化异常但视觉可读只记为观察项，视觉独有的问题不得漏掉。分歧必须写出取舍理由。

### 步骤 6：按源码归因

读 `references/source-map.md` 定位机制，再到仓库里 grep 符号、读对应源码，为每个问题写清：机制名 + `文件:行` 或符号名 + 触发条件。随后读 `references/diagnosis.md` 匹配问题类型，其中列出的「已知未修 bug」可直接判定为算法侧。行号会随版本漂移，优先以符号名为准。

### 步骤 7：给修复手段

两类分开写，不要混在一起：

- **文章侧**（作者/编辑可改）：具体 CSS/HTML 改法，依据仓库 `docs/cn/bestPractices.md`，例如去掉 `!important`、避免文字底渐变、背景样式写到容器、SVG 用 `currentColor`、给图片加底色。
- **算法侧**（需改源码）：指明模块 / 常量 / 分支、影响面、回归命令（`npm run pub` → 用同一 URL 重跑体检对比 `dark.summary` → `npm run demo` 看 demo → 把结构补进 `test/tpl/cases.tpl`）。

**修复验证（文章侧与算法侧通用）**：用同一 URL 与同一算法来源版本重跑体检，按步骤 4 重做独立视觉盲判，对比「不可读 / 勉强」的位置与数量是否消失；只有视觉改善才算修复生效，`dark.summary` 数值下降只作辅助证据。若问题只在注入 `dark.css` 时出现，用 `--no-dark-css` 跑对照组排除客户端样式因素。验证产物保留为两个同结构目录：基线 `<baseline-out>` 与修复后 `<out>`，供步骤 8 用 `--before` 并排展示；候选修复只在本地副本应用（文章侧改落地页 HTML 后用 `--file` 打开，算法侧在隔离副本改源码并 `npm run pub` 重建）。

### 步骤 8：生成交付文档并确认待定项

读 `references/deliverable.md`。

1. 把判断结果写成 `<out>/analysis.json`（`conclusion` / `issues` / `attributions` / `fixes` / `pending` / `pr`），每条修复带 `verification.status`；只有 `verified` 的会进入「修复手段」，未验证的自动落到「待确认项」。
2. 生成交付文档：

```bash
node {SKILL_DIR}/scripts/render-deliverable.js <out> --analysis <out>/analysis.json --before <baseline-out>
```

   产出 `<out>/deliverable.html`：问题清单（每条内嵌同编号 L/D 截图）、归因结论、修复手段、验证前后对比、待确认项、PR 预案。
3. 在回复里给出文档路径与简短摘要，并把 `pending` 项**逐条向用户提出确认**（宿主有提问能力就用，没有就编号列出问题、原因与选项）；得到答复后更新 `analysis.json` 重新生成 HTML。
4. 当前阶段不创建 PR、不推送、不修改主仓库工作树；`pr` 字段为后续创建 PR 备好目标文件、改动点与验证证据。

## 输出格式

最终产出是 `deliverable.html`，六节固定：一、问题清单（含截图）；二、归因结论；三、修复手段（已通过验证闭环）；四、验证闭环（含运行时开销表）；五、待确认项；六、PR 预案（暂不执行）。回复里只给：文档路径、问题数与最严重 3 条、已验证修复数、H5 run / 秒开 totalMs / validate / 堆增量的简短数值、以及需要用户确认的编号清单。

## 资源

| 文件 | 何时读 |
| --- | --- |
| `scripts/dm-check.js` | 执行体检；`--help` 查看全部选项 |
| `scripts/render-deliverable.js` | 步骤 8 生成 deliverable.html（内嵌截图、验证对比、性能表、PR 预案） |
| `scripts/perf-check.js` | 步骤 3.5 测量 H5 / 秒开 / validate 耗时与内存 |
| `references/perf.md` | 步骤 3.5 必读：测量口径、内存采样与版本对比注意事项 |
| `references/deliverable.md` | 步骤 8 必读：analysis.json schema、验证闭环门槛、待确认项与 PR 预案 |
| `references/setup.md` | 算法源码来源三级策略、环境、跨智能体安装、降级与故障排查 |
| `references/report.md` | 步骤 5 必读：量化字段、阈值与误报边界、截图索引 |
| `references/visual-review.md` | 步骤 4 必读：纯视觉盲判、四视角仲裁规则与降级 |
| `references/source-map.md` | 归因时的源码地图与关键符号 |
| `references/diagnosis.md` | 症状 → 原因 → 修复知识库（步骤 6/7 必读） |
| `assets/dark.css` | 客户端深色模拟样式的兜底副本 |

## 在其它智能体与环境使用

本 skill 不绑定任何 IDE / agent：`SKILL.md` + YAML frontmatter 是通用的 Agent Skills 约定，只用了 `name` / `description`（`version` 可选，目标环境若严格校验 frontmatter 可删除）；没有宿主专有字段、MCP、hook 或命令依赖。脚本是纯 Node CommonJS，参考资料是纯 Markdown，`assets/dark.css` 只是兜底副本。

- **有 skills 机制的 agent**：把整个 `dm-check/` 目录（或解压 `dm-check.zip`）放到该 agent 的 skills 目录，位置按目标工具约定，例如 `<project>/.codebuddy/skills/`、`<project>/.claude/skills/`、`~/.cursor/skills/`、`~/.codex/skills/`、`<project>/skills/` 等，不局限于某一产品。
- **没有 skills 机制的 agent / CI / 纯脚本环境**：把 `SKILL.md` 当作 prompt、规则或 README 注入，工作流与 `references/*.md` 照常可读，命令用脚本绝对路径执行即可（见 `references/setup.md` 方式 C）。
- 运行只需 Node + Playwright（或等价浏览器工具）；视觉判读还需要图像查看 / 多模态能力，不具备时按 `references/visual-review.md` 降级，此时只能给量化线索，不能给出最终正确性结论。
- 跨环境时仓库一般不在 skill 目录附近：用 `--repo <path>` / `MP_DARKMODE_REPO` 指定项目路径，或 `--pkg mp-darkmode@<version>` 指定版本（包内不含 `src/`，归因能力受限）；都不指定则自动探测。

详见 `references/setup.md`。
