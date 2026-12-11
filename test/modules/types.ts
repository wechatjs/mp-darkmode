// demo 专用的 SDK 类型：页面用 UMD 全局 / npm alias 调算法，
// 用法比公共 src/darkmode.d.ts 宽松（NodeList、无参 reset 等），所以单独声明。
export interface RunOptions {
  mode?: string;
  cssSelectorsPrefix: string;
  defaultDarkTextColor?: string;
  defaultDarkBgColor?: string;
  whitelist?: { attribute: string[] };
  showFirstPage?: () => void;
  end?: (type: 'run' | 'convertBg', isDarkmode: boolean, isSwitch: boolean) => void;
  needJudgeFirstPage?: boolean;
  delayBgJudge?: boolean;
  container?: HTMLElement;
  setStyle?: (node: HTMLElement, styles: Record<string, string>) => void;
  setClass?: (node: HTMLElement, className: string) => void;
  setAttr?: (node: HTMLElement, attr: string, value: string | null) => void;
  getAttr?: (node: HTMLElement, attr: string) => string | null;
}

export interface ValidateOptions {
  minContrast: number;
  ignoreRules: string;
  validateExpando: boolean;
}

export interface ValidateResult {
  dom: HTMLElement;
  key?: string;
  violateRules: string;
}

export interface DarkmodeApi {
  run(nodes: NodeListOf<Element> | Element[], opt?: RunOptions): void;
  init(opt: RunOptions): void;
  clear(): void;
  reset(): void;
  validate(container: HTMLElement, opt: ValidateOptions, filter: (node: HTMLElement) => boolean): ValidateResult[];
  convertBg(nodes: NodeListOf<Element> | Element[]): void;
  getContrast(color1: string, color2: string): number;
  getDmBgColor(lmBgColor: string, dmBgColorExist?: string): string | null;
  getDmFontColor(lmFontColor: string, dmFontColorExist?: string): string | null;
  colorToCssString(color: unknown): string;
}
