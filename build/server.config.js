const path = require('path');
const { merge } = require('webpack-merge');
const devConfig = require('./dev.config');

// npm run server 在 dev 的库构建之上，额外编 demo 交互脚本
module.exports = merge(devConfig, {
  // 不导出任何东西，用 entry 级 library 覆盖全局 UMD，避免覆盖 window.Darkmode
  entry: {
    demo: {
      import: path.resolve(__dirname, '../test/main.ts'),
      library: { type: 'var', name: 'DemoMain' }
    }
  },
  output: {
    filename: (data) => data.chunk.name === 'darkmode' ? 'dist/darkmode.js' : 'test/dist/main.js',
  }
});
