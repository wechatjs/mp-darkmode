const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const serverConfig = require('./server.config');
const { generateDemo, TPL_DIR, WATCHED_TPLS } = require('./demo');
const { createDevServer } = require('./devServer');

// 默认 9527；端口被占用时可用 DM_DEV_PORT 指定其它端口
const PORT = Number(process.env.DM_DEV_PORT) || 9527;
const OPEN_PATH = '/test/dist/demo.html';

async function main() {
  // 服务起来之前先产出一份最新的 demo.html
  try {
    generateDemo();
  } catch (err) {
    console.error('[server] 生成 test/dist/demo.html 失败：', err.message);
    process.exit(1);
  }

  const server = createDevServer({
    root: path.resolve(__dirname, '..'),
    port: PORT,
    openPath: OPEN_PATH
  });
  await server.listen();

  // 监听 test/tpl 目录：编辑器保存常是「写临时文件 + rename」，
  // 直接 watch 单个文件会随 inode 更换而失效；main.ts 已交给 webpack watch
  let regenTimer = null;
  const tplWatcher = fs.watch(TPL_DIR, { persistent: true }, (eventType, filename) => {
    if (!filename || !WATCHED_TPLS.includes(String(filename))) return;
    clearTimeout(regenTimer);
    regenTimer = setTimeout(() => {
      try {
        generateDemo();
        console.log('[server] 模板有更新，已重新生成 test/dist/demo.html');
        server.broadcast();
      } catch (err) {
        // 生成失败只报错：保留上一版 demo.html，服务不中断
        console.error('[server] 重新生成 test/dist/demo.html 失败：', err.message);
      }
    }, 80);
  });
  tplWatcher.on('error', err => console.error('[server] 模板监听失败：', err.message));

  let browserOpened = false;
  const watching = webpack(serverConfig).watch(
    { ignored: /node_modules/, aggregateTimeout: 100 },
    (err, stats) => {
      if (err) {
        console.error('[server] webpack 编译异常：', err.message || err);
      } else {
        console.log(stats.toString({
          colors: true,
          modules: false,
          children: false,
          chunks: false,
          version: false,
          hash: false
        }));
      }
      if (!browserOpened) {
        browserOpened = true;
        // 首次编译完成后再拉起浏览器，确保 dist/darkmode.js 与 test/dist/main.js 都已产出
        // 无头环境 / 自动化测试可设 DM_DEV_NO_OPEN=1 跳过
        if (!process.env.DM_DEV_NO_OPEN) server.openBrowser();
      } else {
        server.broadcast();
      }
    }
  );

  process.on('SIGINT', () => {
    clearTimeout(regenTimer);
    tplWatcher.close();
    watching.close(() => server.close(() => process.exit(0)));
  });
}

main().catch(err => {
  console.error('[server] 启动失败：', err);
  process.exit(1);
});
