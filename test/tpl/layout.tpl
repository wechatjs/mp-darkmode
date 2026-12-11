<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Dark Mode Demo</title>
  <!-- 相对生成的 test/dist/demo.html：静态资源统一放 test/static/ -->
  <link rel="stylesheet" href="../static/light.css">
  <link rel="stylesheet" href="../static/dark.css">
  <style>
    body {
      margin-left: 23px;
    }
    .column {
      position: relative;
    }
    .demo_title {
      box-sizing: border-box;
      padding: 20px;
      background-color: #fff;
      position: sticky;
      top: 0;
      /* 需盖过 .marker（同为绝对定位），否则「校验结果」浮层会被 hover 后常驻的 marker 文字穿透 */
      z-index: 20;
      width: 100%;
      line-height: 26px;
      display: flex;
      gap: 4px;
    }
    .mp_artical_style_section_title {
      position: sticky;
      /* 贴在 .demo_title 下方；高度由 main.js 按实际标题栏写入 */
      top: var(--demo-title-h, 66px);
      /* 低于 .demo_title(20)、高于正文；背景不透底，滚动内容不会从标题下穿出来 */
      z-index: 10;
      background-color: var(--case-title-bg, #fff);
      /* 用 padding 而不是 margin 留白：sticky 按 margin box 吸附，margin-top 会把标题顶偏 */
      padding: 16px 0;
      cursor: pointer;
      user-select: none;
    }
    .mp_artical_style_section {
      margin-bottom: 40px;
      border: 1px solid #ccc;
      padding: 10px;
      border-radius: 20px;
      overflow: hidden;
    }
    /* 折叠只收起 case 内容，标题仍可见并保持 sticky */
    .mp_artical_style_section.folded {
      display: none;
    }
    /* case_no 左侧的折叠三角：展开朝下、折叠朝右 */
    .case_fold {
      display: inline-block;
      width: 0;
      height: 0;
      margin-right: 16px;
      border-left: 6px solid currentColor;
      border-top: 5px solid transparent;
      border-bottom: 5px solid transparent;
      vertical-align: middle;
      transform: rotate(90deg);
      transition: transform 160ms ease;
    }
    .mp_artical_style_section_title.folded .case_fold {
      transform: rotate(0deg);
    }

    /* 环形 contextMenu（同心多环扇形，内环放不下就往外扩环） */
    .ring_menu {
      position: fixed;
      z-index: 9999;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(8, 26, 44, 0.92) 0%, rgba(8, 26, 44, 0) 72%);
      filter: drop-shadow(0 0 18px rgba(0, 190, 255, 0.3)) drop-shadow(0 10px 30px rgba(0, 0, 0, 0.55));
      transform-origin: center;
      animation: ring_menu_in 0.12s ease-out;
    }
    @keyframes ring_menu_in {
      from {
        transform: scale(0.9);
        opacity: 0;
      }
      to {
        transform: scale(1);
        opacity: 1;
      }
    }
    .ring_menu svg {
      display: block;
    }
    .ring_menu_sector {
      fill: rgba(10, 28, 48, 0.92);
      stroke: rgba(90, 220, 255, 0.3);
      stroke-width: 1;
      cursor: pointer;
      transition: fill 0.08s ease-out, stroke 0.08s ease-out;
    }
    .ring_menu_sector:hover {
      fill: rgba(0, 178, 255, 0.88);
      stroke: rgba(190, 248, 255, 0.95);
    }
    .ring_menu_label {
      fill: #7fe3ff;
      font: 11px Menlo, Consolas, monospace;
      text-anchor: middle;
      dominant-baseline: central;
      pointer-events: none;
      user-select: none;
    }
    .ring_menu_sector:hover + .ring_menu_label {
      fill: #04121d; /* 高亮底上换深色字，保证对比度 */
    }
    .ring_menu_hint {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 74px;
      height: 74px;
      transform: translate(-50%, -50%);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      box-sizing: border-box;
      text-align: center;
      font-size: 11px;
      line-height: 1.35;
      color: #7fe3ff;
      text-shadow: 0 0 8px rgba(0, 190, 255, 0.55);
      word-break: break-all;
      pointer-events: none;
      user-select: none;
    }

    /* case 编号，浅色/深色下都要能看清 */
    .case_no {
      display: inline-block;
      margin-right: 6px;
      padding: 0 5px;
      border-radius: 4px;
      background-color: rgba(128, 128, 128, 0.28);
      font-family: Menlo, Consolas, monospace;
      font-weight: 600;
    }
    .rich_media_area_primary {
      /* 这里不能用 overflow-x: scroll：会让它变成滚动容器，导致 .demo_title 的 sticky 失效
         （它本身不垂直滚动，sticky 便没有可依附的滚动视口）。横向滚动交给文档自己处理 */
      overflow: visible;
    }
    .rich_media_content {
      /* 与 .rich_media_area_primary 同理：overflow:hidden 会让它变成不可滚动的滚动容器，
         case 标题的 sticky 便找不到可依附的滚动视口 */
      overflow: visible;
    }
    .rich_media_area_primary_inner {
      display: flex;
      gap: 10px;
    }
    .rich_media_wrp {
      /* sticky 标题的背景跟各列容器一致 */
      --case-title-bg: #fff;
      width: 450px;
      margin: 0 20px;
      padding: 0 16px;
    }
    @media (prefers-color-scheme: dark) {
      /* 与 dark.css 的 .article_dark 底色保持一致 */
      .rich_media_wrp.article_dark {
        --case-title-bg: #191919;
      }
    }
    @media screen and (min-width: 1024px) {
      .rich_media_area_primary_inner {
        max-width: none;
      }
    }

    .marker {
      /* margin-top: 66px; */
      position: absolute;
      padding-right: 16px;
      top: 0;
      right: 0;
      font-size: 14px;
      /* background-color: white; */
      z-index: 1;
      transform: translateX(100%);
    }
    .marker_line {
      display: none;
      align-items: center;
    }
    .marker_color {
      width: 20px;
      height: 16px;
      margin-right: 4px;
      background-color: black;
      border: 1px solid #757575;
    }
    .marker_line_separator {
      border-top: 1px solid #c8c8c8;
      margin-top: 10px;
      padding-top: 10px;
    }

    #validate {
      display: flex;
      align-items: center;
    }
    /* 校验结果：按钮上的数量角标 + hover 结果列表 */
    .validate_wrp {
      position: relative;
      display: inline-block;
    }
    .validate_badge {
      display: none;
      margin-left: 3px;
      padding: 0 4px;
      border-radius: 8px;
      background-color: #dc2626;
      color: #fff;
      font-size: 11px;
      line-height: 16px;
      font-weight: 600;
      height: 16px;
      min-width: 16px;
      text-align: center;
      box-sizing: border-box;
    }
    .validate_panel {
      display: none;
      position: absolute;
      top: 24px;
      /* 按钮在最右列，向左展开避免浮层超出视口右边 */
      right: 0;
      z-index: 20;
      width: 330px;
      max-height: 380px;
      overflow-y: auto;
      box-sizing: border-box;
      background-color: #fff;
      border: 1px solid #d5d5d5;
      border-radius: 6px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
      font-size: 12px;
      line-height: 1.45;
      color: #333;
    }
    .validate_wrp:hover .validate_panel { display: block; }
    .validate_item {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 6px 8px;
      border-bottom: 1px solid #f0f0f0;
      color: #333;
      text-decoration: none;
      cursor: pointer;
    }
    .validate_item:last-child { border-bottom: none; }
    .validate_item:hover { background-color: #eef5ff; }
    .validate_idx {
      flex: none;
      color: #999;
      font-family: Menlo, Consolas, monospace;
    }
    .validate_key {
      flex: none;
      color: #b91c1c;
      font-family: Menlo, Consolas, monospace;
    }
    .validate_text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .validate_empty {
      display: block;
      padding: 10px;
      color: #666;
    }
    .validate_flash {
      /* outline 画在元素外侧，会被 sticky 的相邻标题 / 标题栏背景盖住；
         inset 阴影绘制在元素自身背景之上，四边都不会被外部元素遮挡 */
      box-shadow: inset 0 0 0 2px #dc2626 !important;
      outline: none;
    }

    /* 常驻红点：绝对定位在列左侧 gutter，按纵向位置聚合 */
    .validate_dots {
      position: absolute;
      top: 0;
      left: 0;
      width: 0;
      height: 0;
      z-index: 2;
    }
    .validate_dot {
      position: absolute;
      left: 0;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background-color: #dc2626;
      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9);
      cursor: pointer;
    }
    .validate_dot:hover { transform: scale(1.3); }

    /* Light Mode 列默认隐藏，由页面左侧的常驻按钮切换。
       display:none 没法做过渡，所以收起时列本身保持原宽，用负 margin 把右侧两列拉过来，
       配合淡出与左移；列内不重排，也就不会抖动 */
    .column_light {
      visibility: visible;
      transition:
        margin-left 320ms cubic-bezier(.22, .61, .36, 1),
        opacity 240ms ease,
        transform 320ms cubic-bezier(.22, .61, .36, 1),
        visibility 0s;
    }
    .lm_hidden .column_light {
      /* 490px = .rich_media_wrp 的 450px + 左右各 20px margin，再加 flex 的 10px gap */
      margin-left: -500px;
      opacity: 0;
      transform: translateX(-16px);
      pointer-events: none;
      /* 等滑出动画结束再置 hidden，隐藏列里的链接才不会被 Tab 聚焦 */
      visibility: hidden;
      transition:
        margin-left 320ms cubic-bezier(.22, .61, .36, 1),
        opacity 240ms ease,
        transform 320ms cubic-bezier(.22, .61, .36, 1),
        visibility 0s 320ms;
    }
    @media (prefers-reduced-motion: reduce) {
      .column_light,
      .lm_hidden .column_light {
        transition: none;
      }
    }
    #original_wrp {
      box-shadow: inset 0 0 0 1px #ddd;
    }
    .side_toggle {
      position: fixed;
      left: 0;
      top: 50%;
      transform: translateY(-50%);
      /* 盖过 sticky 的 .demo_title(20) 与 marker */
      z-index: 30;
      writing-mode: vertical-rl;
      box-sizing: border-box;
      padding: 10px 5px;
      border: 1px solid #4b5563;
      border-left: none;
      border-radius: 0 6px 6px 0;
      background-color: #1f2937;
      box-shadow: 2px 2px 8px rgba(0, 0, 0, 0.22);
      color: #f9fafb;
      font: 12px/1 Menlo, Consolas, monospace;
      letter-spacing: 1px;
      cursor: pointer;
      user-select: none;
      transition: background-color 200ms ease, border-color 200ms ease;
    }
    .side_toggle:hover { background-color: #374151; }
    .side_toggle[aria-pressed="true"] {
      background-color: #2563eb;
      border-color: #1d4ed8;
    }
    .side_toggle:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: 2px;
    }
  </style>
</head>

<body class="zh_CN mm_appmsg discuss_tab appmsg_skin_default appmsg_style_default not_in_mm lm_hidden">
  <button id="toggle_light" class="side_toggle" type="button" aria-pressed="false" title="显示 Light Mode 列">显示 Light Mode</button>
  <div class="rich_media">
    <div class="rich_media_inner">
      <div class="rich_media_area_primary">
        <div class="rich_media_area_primary_inner">
          <div class="column column_light">
            <h2 class="demo_title"><span id="mode_name"></span> Mode <a id="switch_mode" href="javascript:;">切换</a></h2>
            <div id="original_wrp" class="rich_media_wrp">
              <div class="rich_media_content" id="light">
                <cases />
              </div>
            </div>
          </div>

          <div class="column">
            <h2 class="demo_title">
              <span id="dark_online_title">Dark Mode online</span>
              <a id="reset_online" href="javascript:;">重置</a>
            </h2>
            <div class="rich_media_wrp article_dark">
              <div class="rich_media_content" id="dark_online">
                <cases />
              </div>
            </div>
          </div>

          <div class="column">
            <h2 class="demo_title">
              <span id="dark_title">Dark Mode</span>
              <a id="reset" href="javascript:;">重置</a>
              <span class="validate_wrp">
                <a id="validate" href="javascript:;">校验结果<span id="validate_badge" class="validate_badge"></span></a>
                <span id="validate_panel" class="validate_panel"></span>
              </span>
            </h2>
            <div id="dark_marker" class="marker">
              <div class="marker_line">
                <span class="marker_color"></span>
                <span>DM 前景色：</span>
                <span></span>
              </div>
              <div class="marker_line">
                <span class="marker_color"></span>
                <span>DM 背景色：</span>
                <span></span>
              </div>
              <div class="marker_line">
                <span>有背景图</span>
              </div>
              <div class="marker_line">
                <span class="marker_color"></span>
                <span>补色：</span>
                <span></span>
              </div>
              <div class="marker_line">
                <span>DM 对比度：</span>
                <span></span>
              </div>
              <div class="marker_line marker_line_separator">
                <span class="marker_color"></span>
                <span>LM 前景色：</span>
                <span></span>
              </div>
              <div class="marker_line">
                <span class="marker_color"></span>
                <span>LM 背景色：</span>
                <span></span>
              </div>
              <div class="marker_line">
                <span>LM 对比度：</span>
                <span></span>
              </div>
            </div>
            <div id="validate_dots" class="validate_dots"></div>
            <div class="rich_media_wrp article_dark">
              <div class="rich_media_content" id="dark">
                <cases />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script type="text/javascript" src="../../dist/darkmode.js"></script>
  <!-- <script type="text/javascript" src="../../dist/darkmode.min.js"></script> -->
  <script type="text/javascript" src="./main.js"></script>
</body>
</html>