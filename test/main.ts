// demo 交互入口：webpack 从这里打包成 test/dist/main.js，由 layout.tpl 外链引用。
// 功能实现拆在 ./modules/*，本文件只负责编排；初始化顺序有依赖，别随意调整：
//   1) 标题装饰必须在两次 run 之前（新增节点要参与颜色转换）
//   2) case 包裹必须在两次 run 之后（包裹层不参与转换，保证新旧两列对比同一份 DOM）
//   3) 校验要在 run 的 end 回调里、clear 之前执行，所以先注册钩子再跑算法；
//      case 结构仍要等两次 run 之后才有，用 getter 延迟获取
import { initControls } from './modules/controls';
import { decorateCaseTitles, initCases, onFoldChange } from './modules/cases';
import type { CaseModel } from './modules/cases';
import { initOnlineReset, onEnd, runDarkmode } from './modules/darkmode';
import { initValidate } from './modules/validate';
import { initMarker } from './modules/marker';
import { initRingMenu } from './modules/ring-menu';

initControls();
decorateCaseTitles();

let caseModel: CaseModel | undefined;
const validation = initValidate(() => caseModel);
onEnd(validation.refreshValidate);

runDarkmode();
initOnlineReset();

caseModel = initCases();
onFoldChange(validation.scheduleDots);

initMarker();
initRingMenu();
