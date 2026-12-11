[English](../en/develop.md) | 简体中文

开发手册
==============================

## 准备工作

### 环境要求

- **Node.js** ≥ `23.11.0`（见 `package.json` 的 `engines` 字段）
- **npm** `10.9.2`（见 `package.json` 的 `packageManager` 字段，可用 `npm -v` 核对）

`dev` / `server` / `pub` / `demo` 四个命令都会先跑 `npx check-fe-env` 做环境校验，版本不满足时会直接报错。

```shell
git clone repo
npm i
```

## 开发

```shell
npm run dev
```

此时只监听 `src` 目录并实时生成 `dist/darkmode.js`，不涉及 demo 相关构建。

如果需要带页面的完整开发环境（生成 demo、起本地服务 9527、自动打开浏览器、模板改动热更新），用下面的命令，访问 `http://localhost:9527/test/dist/demo.html`（根路径 `http://localhost:9527/` 也可以）：

```shell
npm run server
```

## 生成 demo

```shell
npm run demo
```

`test/dist/demo.html` 是**由模板拼装生成的，不要直接编辑它**（改了也会被下次生成覆盖）：

- `test/tpl/layout.tpl`：页面骨架，包含三列（Light / 线上 Dark / 本地 Dark）对比和样式，`<cases />` 是 case 占位符；交互脚本通过 `./main.js` 外链。
- `test/tpl/cases.tpl`：各个 case 的 HTML 片段。
- `test/main.ts`：页面交互脚本，可写 ES6+ / TS。它是 `npm run server` 构建里的第二个 entry（`npm run dev` / `npm run pub` 都不编它），与库产物一起编译成 `test/dist/main.js`（构建产物，整个 `test/dist` 已 gitignore），因此 lint、watch、热更新都由 webpack 统一覆盖。它只负责初始化编排，实现按功能拆在 `test/modules/*.ts`（算法接入、控件、case 结构、校验、hover 色板、右键菜单）。
- `test/static/light.css` / `dark.css` / `fill.svg`：页面引用的静态资源。`layout.tpl` 里的 `../static/*` 是相对生成后的 `test/dist/demo.html`，不是相对模板文件。

`demo` 只把 `layout.tpl` 里的 `<cases />` 替换成 `cases.tpl` 的内容，再输出到 `test/dist/demo.html`。因此：

- 新增 / 修改 case → 改 `cases.tpl`；
- 改页面结构或样式 → 改 `layout.tpl`；
- 改交互逻辑 → 改 `main.ts`（webpack watch 会重新打包并触发页面刷新）；

改完执行 `npm run demo` 重新生成页面。首次或 clone 之后先跑一次 `npm run server` 产出 `test/dist/main.js` 并生成页面，然后在 `http://localhost:9527/test/dist/demo.html` 查看效果（`npm run dev` / `npm run pub` 都只编库）；`test/dist` 整个目录都是生成产物，已 gitignore。

### demo URL 参数

打开 `http://localhost:9527/test/dist/demo.html` 时用查询参数切换渲染方式与算法配置：

| 参数 | 说明 | 默认 |
| --- | --- | --- |
| `fast=1` | 仅本地 Dark 列走秒开（离屏 `run` → clone 分批 append → 每批 `convertBg`） | 不开启 |
| `online_fast=1` | 仅 online 对比列走秒开 | 不开启 |
| `batch=N` | 秒开每批追加的 case 数（两列共用） | `1` |
| `mode=dark` | 算法配置强制深色；不传 `mode` 时也是这个默认值 | `dark` |
| `mode=light` | 算法配置强制浅色，不生成 DM CSS | — |
| `mode=auto` | 省略配置里的 `mode`，由 `prefers-color-scheme` 跟随设备深浅色；此时 demo 不调用 `Darkmode.clear()`，以保留媒体查询监听 | — |

`fast=1` 与 `online_fast=1` 相互独立，可以只让一列跑秒开做对照；两者都不传时两列都是 H5 一次性渲染。秒开统计挂在 `window.__SECONDFAST__` / `__SECONDFAST_ONLINE__`。`mode` 只映射算法配置里的 `mode`，不再参与 H5 / 秒开的选择。

```text
http://localhost:9527/test/dist/demo.html?fast=1&mode=auto
```

## 体检线上文章

```shell
npm run dm-check -- "https://mp.weixin.qq.com/s/xxxx"
```

用真机视口打开一篇线上文章，跑一遍当前的 `dist` 产物，输出浅色 / 深色分屏截图和量化报告（残留浅色底块、逐节点对比度、算法自带 `validate()` 结果），结果写在输出目录的 `report.html` / `report.json` 里。改完算法后拿真实文章回归时很有用。

| 选项 | 说明 | 默认 |
| --- | --- | --- |
| `-o, --out <dir>` | 输出目录 | `./dm-check-output`（已加入 `.gitignore`） |
| `-s, --selector <sel>` | 正文容器选择器 | `#js_content` |
| `-w, --width <px>` | 视口宽度 | `390`（iPhone） |
| `-b, --bundle <path>` | 注入的转换算法产物 | `dist/darkmode.min.js` |
| `--no-dark-css` | 不注入 `test/static/dark.css` + `article_dark`，模拟"算法裸跑" | — |
| `--keep-open` | 跑完不关闭浏览器（调试用） | — |

```shell
npm run dm-check -- "https://mp.weixin.qq.com/s/xxxx" -o ./out -w 414 --no-dark-css
```

**依赖 Playwright**，但**没有写进 `package.json`**（避免给所有开发者强塞浏览器下载）。缺失时会提示安装；也可以先装好再用：

```shell
npm i -D playwright
npx playwright install chromium
```

## 打包

```shell
npm run pub
```

开发完成后可通过打包命令生成最终目标文件 `dist/darkmode.min.js`（同时把 `src/darkmode.d.ts` 复制到 `dist`）。
