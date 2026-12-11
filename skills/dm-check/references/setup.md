# 环境、定位与降级

## 1. 运行时要求

| 项 | 要求 | 说明 |
| --- | --- | --- |
| Node.js | 体检脚本 18+ 即可 | 脚本为 CommonJS，无项目内依赖 |
| 构建产物 | `dist/darkmode.min.js` | 若要重新构建，仓库要求 Node ≥ 23.11.0 / npm 10.9.2（`package.json` engines） |
| Playwright | `playwright` + chromium | 故意不写进 mp-darkmode 的 `package.json`。脚本依次探测：脚本目录可解析的 `playwright` → 仓库 `node_modules/playwright` → 全局 `npm root -g` → `@playwright/cli/node_modules/playwright` |
| npm / tar | 指定 `--pkg` 时需要 npm ≥ 7 与系统 `tar` | 用于下载解包指定版本；离线可预置缓存目录（见第 2 节） |
| Chromium CDP | 内存采样需要 | `scripts/perf-check.js` 用 CDP 取堆与性能指标；Playwright chromium 默认可用，非 Chromium 环境 heap 为 null 并标注，不伪造数值 |
| 深色模拟 CSS | `<repo>/test/static/dark.css` | 缺失时自动退回本 skill 的 `assets/dark.css`（仓库副本） |
| 图像查看 / 多模态能力 | **最终判据所需**，用于纯视觉可读性判断 | 缺失时按第 7 节降级，只能给量化线索，不能给出转换是否正确的最终结论；见 `references/visual-review.md` |

安装 Playwright：

```bash
npm i -D playwright
npx playwright install chromium
```

构建产物：

```bash
cd <repo> && npm i && npm run pub
```

## 2. 用于分析的算法源码来源（三级策略）

| 优先级 | 外部指定 | 脚本行为 |
| --- | --- | --- |
| 1 | `--repo <path>` / `MP_DARKMODE_REPO` | 用该本地仓库的 `src/`、`TODO.md`、`docs/` 做符号级归因，产物取 `<repo>/dist/darkmode.min.js` |
| 2 | `--pkg mp-darkmode@<version>` / `MP_DARKMODE_PKG` | `npm pack` 下载并解包该版本到缓存，产物取包内 `dist/darkmode.min.js`；归因限于包内内容 |
| 3 | 都不指定 | 在目标环境自动探测算法仓库（见下） |

同时指定 `--repo` 与 `--pkg` 时，产物按指定 npm 版本、源码归因用本地仓库，`meta.algorithmSource.kind = repo+npm`，须在结论注明两者版本可能不一致。

### 指定项目路径

```bash
node {SKILL_DIR}/scripts/dm-check.js "<url>" --repo /path/to/mp-darkmode -o /tmp/dm-check-output
```

### 指定某个 npm 版本

```bash
node {SKILL_DIR}/scripts/dm-check.js "<url>" --pkg mp-darkmode@2.0.0-alpha.9 -o /tmp/dm-check-output
MP_DARKMODE_PKG=mp-darkmode@2.0.0-alpha.9 node {SKILL_DIR}/scripts/dm-check.js "<url>"
```

脚本用 `npm pack <spec> --json --pack-destination <cache>` 加 `tar` 解包，缓存目录默认 `<os.tmpdir()>/dm-check-pkg/<spec>/package`，可用 `DM_CHECK_PKG_CACHE` 改缓存根；已缓存则跳过下载。需要 npm ≥ 7、系统 `tar` 与 registry 访问。离线环境可预先把包目录（含 `package.json`、`dist/darkmode.min.js`）放到缓存位置，或改用 `--repo` / `-b`。

**npm 包不含 `src/`**：发布内容只有 `dist/`、`docs/`、类型声明与 README。此时 `meta.algorithmSource.srcAvailable = false`，符号级归因受限——用包内 `docs/cn/*`、`dist/darkmode.d.ts` 与未压缩 `dist/darkmode.js`（webpack 产物保留模块与函数名）定位机制，不引用 `src/` 行号，结论标注「源码归因受限」。若确需该版本完整源码且允许联网，可从仓库对应 tag 拉取后以 `--repo` 指定：

```bash
git clone --depth 1 --branch <tag-or-version> https://github.com/wechatjs/mp-darkmode.git /tmp/mp-darkmode-src
```

### 都未指定：自动探测目标环境

脚本按以下顺序寻找含 `src/darkmode.ts`（或 `dist/darkmode.min.js` + `package.json`）的目录：

1. `MP_DARKMODE_REPO`（若设置）
2. `{SKILL_DIR}`、当前工作目录 `<cwd>`、`<cwd>/mp-darkmode`，各向上最多 5 层
3. `git rev-parse --show-toplevel` 得到的仓库根
4. `$HOME` 下常见 clone 位置：`mp-darkmode`、`code/mp-darkmode`、`projects/mp-darkmode`、`workspace/mp-darkmode`、`src/mp-darkmode`、`repos/mp-darkmode`、`Developer/mp-darkmode`
5. `MP_DARKMODE_SEARCH_DIRS` 指定的额外搜索根目录（系统路径分隔符分隔）

```bash
MP_DARKMODE_SEARCH_DIRS=/work/repos:/opt/src node {SKILL_DIR}/scripts/dm-check.js "<url>"
```

找不到仓库且未指定 `--pkg` 时脚本直接报错并给出三种指定方式，避免拿错误的版本做归因。

## 3. 产物优先级与来源留痕

优先级：`-b/--bundle` > 指定 npm 包的 `dist/darkmode.min.js` > 本地仓库的 `dist/darkmode.min.js` > 包内未压缩 `dist/darkmode.js`。

`report.json` 的 `meta.algorithmSource` 记录 `kind`（`repo` / `npm` / `repo+npm`）、`repoVersion`、`pkg.version`、`srcAvailable`、`attribution`；结论必须写明所用来源与版本，避免把线上客户端算法与本地构建产物的差异当成文章问题。

## 4. 输入形式

| 场景 | 用法 |
| --- | --- |
| 线上文章 | `node dm-check.js "<url>"` |
| 文章打不开 / 需要登录 / 反爬 | 把落地页 HTML 存到本地，用 `--file /path/landing.html` |
| 非公众号落地页 | 用 `-s` 指定正文容器，如 `-s "#content"` |
| 不同屏宽 | `-w 414` |
| 判断是否客户端 CSS 造成差异 | 加 `--no-dark-css` 跑「算法裸跑」对照组 |
| 需要看转换后 DOM | 加 `--keep-open` |

`--file` 会以 `file://` 打开，跨域图片可能加载失败；此时以 `D-*.png` 视觉结论为主，量化数值仅作参考。

## 5. 输出位置

默认 `<cwd>/dm-check-output`，用 `-o` 覆盖。不要把输出目录指到 mp-darkmode 仓库内，避免污染源码工作区。报告文件：`report.json`、`report.html`、`visual-shots.json`（纯视觉判读清单，不含量化结果）、`L-00.png…`、`D-00.png…`。最终交付文档由 `scripts/render-deliverable.js` 生成：

```bash
node {SKILL_DIR}/scripts/render-deliverable.js <out> --analysis <out>/analysis.json --before <baseline-out>
```

产出 `<out>/deliverable.html`（问题清单含截图、归因、已验证修复、验证对比、待确认项、PR 预案），格式见 `references/deliverable.md`。HTML 与 PNG 必须留在同一目录。

## 6. 在其它智能体 / 环境安装

本 skill 与宿主无关：不依赖任何宿主专有的 MCP、插件、hook 或服务；frontmatter 只用 `name` / `description`（`version` 可选，严格校验的环境删掉即可）。`SKILL.md` 与 `references/*.md` 是纯 Markdown，`scripts/dm-check.js` 是纯 Node CommonJS，且用 `__dirname/..` 自解析自身目录，放在任何目录都能运行。

方式 A（有 skills 机制的 agent）：把整个目录复制到目标 agent 的 skills 目录，目录名保持 `dm-check`。位置按目标工具文档，例如：

```bash
cp -R dm-check <目标 agent 的 skills 目录>/
# 常见示例（以目标工具实际约定为准）：
#   <project>/.codebuddy/skills/   <project>/.claude/skills/
#   ~/.cursor/skills/             ~/.codex/skills/
#   <project>/skills/             ~/.agents/skills/
```

方式 B（分发包）：

```bash
unzip dm-check.zip -d <目标 agent 的 skills 目录>/
```

方式 C（宿主没有 skills 机制，或 CI / 纯脚本环境）：不安装，直接把 `SKILL.md` 作为 prompt / 规则注入，并用脚本绝对路径执行：

```bash
node /abs/path/to/dm-check/scripts/dm-check.js "<url>" --repo /abs/path/to/mp-darkmode -o /tmp/dm-check-output
```

验证：任一环境下 `node <skill>/scripts/dm-check.js --help` 能打印说明、且能产出 `report.json` 即安装成功。跨环境时仓库通常不在 skill 目录附近，用 `--repo` / `MP_DARKMODE_REPO` 指定项目路径，或 `--pkg mp-darkmode@<version>` 指定版本；都不指定则自动探测。若宿主不执行 shell，按第 7 节降级。

## 7. 降级路径

按可用性从高到低选择，并在结论中说明所用路径与置信度：

| 缺失能力 | 降级做法 |
| --- | --- |
| 无 Playwright，但有浏览器自动化工具（agent-browser / playwright-cli / CDP） | 手动复现脚本步骤：iPhone 390×844 + 微信 UA 打开 URL → 强制 `data-src` → 注入 `dark.css`（media query 改写为 `all`）与 `#191919` 兜底 → `addScriptTag` 注入 `dist/darkmode.min.js` → `Darkmode.run([root, ...root.querySelectorAll('*')], {mode:'dark'})` → 截图 + 取计算样式 |
| 无法执行 JS，只能截图 | 只做 L/D 视觉比对，问题标注「人工确认」，不输出量化数值 |
| 宿主没有 skills 机制 / 不允许执行 skill 目录脚本 | 把 `SKILL.md` 当 prompt 注入，用脚本绝对路径执行（第 6 节方式 C）；工作流与参考资料不变 |
| 无图像查看 / 多模态能力 | 不输出任何看图结论，明确声明「无法给出最终正确性结论」；量化只作线索，不得用 ratio 阈值替代可读/不可读判断；把相关项与正文屏清单列入待人工确认，见 `references/visual-review.md` |
| 无 mp-darkmode 仓库 | 用 `--pkg mp-darkmode@<version>` 指定版本产物体检；包内无 `src/`，归因引用 `references/source-map.md` 的符号名与包内 `docs/`，不引用 `src/` 行号，并标注「源码归因受限」 |
| 文章 URL 被拦截 | 用 `--file` 打开落地页 HTML；或把正文片段存成本地 HTML（保留内联样式）后体检 |
| 无法加载图片 | 声明「图片相关结论待人工确认」，不把占位图当亮块 |

## 8. 故障排查

| 现象 | 原因 / 处理 |
| --- | --- |
| `找不到 playwright` | 按第 1 节安装；全局安装后脚本也能自动探测 |
| `找不到转换算法产物` | `npm run pub`、`--pkg` 拉指定版本，或 `-b` 指定产物 |
| `拉取 npm 包失败` | 检查 npm ≥ 7 / registry 网络；离线时用 `DM_CHECK_PKG_CACHE` 预置包目录或改 `--repo` |
| `未找到 mp-darkmode 算法仓库` | 用 `--repo`、`MP_DARKMODE_REPO`、`--pkg` 指定，或设 `MP_DARKMODE_SEARCH_DIRS` 扩展搜索目录 |
| `找不到正文容器 #js_content` | 落地页结构不同 / 需要登录，用 `-s` 指定或 `--file` 用本地 HTML |
| `算法运行失败` | 看 `report.json` 的 `dark.run.error`；常见于产物版本过旧或页面已有 `Darkmode` 全局对象冲突 |
| `L-*.png` 全是占位图 | 图片懒加载被拦截，检查网络或改用本地 HTML |
| 浅色底块特别多且全篇一致 | 先确认 `dark.css` 是否注入成功（`--no-dark-css` 对照），再确认是否选错正文容器 |
| 客户端真机效果与报告不一致 | 报告用 `mode:'dark'` 强制深色 + 模拟客户端 CSS，与真机的 webview 底色、系统媒体查询、秒开逻辑存在差异，只作趋势判断 |
