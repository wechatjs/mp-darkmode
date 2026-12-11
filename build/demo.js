const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TEST_DIR = path.join(ROOT, 'test');
const TPL_DIR = path.join(TEST_DIR, 'tpl');
const LAYOUT_PATH = path.join(TPL_DIR, 'layout.tpl');
const CASES_PATH = path.join(TPL_DIR, 'cases.tpl');
const DEMO_PATH = path.join(TEST_DIR, 'dist', 'demo.html');
// main.ts 由 webpack watch 负责，模板监听只需要这两个 tpl（文件名相对 TPL_DIR）
const WATCHED_TPLS = ['layout.tpl', 'cases.tpl'];

function generateDemo() {
  const layout = fs.readFileSync(LAYOUT_PATH, 'utf8');
  const cases = fs.readFileSync(CASES_PATH, 'utf8');
  // 交互脚本由 webpack 产出（layout.tpl 里是 ./main.js 外链）；
  // cases.tpl 里文章自带的内联脚本是测试素材，原样保留，不做转译
  // 用函数形式替换，避免 cases.tpl 里的 $& / $1 被当成替换模式
  const html = layout.replace(/<cases \/>/g, () => cases);
  // test/dist 整个目录是构建产物，clone 后可能还不存在
  fs.mkdirSync(path.dirname(DEMO_PATH), { recursive: true });
  fs.writeFileSync(DEMO_PATH, html, 'utf8');
  return DEMO_PATH;
}

module.exports = { generateDemo, TEST_DIR, TPL_DIR, WATCHED_TPLS, DEMO_PATH };

if (require.main === module) {
  generateDemo();
  console.log('\x1b[30;32mdone\x1b[0m');
}
