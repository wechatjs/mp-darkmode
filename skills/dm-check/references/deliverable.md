# 交付文档与结构化结论

## 目的

最终产出是一份 `deliverable.html`（不是纯文本回复）：问题清单内嵌 L/D 截图、归因结论、修复手段（仅已验证）、验证前后对比、待确认项、PR 预案。生成由 `scripts/render-deliverable.js` 完成，判断结论由智能体写入 `analysis.json`；脚本不伪造任何结论。

## 生成命令

```bash
node {SKILL_DIR}/scripts/render-deliverable.js <out> --analysis <out>/analysis.json --before <baseline-out>
```

`<out>` 是体检输出目录（含 `report.json`、`visual-shots.json`、L/D PNG）；`--before` 是修复前的同结构目录，提供时自动并排展示修复前后 Dark 截图与指标。截图以相对路径引用，HTML 与 PNG 必须留在同一目录。未找到 `analysis.json` 时生成骨架：仍渲染截图墙，但所有结论区标注「待填写」。

## analysis.json 结构

```json
{
  "url": "https://mp.weixin.qq.com/s/xxxx",
  "algorithmSource": "repo@2.0.0-alpha.9",
  "conclusion": {
    "screens": 3,
    "unreadable": 2,
    "strained": 1,
    "decorationLost": 1,
    "numericOnly": 1,
    "summary": "最严重的是中灰底灰字与 SVG 图标消失；渐变上的文字实际可读，数值告警属估算误报。"
  },
  "issues": [
    {
      "id": 1,
      "title": "灰底灰字不可读",
      "severity": "critical",
      "screen": 0,
      "position": "首屏中部灰块",
      "text": "中间灰底低对比文字",
      "visual": "不可读",
      "lightToDark": "L 里同样难读 → 内容侧配色问题",
      "quantitative": "lowContrast ratio 1.75",
      "confidence": "高"
    }
  ],
  "attributions": [
    {
      "issueId": 1,
      "mechanism": "adjustTextBrightness 亮度差阈值",
      "source": "src/modules/sdk.ts · adjustTextBrightness（npm 包来源时改引用 docs/ 与 dist/darkmode.js 符号名）",
      "trigger": "中灰底被判暗背景，文字调亮幅度不足",
      "verdict": "内容侧"
    }
  ],
  "fixes": [
    {
      "issueId": 1,
      "side": "article",
      "change": "把该 section 的背景色与字体色改为明暗差更大的组合",
      "files": ["文章正文内联样式：section[灰块]"],
      "verification": {
        "status": "verified",
        "beforeVisual": "不可读",
        "afterVisual": "可读",
        "numeric": "lowContrast 1.75 → 无",
        "beforeReport": "/tmp/dm-before",
        "afterReport": "/tmp/dm-after"
      },
      "pr": {
        "target": "文章正文 HTML（或 mp-darkmode 对应源码文件）",
        "diff": "具体改动点 / 补丁描述",
        "checks": "重跑体检 + 重做视觉盲判 + demo 回归结果"
      }
    }
  ],
  "pending": [
    {
      "question": "这块渐变是有意保留的装饰吗？",
      "why": "视觉可读但渐变被压成纯色，无法判断作者意图",
      "options": ["按装饰丢失记录不改", "要求恢复渐变"],
      "needs": "用户确认"
    }
  ]
}
```

字段说明：`side` 取 `article` / `algorithm`；`verification.status` 取 `verified` / `pending` / `failed`。**只有 `verified` 的修复会进入「修复手段」章节**，其余自动落到「待确认项 → 候选修复（未通过验证闭环）」，不会作为结论给出。

## 验证闭环（修复手段的准入门槛）

1. 用同一 URL、同一算法来源版本（同一 `--repo` / `--pkg`）准备修复前的基线输出目录 `--before`。
2. 在**本地副本**上应用候选修复：文章侧改落地页 HTML 后用 `--file` 打开；算法侧在隔离副本里改源码、`npm run pub` 重建后用 `-b` 或新的 `--repo` 指向。不改线上文章，不动主仓库工作树。
3. 重跑体检得到 `<out>`；按 `references/visual-review.md` 阶段 A **重做独立视觉盲判**，对比「不可读 / 勉强」的位置与数量是否消失。
4. 只有视觉改善才把 `status` 写成 `verified`，并填 `beforeVisual` / `afterVisual` / 两个产物目录；`dark.summary` 数值下降只作辅助。
5. 视觉没改善或判断不清 → `pending` / `failed`，进入待确认项，向用户说明原因，不写成修复结论。

## 运行时开销表（自动渲染）

`deliverable.html` 的「四、验证闭环」自动读取 `<out>/perf.json`，渲染 H5 run、秒开 run+convertBg、validate 耗时与内存采样表（口径见 `references/perf.md`）。未测量时显示待办提示，不伪造数值。性能数值只作辅助，修复是否生效仍以重做的独立视觉盲判为准。

## 待确认项与用户确认

- 所有不能确定的判断（作者意图、图片内文字、透明底图、真机差异、无图像能力、验证未通过）都写入 `pending`，逐条给出「问题 / 原因 / 选项 / 需要什么」。
- 生成文档后，在回复里把这些项**逐条向用户提出确认**；宿主有提问能力就用，没有就编号列出选项请用户回复。得到答复后更新 `analysis.json` 并重新生成 HTML。
- 未确认项不得写入修复结论，也不得用假设补空。

## PR 预案（当前阶段不执行）

`fixes[].pr` 记录目标文件、改动点、验证证据，供后续直接在 GitHub 创建 PR 时使用。当前阶段只产出 HTML 文档：**不创建 PR、不推送、不修改主仓库工作树**。HTML 会显式标注这一点。

## 截图关联规则

`issues[].screen` 与 `visual-shots.json` 的 `pairs[].index` 对应；生成器为每条问题自动并排嵌入同编号 `L-xx.png` / `D-xx.png`，并标出 `contentRange` 正文区间。`--before` 的截图按相对路径引用，若两个目录相隔过远导致图片打不开，把基线目录放到 `<out>` 附近再生成。
