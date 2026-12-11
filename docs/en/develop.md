English | [简体中文](../cn/develop.md)

Development Guide
==============================

## Requirements

- **Node.js** ≥ `23.11.0` (see the `engines` field in `package.json`)
- **npm** `10.9.2` (see the `packageManager` field in `package.json`; check it with `npm -v`)

The `dev` / `server` / `pub` / `demo` scripts all run `npx check-fe-env` first, which fails when the versions do not match.

## Clone

```shell
git clone repo
npm i
```

## Develop

```shell
npm run dev
```

This only watches the `src` directory and regenerates `dist/darkmode.js` on every change; no demo artifacts are built.

For the full local setup (generate the demo, serve it on port 9527, open the browser and live-reload template changes), run the command below and visit `http://localhost:9527/test/dist/demo.html` (or the root `http://localhost:9527/`):

```shell
npm run server
```

## Generate the demo

```shell
npm run demo
```

`test/dist/demo.html` is **generated from templates, do not edit it directly** (your changes would be overwritten by the next generation):

- `test/tpl/layout.tpl`: the page skeleton with the three columns (Light / online Dark / local Dark) and styles; `<cases />` is the case placeholder and the interactive script is linked via `./main.js`.
- `test/tpl/cases.tpl`: the HTML fragments of all cases.
- `test/main.ts`: the interactive script. ES6+/TS is allowed; it is the second entry in the `npm run server` build (neither `npm run dev` nor `npm run pub` compiles it) and is compiled together with the library into `test/dist/main.js` (a build artifact; the whole `test/dist` directory is gitignored), so lint, watch and live reload are all handled by webpack. It only orchestrates initialization; the implementations live in `test/modules/*.ts` (algorithm wiring, controls, case structure, validation, hover marker, ring menu).
- `test/static/light.css` / `dark.css` / `fill.svg`: static assets referenced by the page. The `../static/*` paths in `layout.tpl` are relative to the generated `test/dist/demo.html`, not to the template file.

`demo` only replaces `<cases />` with the content of `cases.tpl` and writes `test/dist/demo.html`. So:

- add / modify a case → edit `cases.tpl`;
- change the page structure or styles → edit `layout.tpl`;
- change the interactions → edit `main.ts` (webpack watch rebuilds the bundle and reloads the page);

then run `npm run demo` to regenerate. On a fresh clone run `npm run server` once to produce `test/dist/main.js` and generate the page, then open `http://localhost:9527/test/dist/demo.html` (`npm run dev` / `npm run pub` only build the library). The whole `test/dist` directory is generated and gitignored.

### Demo URL parameters

Query parameters on `http://localhost:9527/test/dist/demo.html` switch the rendering path and the algorithm config:

| Parameter | Description | Default |
| --- | --- | --- |
| `fast=1` | Run only the local Dark column in second-fast mode (offscreen `run` → clone in batches → `convertBg` per batch) | off |
| `online_fast=1` | Run only the online comparison column in second-fast mode | off |
| `batch=N` | Cases appended per batch (shared by both columns) | `1` |
| `mode=dark` | Force `mode: 'dark'` in the algorithm config; this is also the default when `mode` is absent | `dark` |
| `mode=light` | Force light mode; no DM CSS is generated | — |
| `mode=auto` | Omit `mode` from the config and follow `prefers-color-scheme`; the demo then skips `Darkmode.clear()` so the media query listener stays active | — |

`fast=1` and `online_fast=1` are independent, so a single column can run second-fast for comparison. With neither, both columns render once (H5). Second-fast stats are exposed as `window.__SECONDFAST__` / `__SECONDFAST_ONLINE__`. `mode` maps only to the algorithm config option; it no longer selects H5 vs. second-fast.

```text
http://localhost:9527/test/dist/demo.html?fast=1&mode=auto
```

## Check a live article

```shell
npm run dm-check -- "https://mp.weixin.qq.com/s/xxxx"
```

Opens a live article with a mobile viewport, runs the current `dist` bundle on it, and writes Light / Dark split screenshots plus a quantified report (remaining light background blocks, per-node contrast, the algorithm's own `validate()` result) as `report.html` / `report.json` in the output directory. Useful for regressing real articles after changing the algorithm.

| Option | Description | Default |
| --- | --- | --- |
| `-o, --out <dir>` | Output directory | `./dm-check-output` (already in `.gitignore`) |
| `-s, --selector <sel>` | Content container selector | `#js_content` |
| `-w, --width <px>` | Viewport width | `390` (iPhone) |
| `-b, --bundle <path>` | Bundle to inject | `dist/darkmode.min.js` |
| `--no-dark-css` | Do not inject `test/static/dark.css` + `article_dark`, i.e. run the algorithm bare | — |
| `--keep-open` | Keep the browser open when done (for debugging) | — |

```shell
npm run dm-check -- "https://mp.weixin.qq.com/s/xxxx" -o ./out -w 414 --no-dark-css
```

It **requires Playwright**, which is deliberately **not listed in `package.json`** (so that not every developer has to download a browser). It prints install instructions when missing; you can also install it up front:

```shell
npm i -D playwright
npx playwright install chromium
```

## Build

```shell
npm run pub
```

When development is done, run this command to produce the final `dist/darkmode.min.js` (it also copies `src/darkmode.d.ts` to `dist`).
