const { merge } = require('webpack-merge');
const baseConfig = require('./base.config');

// 发版只编库产物；demo 交互脚本由 dev / server 编译时产出
module.exports = merge(baseConfig, {
  mode: 'production',
  output: {
    filename: 'dist/darkmode.min.js',
  }
});
