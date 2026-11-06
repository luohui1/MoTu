/*
 * 命令协议 v1 的 ArkTS 构造器（规范见 apps/harmony/native/命令协议.md；Windows 端遵守同一份协议）。
 * 判别键 cmd、字段 snake_case、坐标为 vp（逻辑像素），与引擎 C ABI 草案一致。
 * ArkTS 不允许无类型对象字面量，所以每种命令一个类，JSON.stringify 实例即得协议 JSON。
 * 依据：KeyCode https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-keycode
 */
import { KeyCode } from '@kit.InputKit';
import { RichRun } from './CanvasState';

export const MOD_SHIFT: number = 1;
export const MOD_CTRL: number = 2;
export const MOD_ALT: number = 4;
export const MOD_META: number = 8;

export const BTN_PRIMARY: number = 1;
export const BTN_SECONDARY: number = 2;
export const BTN_MIDDLE: number = 4;
export const BTN_ERASER: number = 8;

export class PointSample {
  x: number = 0;
  y: number = 0;
  pressure: number = 0.5;
  tilt_x: number = 0;
  tilt_y: number = 0;
  t_ms: number = 0;
}

export class PointerCmd {
  cmd: string = 'pointer';
  phase: string = 'move';
  id: number = 0;
  tool: string = 'unknown';
  x: number = 0;
  y: number = 0;
  pressure: number = 0.5;
  tilt_x: number = 0;
  tilt_y: number = 0;
  t_ms: number = 0;
  buttons: number = BTN_PRIMARY;
  mods: number = 0;
  /** 接触面积 [0,1]，掌压拒绝用（可选） */
  size: number = 0;
  coalesced: PointSample[] = [];
  predicted: PointSample[] = [];
}

class CmdOnly {
  cmd: string;

  constructor(cmd: string) {
    this.cmd = cmd;
  }
}

class KeyCmd {
  cmd: string = 'key';
  phase: string = 'down';
  key: string = '';
  code: string = '';
  mods: number = 0;
  repeat: boolean = false;
}

class WheelCmd {
  cmd: string = 'wheel';
  x: number = 0;
  y: number = 0;
  dx: number = 0;
  dy: number = 0;
  mods: number = 0;
  t_ms: number = 0;
}

class GestureCmd {
  cmd: string = 'gesture';
  kind: string = 'pinch';
  phase: string = 'update';
  cx: number = 0;
  cy: number = 0;
  scale: number = 1;
  dx: number = 0;
  dy: number = 0;
}

class ToolCmd {
  cmd: string = 'set_tool';
  tool: string = 'pen';
  eraser: string = 'stroke';
}

/** 橡皮模式：point 精准擦（方块擦头）/ lasso 圈擦 / stroke 整笔擦；size = 擦头边长（屏幕 vp） */
class EraserCmd {
  cmd: string = 'set_eraser';
  mode: string = 'point';
  size: number = 24;
  /** 仅擦荧光笔 */
  hl_only: boolean = false;
}

/** 套索形状：free 自由 / rect 矩形 */
class LassoModeCmd {
  cmd: string = 'set_lasso';
  mode: string = 'free';
}

/** 套索选中后的操作：copy / delete / color / width / scale / attach */
class LassoOpCmd {
  cmd: string = 'lasso_op';
  op: string = '';
  color: string = '';
  factor: number = 1;
}

/** 笔迹选项：荧光笔置底 / 压感灵敏度 0–100 / 荧光笔直线绘制 */
class InkOptionsCmd {
  cmd: string = 'set_ink_options';
  hl_below: boolean = true;
  sensitivity: number = 50;
  hl_straight: boolean = false;
}

class BrushCmd {
  cmd: string = 'set_brush';
  brush: string = 'pen';
  color: string = '#2C2F36';
  width: number = 2;
}

class ViewModeCmd {
  cmd: string = 'set_view_mode';
  mode: string = 'map';
}

class AddChildCmd {
  cmd: string = 'add_child';
  parent: string = '$selection';
  title: string = '';
}

class AddSiblingCmd {
  cmd: string = 'add_sibling';
  node: string = '$selection';
  title: string = '';
}

class SetTitleCmd {
  cmd: string = 'set_title';
  node: string = '';
  title: string = '';
}

class MoveNodeCmd {
  cmd: string = 'move_node';
  node: string = '';
  new_parent: string = '';
  index: number = -1;
}

class SetCollapsedCmd {
  cmd: string = 'set_collapsed';
  node: string = '';
  collapsed: boolean = false;
}

class NodeCmd {
  cmd: string;
  node: string;

  constructor(cmd: string, node: string) {
    this.cmd = cmd;
    this.node = node;
  }
}

class NewNoteCmd {
  cmd: string = 'new_note';
  kind: string = 'map';
  title: string = '';
}

class SwitchCmd {
  cmd: string;
  on: boolean;

  constructor(cmd: string, on: boolean) {
    this.cmd = cmd;
    this.on = on;
  }
}

class PaperCmd {
  cmd: string = 'set_paper';
  id: string = 'blank';
}

class FitBranchCmd {
  cmd: string = 'fit_branch';
  /** 视图左侧被大纲栏盖住的宽度（逻辑像素） */
  left: number = 0;
}

class MinimapInsetCmd {
  cmd: string = 'set_minimap_inset';
  right: number = 0;
  bottom: number = 0;
}

class DebugFillCmd {
  cmd: string = 'debug_fill';
  cards: number = 1000;
  links: number = 1500;
}

class FitCmd {
  cmd: string = 'fit';
  width: number = 0;
  height: number = 0;
}

// —— 卡片画布（文档/05-导图交互设计.md；未给的可选字段 JSON.stringify 时省略，引擎保持原值）——

class AddCardCmd {
  cmd: string = 'add_card';
  title: string = '';
}

class SetCardCmd {
  cmd: string = 'set_card';
  node: string = '$selection';
  color?: string;
  title?: string;
  body?: string;
  /** capsule | card | toggle */
  density?: string;
  /** 公式 LaTeX（空串 = 去掉公式）、图键、显示尺寸（逻辑像素） */
  formula?: string;
  formula_key?: string;
  formula_w?: number;
  formula_h?: number;
  /** 图片：笔记目录 images/ 里的文件名（空串 = 去掉图片）、显示尺寸（逻辑像素） */
  image?: string;
  image_w?: number;
  image_h?: number;
  /** 标题字号（逻辑像素，15 = 默认） */
  font_size?: number;
  /** 正文富文本（文字样式段 + 行内公式）；引擎同时更新纯文字 body */
  rich?: RichRun[];
  /** 标题颜色 "#RRGGBB"（空串 = 默认）、字体族（空串 = 默认）、加粗 */
  title_color?: string;
  title_font?: string;
  title_bold?: boolean;
  /** 手写面板实时更新：同一张卡片连续的 live 只算一步撤销 */
  live?: boolean;
  /** 07 M5 样式：形状 / 填充 / 边框 / 进线（虚线、粗细） */
  shape?: string;
  fill?: string;
  border?: number;
  line_dash?: boolean;
  line_w?: number;
  /** 手写编辑的光标：title / body + 位置（UTF-16，公式算 1） */
  caret_part?: string;
  caret?: number;
}

class SetTextSelCmd {
  cmd: string = 'set_text_sel';
  node: string = '';
  part: string = 'body';
  start: number = -1;
  end: number = -1;
}

class SetCaretCmd {
  cmd: string = 'set_caret';
  node: string = '';
  part: string = 'body';
  index: number = -1;
}

class FontFamiliesCmd {
  cmd: string = 'font_families';
}

class ZoomAtCmd {
  cmd: string = 'zoom_at';
  x: number = 0;
  y: number = 0;
  factor: number = 1;
}

class PanByCmd {
  cmd: string = 'pan_by';
  dx: number = 0;
  dy: number = 0;
}

class CardStyleCmd {
  cmd: string = 'card_style';
  op: string = '';
  value: string | number | boolean = '';
}

class GetCardCmd {
  cmd: string = 'get_card';
  node: string = '';
}

class FocusEditCmd {
  cmd: string = 'focus';
  node: string = '';
  zoom: number = 1;
  x: number = 0;
  y: number = 0;
}

class LinkCardsCmd {
  cmd: string = 'link_cards';
  from: string = '';
  to: string = '';
}

class SetLinkCmd {
  cmd: string = 'set_link';
  link: string = '';
  /** tree | rel | toggle */
  kind?: string;
  /** none | to | both | cycle */
  arrow?: string;
  label?: string;
}

class LinkCmd {
  cmd: string;
  link: string;

  constructor(cmd: string, link: string) {
    this.cmd = cmd;
    this.link = link;
  }
}

class AlignCmd {
  cmd: string = 'align';
  mode: string = 'left';
}

class SetFrameCmd {
  cmd: string = 'set_frame';
  frame: string = '';
  title?: string;
  color?: string;
}

class FrameCmd {
  cmd: string;
  frame: string;

  constructor(cmd: string, frame: string) {
    this.cmd = cmd;
    this.frame = frame;
  }
}

export class EngineCommands {
  static pointer(c: PointerCmd): string {
    return JSON.stringify(c);
  }

  static undo(): string {
    return JSON.stringify(new CmdOnly('undo'));
  }

  static redo(): string {
    return JSON.stringify(new CmdOnly('redo'));
  }

  static key(phase: string, key: string, code: string, mods: number, repeat: boolean): string {
    const c: KeyCmd = new KeyCmd();
    c.phase = phase;
    c.key = key;
    c.code = code;
    c.mods = mods;
    c.repeat = repeat;
    return JSON.stringify(c);
  }

  static wheel(x: number, y: number, dx: number, dy: number, mods: number, tMs: number): string {
    const c: WheelCmd = new WheelCmd();
    c.x = x;
    c.y = y;
    c.dx = dx;
    c.dy = dy;
    c.mods = mods;
    c.t_ms = tMs;
    return JSON.stringify(c);
  }

  static gesture(kind: string, phase: string, cx: number, cy: number, scale: number, dx: number, dy: number): string {
    const c: GestureCmd = new GestureCmd();
    c.kind = kind;
    c.phase = phase;
    c.cx = cx;
    c.cy = cy;
    c.scale = scale;
    c.dx = dx;
    c.dy = dy;
    return JSON.stringify(c);
  }

  static setTool(tool: string): string {
    const c: ToolCmd = new ToolCmd();
    c.tool = tool;
    return JSON.stringify(c);
  }

  static setEraser(mode: string, size: number, hlOnly: boolean = false): string {
    const c: EraserCmd = new EraserCmd();
    c.mode = mode;
    c.size = size;
    c.hl_only = hlOnly;
    return JSON.stringify(c);
  }

  static setLasso(mode: string): string {
    const c: LassoModeCmd = new LassoModeCmd();
    c.mode = mode;
    return JSON.stringify(c);
  }

  static lassoOp(op: string, color: string = '', factor: number = 1): string {
    const c: LassoOpCmd = new LassoOpCmd();
    c.op = op;
    c.color = color;
    c.factor = factor;
    return JSON.stringify(c);
  }

  static setInkOptions(hlBelow: boolean, sensitivity: number = 50, hlStraight: boolean = false): string {
    const c: InkOptionsCmd = new InkOptionsCmd();
    c.hl_below = hlBelow;
    c.sensitivity = sensitivity;
    c.hl_straight = hlStraight;
    return JSON.stringify(c);
  }

  /** PenDock 的 BrushKind（fountain/ballpoint/pencil/highlighter）→ 引擎 brush 名 */
  static setBrush(kind: string, color: string, width: number): string {
    const c: BrushCmd = new BrushCmd();
    c.brush = kind === 'fountain' ? 'pen' : kind;
    c.color = color;
    c.width = width;
    return JSON.stringify(c);
  }

  static setViewMode(mode: string): string {
    const c: ViewModeCmd = new ViewModeCmd();
    c.mode = mode;
    return JSON.stringify(c);
  }

  static addChild(parent: string, title: string): string {
    const c: AddChildCmd = new AddChildCmd();
    c.parent = parent;
    c.title = title;
    return JSON.stringify(c);
  }

  static addSibling(node: string, title: string): string {
    const c: AddSiblingCmd = new AddSiblingCmd();
    c.node = node;
    c.title = title;
    return JSON.stringify(c);
  }

  static setTitle(node: string, title: string): string {
    const c: SetTitleCmd = new SetTitleCmd();
    c.node = node;
    c.title = title;
    return JSON.stringify(c);
  }

  static moveNode(node: string, newParent: string, index: number): string {
    const c: MoveNodeCmd = new MoveNodeCmd();
    c.node = node;
    c.new_parent = newParent;
    c.index = index;
    return JSON.stringify(c);
  }

  static setCollapsed(node: string, collapsed: boolean): string {
    const c: SetCollapsedCmd = new SetCollapsedCmd();
    c.node = node;
    c.collapsed = collapsed;
    return JSON.stringify(c);
  }

  static toggleCollapsed(node: string): string {
    return JSON.stringify(new NodeCmd('toggle_collapsed', node));
  }

  static deleteNode(node: string): string {
    return JSON.stringify(new NodeCmd('delete_node', node));
  }

  static select(node: string): string {
    return JSON.stringify(new NodeCmd('select', node));
  }

  /** 提议命令：新建富文本 / 手写 / 画布笔记（协议第 3 节"提议新增"） */
  static newNote(kind: string, title: string): string {
    const c: NewNoteCmd = new NewNoteCmd();
    c.kind = kind;
    c.title = title;
    return JSON.stringify(c);
  }

  /** 提议命令：手写纸张（id 为 素材/纸张/ 的文件名去掉 -light/-dark.svg） */
  static setPaper(id: string): string {
    const c: PaperCmd = new PaperCmd();
    c.id = id;
    return JSON.stringify(c);
  }

  /** 提议命令：视口居中到节点（默认当前选中） */
  static focus(node: string): string {
    return JSON.stringify(new NodeCmd('focus', node));
  }

  /** 提议命令：聚焦模式（当前分支之外 20% 透明） */
  static setFocusMode(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_focus_mode', on));
  }

  /** 手指也能书写（只在 C 层输入判定里生效，不进引擎） */
  static setFingerInk(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_finger_ink', on));
  }

  /** 提议命令：缩略图开关 */
  static setMinimap(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_minimap', on));
  }

  /** 缩略图避开笔栏：右侧 / 底部让出的宽度（逻辑像素） */
  static setMinimapInset(right: number, bottom: number): string {
    const c: MinimapInsetCmd = new MinimapInsetCmd();
    c.right = right;
    c.bottom = bottom;
    return JSON.stringify(c);
  }

  /** 调试：性能基线（文档/06 D6）清空后铺 cards 张卡片 + links 条线 */
  static debugFill(cards: number, links: number): string {
    const c: DebugFillCmd = new DebugFillCmd();
    c.cards = cards;
    c.links = links;
    return JSON.stringify(c);
  }

  /** 大纲（文档/06 D4）：按层级线排成的树 {"ok","roots":[{id,title,children}]} */
  static getOutline(): string {
    return JSON.stringify(new CmdOnly('get_outline'));
  }

  /** 聚焦分支（文档/06 D3）：视图放下选中卡片和它看得见的全部下游 */
  static fitBranch(left: number = 0): string {
    const c: FitBranchCmd = new FitBranchCmd();
    c.left = left;
    return JSON.stringify(c);
  }

  static fit(width: number, height: number): string {
    const c: FitCmd = new FitCmd();
    c.width = width;
    c.height = height;
    return JSON.stringify(c);
  }

  // ---------------- 卡片画布 ----------------

  /** 在视口中央新建卡片并选中 */
  static addCard(title: string): string {
    const c: AddCardCmd = new AddCardCmd();
    c.title = title;
    return JSON.stringify(c);
  }

  static setCardColor(node: string, color: string): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.color = color;
    return JSON.stringify(c);
  }

  static setCardBody(node: string, body: string): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.body = body;
    return JSON.stringify(c);
  }

  /** 卡片公式：图先用 setImage(key) 交给引擎；tex 空串 = 去掉公式 */
  static setCardFormula(node: string, tex: string, key: string, w: number, h: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.formula = tex;
    c.formula_key = key;
    c.formula_w = Math.round(w * 100) / 100;
    c.formula_h = Math.round(h * 100) / 100;
    return JSON.stringify(c);
  }

  /** 卡片图片（文档/06 D1）：像素先用 setImage('img:<文件名>') 交给引擎（不交也行，引擎会在 images_needed 里要）；file 空串 = 去掉 */
  static setCardImage(node: string, file: string, w: number, h: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.image = file;
    c.image_w = Math.round(w * 10) / 10;
    c.image_h = Math.round(h * 10) / 10;
    return JSON.stringify(c);
  }

  /** 工具栏“连线”：from 连到 to（默认层级线，成环 / 已有上游时引擎自动改关系线） */
  static linkCards(from: string, to: string): string {
    const c: LinkCardsCmd = new LinkCardsCmd();
    c.from = from;
    c.to = to;
    return JSON.stringify(c);
  }

  /** 卡片正文富文本：行内公式的图先用 setImage(key) 交给引擎（不交也行，引擎会在 images_needed 里要） */
  static setCardRich(node: string, runs: RichRun[]): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.rich = runs;
    return JSON.stringify(c);
  }

  /** 手写面板实时改卡片：标题（undefined = 不动）+ 正文；一次编辑里连续发只算一步撤销 */
  static setCardLive(node: string, title: string | undefined, runs: RichRun[], caretPart: string, caret: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.title = title;
    c.rich = runs;
    c.live = true;
    c.caret_part = caretPart;
    c.caret = caret;
    return JSON.stringify(c);
  }

  /** 手写编辑的选区（引擎画高亮）；start < 0 = 取消 */
  static setTextSel(node: string, part: string, start: number, end: number): string {
    const c: SetTextSelCmd = new SetTextSelCmd();
    c.node = node;
    c.part = part;
    c.start = start;
    c.end = end;
    return JSON.stringify(c);
  }

  /** 手写编辑时卡片上的光标；index < 0 = 收起 */
  static setCaret(node: string, part: string, index: number): string {
    const c: SetCaretCmd = new SetCaretCmd();
    c.node = node;
    c.part = part;
    c.index = index;
    return JSON.stringify(c);
  }

  /** 就地编辑交回：标题 + 标题样式 + 正文一次发（一步撤销） */
  static setCardText(node: string, title: string, size: number, color: string, font: string, bold: boolean,
    runs: RichRun[]): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.title = title;
    c.font_size = size;
    c.title_color = color;
    c.title_font = font;
    c.title_bold = bold;
    c.rich = runs;
    return JSON.stringify(c);
  }

  /** 以视图点 (x, y) 为中心缩放 factor 倍 */
  static zoomAt(x: number, y: number, factor: number): string {
    const c: ZoomAtCmd = new ZoomAtCmd();
    c.x = x;
    c.y = y;
    c.factor = factor;
    return JSON.stringify(c);
  }

  /** 平移视图（逻辑像素） */
  static panBy(dx: number, dy: number): string {
    const c: PanByCmd = new PanByCmd();
    c.dx = dx;
    c.dy = dy;
    return JSON.stringify(c);
  }

  /** 选中卡片的全部文字样式（工具栏“开始”，没在编辑时）：size（+1 / -1）| color | font | bold / italic / underline */
  static cardStyle(op: string, value: string | number | boolean): string {
    const c: CardStyleCmd = new CardStyleCmd();
    c.op = op;
    c.value = value;
    return JSON.stringify(c);
  }

  /** 取卡片的标题、标题样式、正文 → CardInfo */
  static getCard(node: string): string {
    const c: GetCardCmd = new GetCardCmd();
    c.node = node;
    return JSON.stringify(c);
  }

  /** 编辑前：画布缩放到 zoom，卡片左上角放到视图 (x, y) */
  static focusEdit(node: string, zoom: number, x: number, y: number): string {
    const c: FocusEditCmd = new FocusEditCmd();
    c.node = node;
    c.zoom = zoom;
    c.x = x;
    c.y = y;
    return JSON.stringify(c);
  }

  /** 卡片标题样式：只发要改的项 */
  static setCardTitleStyle(node: string, color?: string, font?: string, bold?: boolean): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.title_color = color;
    c.title_font = font;
    c.title_bold = bold;
    return JSON.stringify(c);
  }

  /** 系统字体配置里的字体族名 → {"ok":true,"families":[...]} */
  static fontFamilies(): string {
    return JSON.stringify(new FontFamiliesCmd());
  }

  static setCardFontSize(node: string, size: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.font_size = size;
    return JSON.stringify(c);
  }

  /** 07 M5 样式面板：形状（'' | rect | pill | ellipse | underline | none） */
  static setCardShape(node: string, shape: string): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.shape = shape;
    return JSON.stringify(c);
  }

  /** 填充：'' 浅色 | none | solid */
  static setCardFill(node: string, fill: string): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.fill = fill;
    return JSON.stringify(c);
  }

  /** 边框：-1 默认 1px | 0 | 1 | 2 */
  static setCardBorder(node: string, border: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.border = border;
    return JSON.stringify(c);
  }

  /** 进线（连到上游的层级线）：虚线 / 粗细（undefined = 不改） */
  static setCardLine(node: string, dash?: boolean, width?: number): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.line_dash = dash;
    c.line_w = width;
    return JSON.stringify(c);
  }

  static toggleDensity(node: string): string {
    const c: SetCardCmd = new SetCardCmd();
    c.node = node;
    c.density = 'toggle';
    return JSON.stringify(c);
  }

  static copySelection(): string {
    return JSON.stringify(new CmdOnly('copy_selection'));
  }

  static deleteSelection(): string {
    return JSON.stringify(new CmdOnly('delete_selection'));
  }

  /** 层级 ↔ 关系 */
  static toggleLinkKind(link: string): string {
    const c: SetLinkCmd = new SetLinkCmd();
    c.link = link;
    c.kind = 'toggle';
    return JSON.stringify(c);
  }

  /** tree | rel（改成层级线违反规则时引擎不改，状态 toast 给原因） */
  static setLinkKind(link: string, kind: string): string {
    const c: SetLinkCmd = new SetLinkCmd();
    c.link = link;
    c.kind = kind;
    return JSON.stringify(c);
  }

  /** none | to | both */
  static setArrow(link: string, arrow: string): string {
    const c: SetLinkCmd = new SetLinkCmd();
    c.link = link;
    c.arrow = arrow;
    return JSON.stringify(c);
  }

  /** 拖卡片时带上层级下游 */
  static setDownstream(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_downstream', on));
  }

  /** 无 → 单向 → 双向 → 无 */
  static cycleArrow(link: string): string {
    const c: SetLinkCmd = new SetLinkCmd();
    c.link = link;
    c.arrow = 'cycle';
    return JSON.stringify(c);
  }

  static setLinkLabel(link: string, label: string): string {
    const c: SetLinkCmd = new SetLinkCmd();
    c.link = link;
    c.label = label;
    return JSON.stringify(c);
  }

  static deleteLink(link: string): string {
    return JSON.stringify(new LinkCmd('delete_link', link));
  }

  /** left / hcenter / right / top / vcenter / bottom / hdist / vdist / samew（至少两张卡片） */
  static align(mode: string): string {
    const c: AlignCmd = new AlignCmd();
    c.mode = mode;
    return JSON.stringify(c);
  }

  /** 整理：选中的卡片（没选中就是全部）排成向右逻辑图 */
  static tidy(): string {
    return JSON.stringify(new CmdOnly('tidy'));
  }

  /** 新建容器：框住选中的卡片，没选中就放在视口中央 */
  static addFrame(): string {
    return JSON.stringify(new CmdOnly('add_frame'));
  }

  static setFrameTitle(frame: string, title: string): string {
    const c: SetFrameCmd = new SetFrameCmd();
    c.frame = frame;
    c.title = title;
    return JSON.stringify(c);
  }

  static setFrameColor(frame: string, color: string): string {
    const c: SetFrameCmd = new SetFrameCmd();
    c.frame = frame;
    c.color = color;
    return JSON.stringify(c);
  }

  /** 解散：去掉容器，卡片留在原处 */
  static dissolveFrame(frame: string): string {
    return JSON.stringify(new FrameCmd('dissolve_frame', frame));
  }

  /** 删除容器连同里面的卡片 */
  static deleteFrame(frame: string): string {
    return JSON.stringify(new FrameCmd('delete_frame', frame));
  }

  static setGrid(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_grid', on));
  }

  /** 批注层（空白处的自由笔迹）显示 / 隐藏 */
  static setAnnotations(on: boolean): string {
    return JSON.stringify(new SwitchCmd('set_annotations', on));
  }

  /** 引擎返回 {"ok":false,...} 时为 false；空串（桥接层出错）也算失败 */
  static ok(result: string): boolean {
    return result.indexOf('"ok":true') >= 0 || result.indexOf('"ok": true') >= 0;
  }

  /** ArkUI KeyCode → W3C KeyboardEvent.key（协议 2.2）；不认识的键返回空串（不下发） */
  static keyName(code: number, shift: boolean): string {
    if (code >= KeyCode.KEYCODE_A && code <= KeyCode.KEYCODE_Z) {
      const ch: string = String.fromCharCode(97 + code - KeyCode.KEYCODE_A);
      return shift ? ch.toUpperCase() : ch;
    }
    if (code >= KeyCode.KEYCODE_0 && code <= KeyCode.KEYCODE_9) {
      return String.fromCharCode(48 + code - KeyCode.KEYCODE_0);
    }
    switch (code) {
      case KeyCode.KEYCODE_ENTER:
      case KeyCode.KEYCODE_NUMPAD_ENTER:
        return 'Enter';
      case KeyCode.KEYCODE_TAB:
        return 'Tab';
      case KeyCode.KEYCODE_SPACE:
        return ' ';
      case KeyCode.KEYCODE_DEL:
        return 'Backspace';
      case KeyCode.KEYCODE_FORWARD_DEL:
        return 'Delete';
      case KeyCode.KEYCODE_ESCAPE:
        return 'Escape';
      case KeyCode.KEYCODE_DPAD_LEFT:
        return 'ArrowLeft';
      case KeyCode.KEYCODE_DPAD_RIGHT:
        return 'ArrowRight';
      case KeyCode.KEYCODE_DPAD_UP:
        return 'ArrowUp';
      case KeyCode.KEYCODE_DPAD_DOWN:
        return 'ArrowDown';
      case KeyCode.KEYCODE_MOVE_HOME:
        return 'Home';
      case KeyCode.KEYCODE_MOVE_END:
        return 'End';
      case KeyCode.KEYCODE_PAGE_UP:
        return 'PageUp';
      case KeyCode.KEYCODE_PAGE_DOWN:
        return 'PageDown';
      case KeyCode.KEYCODE_F2:
        return 'F2';
      default:
        return '';
    }
  }
}
