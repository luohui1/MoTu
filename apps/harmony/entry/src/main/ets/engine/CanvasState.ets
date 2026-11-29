/*
 * 卡片画布的引擎状态（原生层每画完一帧随 state 事件发来，字段见 native/命令协议.md 6.1 与 card_canvas.cpp stateJson）。
 * ArkTS 不允许无类型对象字面量，JSON.parse 的结果按这些类取字段。
 */

/** 卡片正文富文本的一段（字段见 card_canvas.cpp runsJson）：带样式的文字，或一条行内公式 */
export class RichRun {
  /** text | math */
  t: string = 'text';
  /** 文字 */
  s?: string;
  /** 公式 LaTeX、图键、15 号字下的显示尺寸（逻辑像素） */
  tex?: string;
  key?: string;
  w?: number;
  h?: number;
  /** 字号（逻辑像素），没有 = 正文默认 13 */
  size?: number;
  /** "#RRGGBB"，没有 = 主题文字色 */
  color?: string;
  /** 字体族，没有 = 系统默认 */
  font?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

/** get_card 的回复：就地编辑打开时用 */
export class CardInfo {
  ok: boolean = false;
  id: string = '';
  title: string = '';
  color: string = '';
  font_size: number = 15;
  title_color: string = '';
  title_font: string = '';
  title_bold: boolean = false;
  rich: RichRun[] = [];
}

/** 当前选中 */
export class SelInfo {
  /** none | card | cards | link | frame */
  kind: string = 'none';
  count: number = 0;
  /** 视图逻辑坐标：卡片 / 容器为包围框，连线为曲线中点（宽高 0） */
  rect: number[] = [];
  id: string = '';
  color: string = '';
  density: string = 'card';
  collapsed: boolean = false;
  has_children: boolean = false;
  has_parent?: boolean;
  body: string = '';
  link_kind: string = '';
  arrow: string = '';
  label: string = '';
  frame_title: string = '';
  /** 卡片公式 LaTeX（空 = 没有） */
  formula: string = '';
  /** 卡片图片：笔记目录 images/ 里的文件名（空 = 没有） */
  image?: string;
  /** 卡片标题字号（默认 15） */
  font_size: number = 15;
  /** 卡片正文（富文本段；纯文字正文为一段） */
  rich: RichRun[] = [];
  /** 标题颜色 "#RRGGBB"（空 = 默认）、字体族（空 = 默认）、加粗 */
  title_color: string = '';
  title_font: string = '';
  title_bold: boolean = false;
  /** 07 M5 样式：形状（'' 圆角矩形 | rect | pill | ellipse | underline | none）、填充（'' 浅色 | none | solid）、
   *  边框（-1 默认 1px | 0 | 1 | 2）、进线虚线、进线粗细（0 = 默认 2） */
  shape?: string;
  fill?: string;
  border?: number;
  line_dash?: boolean;
  line_w?: number;
}

/** 还没拿到图的公式：外壳渲染后 setImage */
export class NeededImage {
  key: string = '';
  /** 公式：LaTeX（外壳渲染） */
  tex?: string;
  /** 图片：笔记目录 images/ 里的文件名（外壳读文件解码） */
  file?: string;
}

/** edit_req / toast：rev 变了才处理 */
export class RevItem {
  id: string = '';
  /** edit_req：点中卡片的哪一块 —— title / body / formula */
  part: string = '';
  /** edit_req：点中的字位（UTF-16，公式算 1；-1 = 不知道） */
  index?: number;
  /** edit_req：点中了正文里的公式 —— 它的位置（-1 = 没点中公式） */
  math?: number;
  text: string = '';
  rev: number = 0;
  /** 本次编辑请求是否由新建空白卡片触发（仅选中，不强弹手写板） */
  fresh?: boolean;
}

/** text_sel：手写编辑时在卡片文字上拖出来的选区（rev 变了才处理；start == end = 只挪了光标） */
export class TextSelInfo {
  id: string = '';
  part: string = 'body';
  start: number = -1;
  end: number = -1;
  rev: number = 0;
}

/** nodes[]：卡片（rect 为卡片框）与容器（id 为 "frame:<id>"，rect 为标题栏），视图逻辑坐标 */
export class NodeRectInfo {
  id: string = '';
  title: string = '';
  rect: number[] = [];
  /** 卡片标题行（含上下内边距）的高度；标题编辑框只盖这一条 */
  title_h: number = 0;
}

/** 引擎状态里的视口：平移 + 缩放（缩放在 viewport.zoom，不在顶层） */
export class ViewportInfo {
  pan_x: number = 0;
  pan_y: number = 0;
  zoom: number = 1;
}

export class CanvasState {
  sel_rev: number = 0;
  /** 画布视口（就地编辑框按 viewport.zoom 缩放，盖在卡片上）。用 zoomOf() 读 */
  viewport?: ViewportInfo;
  sel?: SelInfo;
  nodes?: NodeRectInfo[];
  images_needed?: NeededImage[];
  edit_req?: RevItem;
  text_sel?: TextSelInfo;
  toast?: RevItem;
  grid: boolean = true;
  /** 右下角缩略图是否显示 */
  minimap?: boolean;
  /** 拖卡片时带上层级下游 */
  downstream: boolean = false;
  dragging: boolean = false;
  annotations: boolean = true;
  can_undo: boolean = false;
  can_redo: boolean = false;
}

/** 画布缩放倍数；状态里没有（旧引擎 / 还没渲染）时返回 0，调用方自行兜底 */
export function zoomOf(st: CanvasState | undefined): number {
  if (st === undefined || st.viewport === undefined || st.viewport === null) {
    return 0;
  }
  const z: number = Number(st.viewport.zoom);
  return Number.isFinite(z) && z > 0 ? z : 0;
}
