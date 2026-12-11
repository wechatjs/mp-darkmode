// demo 页面控件：Light Mode 列显隐、未处理逻辑的 LM/DM 切换
import { byId } from './dom';

// Light Mode 列默认隐藏（body 带 lm_hidden），由页面左侧的常驻按钮切换。
// 显隐过渡全交给 CSS；不改动列内 DOM，切回来时编号、样式和转换结果都还在
const LIGHT_COLUMN_HIDDEN = 'lm_hidden';

// 支持切换未处理逻辑的 LM、DM
const LM = 'Light';
const DM = 'Dark';
const LM_CLASSNAME = 'article_light';
const DM_CLASSNAME = 'article_dark';

export const initControls = (): void => {
  const lightToggle = byId('toggle_light');
  const syncLightToggle = (): void => {
    const visible = !document.body.classList.contains(LIGHT_COLUMN_HIDDEN);
    lightToggle.setAttribute('aria-pressed', String(visible));
    lightToggle.textContent = visible ? '隐藏 Light Mode' : '显示 Light Mode';
    lightToggle.title = visible ? '隐藏 Light Mode 列' : '显示 Light Mode 列';
  };
  syncLightToggle();
  lightToggle.addEventListener('click', () => {
    document.body.classList.toggle(LIGHT_COLUMN_HIDDEN);
    syncLightToggle();
  });

  const modeName = byId('mode_name');
  const originalWrpClassList = byId('original_wrp').classList;
  modeName.innerText = LM;
  originalWrpClassList.add(LM_CLASSNAME);
  // modeName.innerText = DM;
  // originalWrpClassList.add(DM_CLASSNAME);
  byId('switch_mode').addEventListener('click', () => {
    const isLight = modeName.innerText === LM;
    modeName.innerText = isLight ? DM : LM;
    originalWrpClassList.remove(isLight ? LM_CLASSNAME : DM_CLASSNAME);
    originalWrpClassList.add(isLight ? DM_CLASSNAME : LM_CLASSNAME);
  });
};
