/*
 * 卡片画布的引擎状态（原生层每画完一帧随 state 事件发来，字段见 native/命令协议.md 6.1 与 card_canvas.cpp stateJson）。
 * ArkTS 不允许无类型对象字面量，JSON.parse 的结果按这些类取字段。
 */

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
  body: string = '';
  link_kind: string = '';
  arrow: string = '';
  label: string = '';
  frame_title: string = '';
  /** 卡片公式 LaTeX（空 = 没有） */
  formula: string = '';
  /** 卡片标题字号（默认 15） */
  font_size: number = 15;
}

/** 还没拿到图的公式：外壳渲染后 setImage */
export class NeededImage {
  key: string = '';
  tex: string = '';
}

/** edit_req / toast：rev 变了才处理 */
export class RevItem {
  id: string = '';
  /** edit_req：点中卡片的哪一块 —— title / body / formula */
  part: string = '';
  text: string = '';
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

export class CanvasState {
  sel_rev: number = 0;
  sel?: SelInfo;
  nodes?: NodeRectInfo[];
  images_needed?: NeededImage[];
  edit_req?: RevItem;
  toast?: RevItem;
  grid: boolean = true;
  /** 拖卡片时带上层级下游 */
  downstream: boolean = false;
  dragging: boolean = false;
  annotations: boolean = true;
  can_undo: boolean = false;
  can_redo: boolean = false;
}
