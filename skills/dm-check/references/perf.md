# 运行时开销测量

## 测量的四项

| 项 | 口径 | `perf.json` 字段 |
| --- | --- | --- |
| H5 run | 页面内 `Darkmode.run(nodes, ...)` 强制深色的一次性转换 | `h5.runMs` |
| 秒开 run + convertBg | 离屏 run + 分批 clone/append + 每批 convertBg 的总耗时 | `secondFast.totalMs`、`runMs`、`convertBgMs` |
| validate | `Darkmode.validate(root)` | `validate.ms`、`resultCount` |
| 内存 | CDP 堆占用基线 / 转换后 / 结束后与分批采样点峰值 | `h5.heapDeltaBytes`、`secondFast.peakHeapBytes`、`heapDeltaBytes`、`samples` |

## 命令

```bash
node {SKILL_DIR}/scripts/perf-check.js <out> --repeat 3 --batch 1
node {SKILL_DIR}/scripts/perf-check.js <out> --no-second-fast
```

`<out>` 是体检输出目录，脚本读取其中 `report.json` 的页面来源、正文选择器、视口、算法产物与深色 CSS，产出 `<out>/perf.json`。`deliverable.html` 的「四、验证闭环」会自动读取并渲染运行时开销表；未测量时显示待办提示，不伪造数值。

## 秒开口径（对齐 `test/modules/secondfast.ts`）

1. 创建离屏容器，复制正文 `innerHTML`，清空原容器（内容还在内存里、尚未渲染）。
2. `init` 配置 `delayBgJudge=true`、`needJudgeFirstPage=false`、`container` 指向正文容器、白名单属性带 `data-no-dark`、强制深色。
3. 离屏节点跑 `run`，计时得 `runMs`。
4. 按顶层子元素分批（`--batch`），每批用 `cloneNode(true)` 并逐节点复制 expando 自有属性，append 后对该批所有节点（含根）调 `convertBg`。
5. `convertBgMs` 含 clone 与 append 耗时，`convertBgCallMs` 是纯 API 调用累计；`totalMs = runMs + convertBgMs`。

秒开只在独立页面测量，不影响体检截图与视觉判读。

## 内存口径

- `Runtime.getHeapUsage` 的 `usedSize`（字节）；`heapDeltaBytes` = 转换后 − 基线。
- `Performance.getMetrics` 取 `JSHeapUsedSize` / `Nodes` / `Documents` / `JSEventListeners` / `LayoutCount` / `RecalcStyleCount`。
- 页面内 `performance.memory`（启动时带 `--enable-precise-memory-info`）、注入的 DM 样式表数与 CSS 规则数。
- `peakHeapBytes` 只覆盖采样点（每批一次 + 阶段点），不是连续峰值。
- CDP 不可用（非 Chromium）时 heap 为 null、`environment.cdpAvailable=false`，耗时仍可用；绝不伪造内存数值。

## 对比注意事项

- 同一文章、同一算法来源版本、同一视口、同一机器才有可比性；`environment` 记录 Node / Chromium / repeats / batchSize。
- 首次运行含 JIT 与缓存冷启动；做版本对比用 `--repeat 3`（耗时取中位数，`samples` 取第一轮）。
- 耗时不含页面加载、截图与报告生成；堆增量含注入样式表与算法内部缓存，不等于算法常驻内存。
- 改算法后要同时对比 H5 run、秒开 `totalMs`、validate、堆增量与 DM CSS 规则数，避免只优化可读性却让耗时或内存劣化。
- 性能数据只是辅助证据：修复是否生效仍以重做的独立视觉盲判为准。
