// 三列顺序固定；校验红点/跳转只用下标 2 的 Dark Mode 列（始终可见）
export const COLUMN_IDS = ['light', 'dark_online', 'dark'] as const;
export const DARK_COLUMN_INDEX = 2;

export const DEFAULT_DARK_TEXT_COLOR = 'rgba(255, 255, 255, 0.55)';
export const DEFAULT_DARK_BG_COLOR = '#191919';
// 与算法默认 LM 色一致（constant.ts 的 DEFAULT_LIGHT_TEXTCOLOR / DEFAULT_LIGHT_BGCOLOR），
// 用于节点上没有 ORIGINAL_* expando 时的兜底显示
export const DEFAULT_LIGHT_TEXT_COLOR = '#191919';
export const DEFAULT_LIGHT_BG_COLOR = '#fff';
// DM 与对应 LM 色值不一致时，把 DM 那行标成蓝色，方便看出哪些色被算法改过
// marker 落在页面右侧的白底区域，用较深的蓝保证可读性
export const CHANGED_COLOR = '#2563eb';
// DM 对比度过低且比 LM 更差时，把 DM 对比度那行标红（转换后可读性反而下降）
export const WARN_COLOR = '#dc2626';
