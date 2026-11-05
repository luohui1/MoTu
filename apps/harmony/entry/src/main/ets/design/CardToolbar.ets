/*
 * 笔记工具栏：学 Word 的“选项卡 + 工具栏”，贴在标题栏下面，不弹窗口（用户：尽量不要拉出来窗口，做渐进式）。
 *   上一行：选择 / 笔 · 选项卡“开始 / 插入 /（卡片 | 多选 | 连线 | 容器，随选中出现）/ 视图” · 撤销 / 重做；
 *   下一行：当前选项卡的按钮，全部直接摆在栏里（放不下时左右滑）：
 *     开始：改谁（选中的字 / 整张卡片）· 字号 − / + · 粗体 / 斜体 / 下划线 · 一排文字颜色 · 字体；
 *     插入：卡片 / 下游 / 同级 / 容器 / 连线 · 手写 / 公式；
 *     卡片：一排卡片颜色 · 胶囊 / 折叠下游 · 复制 / 删除；多选：对齐 / 等距 / 等宽 · 复制 / 删除；
 *     连线：层级线 / 关系线 · 无箭头 / 单向 / 双向 · 标签 · 删除；容器：一排颜色 · 重命名 / 解散 · 删除；
 *     绘图：一排 8 种笔（钢笔 / 圆珠笔 / 铅笔 / 荧光笔 / 针管笔 / 毛笔 / 书法笔 / 马克笔）· 橡皮 / 套索 ·
 *           当前笔的粗细（− 档位 + 与三个常用档）· 一排颜色 · 压感（学 Word 的“绘图”选项卡，取代画布底部浮着的笔刷条）；
 *     视图：整理 / 适应全图 · 网格吸附 / 带下游 / 批注 · 导出。
 *   渐进式：选中文字 / 点中公式 / 打开手写面板 → 自动切到“开始”；选中连线 / 容器 / 多张卡片 → 自动切到对应选项卡；
 *   点“笔” → 自动切到“绘图”。
 * 按钮是系统 Button + SymbolGlyph + Text。
 */
import { SelInfo, RichRun } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { MapTool } from './MapToolbar';
import { Colors, Radius } from './Tokens';
import { ColorChoice, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';
import { AppModel } from '../model/AppModel';
import { AppActions } from '../model/AppActions';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASSO } from './PenDock';
import {
  DRAW_COLORS, DRAW_HIGHLIGHT_COLORS, levelToWidth, PenGroup, penSpec, PenSpec, quickLevels, widthToLevel
} from './PenCatalog';

class CardColor {
  name: string;
  hex: string;

  constructor(name: string, hex: string) {
    this.name = name;
    this.hex = hex;
  }
}

/** 卡片 / 容器色（与引擎主题 branch 色同一套） */
const CARD_COLORS: CardColor[] = [new CardColor('sky', '#3B82F6'), new CardColor('rose', '#F0586A'),
  new CardColor('amber', '#F59E0B'), new CardColor('lemon', '#EAC54F'), new CardColor('mint', '#2DB47C'),
  new CardColor('teal', '#14B8A6'), new CardColor('violet', '#8B5CF6'), new CardColor('pink', '#EC4899')];

class AlignItem {
  mode: string;
  label: string;
  icon: Resource;

  constructor(mode: string, label: string, icon: Resource) {
    this.mode = mode;
    this.label = label;
    this.icon = icon;
  }
}

/** 多选：左 / 水平居中 / 右 / 上 / 垂直居中 / 下 / 横向等距 / 纵向等距 / 等宽 */
const ALIGN_ITEMS: AlignItem[] = [
  new AlignItem('left', '左对齐', $r('sys.symbol.align_left')),
  new AlignItem('hcenter', '居中', $r('sys.symbol.align_center')),
  new AlignItem('right', '右对齐', $r('sys.symbol.align_right')),
  new AlignItem('top', '顶对齐', $r('sys.symbol.align_top')),
  new AlignItem('vcenter', '中线', $r('sys.symbol.align_middle')),
  new AlignItem('bottom', '底对齐', $r('sys.symbol.align_bottom')),
  new AlignItem('hdist', '横等距', $r('sys.symbol.dot_grid_2x1')),
  new AlignItem('vdist', '纵等距', $r('sys.symbol.dot_grid_1x2')),
  new AlignItem('samew', '等宽', $r('sys.symbol.adapt_window_width'))
];

const TAB_HOME: string = 'home';
const TAB_INSERT: string = 'insert';
const TAB_CTX: string = 'ctx';
const TAB_VIEW: string = 'view';
const TAB_DRAW: string = 'draw';

/** 笔型图标（系统 SymbolGlyph） */
function brushSymbol(kind: BrushKind): Resource {
  switch (kind) {
    case BrushKind.Ballpoint:
      return $r('sys.symbol.ballpointpen_tip');
    case BrushKind.Pencil:
      return $r('sys.symbol.pencil_tip');
    case BrushKind.Highlighter:
      return $r('sys.symbol.highlighter_tip');
    case BrushKind.Marker:
      return $r('sys.symbol.marker_tip');
    case BrushKind.Fineliner:
      return $r('sys.symbol.pencil_line');
    case BrushKind.Brush:
      return $r('sys.symbol.paintbrush');
    case BrushKind.Calligraphy:
      return $r('sys.symbol.beautiful_pen_tip_fill');
    default:
      return $r('sys.symbol.pen_tip');
  }
}

const BTN_W: number = 46;
const BTN_H: number = 44;
const TAB_ROW_H: number = 38;
const TOOL_ROW_H: number = 50;

/**
 * 一个工具按钮：图标在上、小字在下。做成子组件而不是 @Builder：@Builder 按值传的参数在状态变化后不会刷新，@Prop 会。
 */
@Component
struct BarBtn {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop on: boolean = true;
  @Prop active: boolean = false;
  @Prop tint: string = '';
  onTap: () => void = () => {
  };

  build() {
    Button({ type: ButtonType.Normal, stateEffect: true }) {
      Column({ space: 2 }) {
        SymbolGlyph(this.icon)
          .fontSize(20)
          .fontColor([this.tint.length > 0 ? this.tint :
            (this.active ? Colors.accent : (this.on ? Colors.textPrimary : Colors.textTertiary))])
        Text(this.label)
          .fontSize(10)
          .maxLines(1)
          .fontColor(this.active ? Colors.accent : (this.on ? Colors.textSecondary : Colors.textTertiary))
      }
      .justifyContent(FlexAlign.Center)
    }
    .width(BTN_W)
    .height(BTN_H)
    .padding(0)
    .borderRadius(10)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .enabled(this.on)
    .focusable(false)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** 一支笔：图标 + 名字，底下一条当前颜色（选中时抬起一点，底色高亮） */
@Component
struct PenBtn {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop color: string = '#2C2F36';
  @Prop alpha: number = 1;
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Column({ space: 2 }) {
      SymbolGlyph(this.icon)
        .fontSize(21)
        .fontColor([this.active ? Colors.accent : Colors.textPrimary])
      Text(this.label)
        .fontSize(10)
        .maxLines(1)
        .fontColor(this.active ? Colors.accent : Colors.textSecondary)
      Row()
        .width(18)
        .height(3)
        .borderRadius(1.5)
        .backgroundColor(this.color)
        .opacity(this.alpha)
    }
    .width(50)
    .height(BTN_H + 2)
    .justifyContent(FlexAlign.Center)
    .borderRadius(10)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .translate({ y: this.active ? -1 : 0 })
    .animation({ duration: 150, curve: Curve.EaseOut })
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** 只有字的小按钮（A− / A+ / B / I / U / 字体） */
@Component
struct TextBtn {
  @Prop text: string = '';
  @Prop on: boolean = true;
  @Prop active: boolean = false;
  @Prop bold: boolean = false;
  @Prop italic: boolean = false;
  @Prop underline: boolean = false;
  @Prop minW: number = 36;
  onTap: () => void = () => {
  };

  build() {
    Text(this.text)
      .fontSize(15)
      .fontWeight(this.bold ? FontWeight.Bold : FontWeight.Normal)
      .fontStyle(this.italic ? FontStyle.Italic : FontStyle.Normal)
      .decoration({ type: this.underline ? TextDecorationType.Underline : TextDecorationType.None })
      .fontColor(this.active ? Colors.accent : (this.on ? Colors.textPrimary : Colors.textTertiary))
      .textAlign(TextAlign.Center)
      .constraintSize({ minWidth: this.minW })
      .height(34)
      .padding({ left: 8, right: 8 })
      .borderRadius(10)
      .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
      .enabled(this.on)
      .onClick(() => this.onTap())
  }
}

/** 选项卡：选中时强调色字 + 下划线（随选中出现的选项卡平时也用强调色，像 Word 的上下文选项卡） */
@Component
struct TabItem {
  @Prop text: string = '';
  @Prop active: boolean = false;
  @Prop contextual: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Column({ space: 3 }) {
      Text(this.text)
        .fontSize(14)
        .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.active || this.contextual ? Colors.accent : Colors.textSecondary)
      Divider()
        .strokeWidth(2)
        .width(this.active ? 20 : 0)
        .color(Colors.accent)
    }
    .padding({ left: 12, right: 12, top: 6 })
    .height(TAB_ROW_H)
    .justifyContent(FlexAlign.Center)
    .onClick(() => this.onTap())
  }
}

/** 选择 / 笔：图标 + 字，横排的小开关 */
@Component
struct ToolToggle {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 4 }) {
      SymbolGlyph(this.icon)
        .fontSize(17)
        .fontColor([this.active ? Colors.accent : Colors.textPrimary])
      Text(this.label)
        .fontSize(13)
        .fontColor(this.active ? Colors.accent : Colors.textPrimary)
    }
    .height(30)
    .padding({ left: 10, right: 10 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

@Component
export struct NoteToolbar {
  @Consume('app') model: AppModel;
  /** 笔刷槽、颜色、粗细（绘图选项卡） */
  actions?: AppActions;
  @Prop @Watch('onSelChange') sel: SelInfo = new SelInfo();
  @Prop tool: MapTool = MapTool.Pen;
  @Prop gridOn: boolean = true;
  @Prop downstreamOn: boolean = false;
  @Prop annotationsOn: boolean = true;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  /** 连线：点一下进入“选目标卡片”，再点一下取消 */
  @Prop linking: boolean = false;
  /** 手写面板开着、开在哪一页（0 手写 / 1 公式） */
  @Prop @Watch('onInkingChange') inking: boolean = false;
  @Prop inkMode: number = 0;
  /** 手写编辑中选中了一段字：“开始”只改这一段，显示的也是这一段的样式（selStyle） */
  @Prop textSel: boolean = false;
  @Prop selStyle: RichRun = new RichRun();
  /** 每选中一次 +1：自动切到“开始” */
  @Prop @Watch('onSelRev') selRev: number = 0;
  send: (json: string) => void = (json: string) => {
  };
  onSelect: () => void = () => {
  };
  onPen: () => void = () => {
  };
  onUndo: () => void = () => {
  };
  onRedo: () => void = () => {
  };
  /** card：视口中央新卡片；child / sibling：选中卡片的下游 / 同级（新建后直接打开手写面板） */
  onAdd: (kind: string) => void = (kind: string) => {
  };
  onAddFrame: () => void = () => {
  };
  onLink: () => void = () => {
  };
  /** 打开手写面板：0 手写页 / 1 公式页 */
  onInk: (mode: number) => void = (mode: number) => {
  };
  /** 容器改名 / 连线标签 */
  onEdit: () => void = () => {
  };
  onFit: () => void = () => {
  };
  onExport: () => void = () => {
  };
  /** 读系统字体表（字体按钮只列真有的） */
  onFonts: () => void = () => {
  };
  /** 文字样式：size（+1 / -1）| color | font | bold / italic / underline —— 选中了字改选中的，否则改整张卡片 */
  onTextStyle: (op: string, value: string | number | boolean) => void =
    (op: string, value: string | number | boolean) => {
    };
  @State private tab: string = TAB_HOME;
  private lastKind: string = 'none';

  aboutToAppear(): void {
    this.onFonts();
  }

  /** 渐进式：选中连线 / 容器 / 多张卡片 → 切到对应选项卡；什么都没选时离开上下文选项卡 */
  onSelChange(): void {
    const k: string = this.sel.kind ?? 'none';
    if (k === this.lastKind) {
      return;
    }
    this.lastKind = k;
    if (k === 'link' || k === 'frame' || k === 'cards') {
      this.tab = TAB_CTX;
    } else if (this.tab === TAB_CTX && k === 'none') {
      this.tab = TAB_HOME;
    }
  }

  /** 选中文字 / 点中公式 → “开始” */
  onSelRev(): void {
    if (this.textSel) {
      this.tab = TAB_HOME;
    }
  }

  /** 打开手写面板 → “开始”（写字时改格式最常用） */
  onInkingChange(): void {
    if (this.inking) {
      this.tab = TAB_HOME;
    }
  }

  private ctxLabel(): string {
    const k: string = this.sel.kind ?? 'none';
    return k === 'card' ? '卡片' : (k === 'cards' ? '多选' : (k === 'link' ? '连线' : (k === 'frame' ? '容器' : '')));
  }

  private canStyle(): boolean {
    return this.textSel || this.sel.kind === 'card' || this.sel.kind === 'cards';
  }

  private isMathSel(): boolean {
    return this.textSel && this.selStyle.t === 'math';
  }

  private textRuns(): RichRun[] {
    return (this.sel.rich ?? []).filter((r: RichRun) => r.t === 'text');
  }

  // 选中信息是引擎 JSON 直接转来的：没选中卡片时没有这些字段（读 undefined.length 会闪退），一律兜底
  private dispSize(): number {
    return this.textSel ? (this.selStyle.size ?? 13) : (this.sel.font_size ?? 15);
  }

  private dispColor(): string {
    return this.textSel ? (this.selStyle.color ?? '') : (this.sel.title_color ?? '');
  }

  private dispFont(): string {
    return this.textSel ? (this.selStyle.font ?? '') : (this.sel.title_font ?? '');
  }

  private dispBold(): boolean {
    return this.textSel ? this.selStyle.bold === true : this.sel.title_bold === true;
  }

  private dispItalic(): boolean {
    if (this.textSel) {
      return this.selStyle.italic === true;
    }
    const runs: RichRun[] = this.textRuns();
    return runs.length > 0 && runs.every((r: RichRun) => r.italic === true);
  }

  private dispUnderline(): boolean {
    if (this.textSel) {
      return this.selStyle.underline === true;
    }
    const runs: RichRun[] = this.textRuns();
    return runs.length > 0 && runs.every((r: RichRun) => r.underline === true);
  }

  /** “开始”最前面的小字：现在改的是谁 */
  private targetLabel(): string {
    if (this.isMathSel()) {
      return '选中的公式';
    }
    if (this.textSel) {
      return '选中的字';
    }
    if (this.sel.kind === 'card' || this.sel.kind === 'cards') {
      return '整张卡片';
    }
    return '先选中卡片';
  }

  private pickSwatch(name: string): void {
    if (this.sel.kind === 'frame') {
      this.send(EngineCommands.setFrameColor(this.sel.id, name));
    } else {
      this.send(EngineCommands.setCardColor(this.sel.id, name));
    }
  }

  @Builder
  divider() {
    Divider()
      .vertical(true)
      .height(28)
      .margin({ left: 6, right: 6 })
      .color(Colors.lineSubtle)
  }

  /** 一排卡片 / 容器颜色（直接点，不弹窗） */
  @Builder
  swatches() {
    ForEach(CARD_COLORS, (c: CardColor) => {
      Stack() {
        Circle()
          .width(24)
          .height(24)
          .fill(c.hex)
        if (this.sel.color === c.name) {
          SymbolGlyph($r('sys.symbol.checkmark'))
            .fontSize(13)
            .fontColor([Color.White])
        }
      }
      .width(32)
      .height(BTN_H)
      .accessibilityText(`颜色 ${c.name}`)
      .onClick(() => this.pickSwatch(c.name))
    }, (c: CardColor) => c.name)
  }

  /** 开始：文字格式（选中的字 / 整张卡片），全部直接在栏里 */
  @Builder
  homeRow() {
    Text(this.targetLabel())
      .fontSize(11)
      .fontColor(this.textSel ? Colors.accent : Colors.textSecondary)
      .padding({ left: 8, right: 8, top: 3, bottom: 3 })
      .borderRadius(Radius.pill)
      .backgroundColor(this.textSel ? Colors.accentSoft : Colors.bgContent)
      .margin({ right: 6 })
    TextBtn({ text: 'A−', on: this.canStyle(), onTap: () => this.onTextStyle('size', -1) })
    Text(`${this.dispSize()}`)
      .fontSize(14)
      .width(28)
      .textAlign(TextAlign.Center)
      .fontColor(this.canStyle() ? Colors.textPrimary : Colors.textTertiary)
    TextBtn({ text: 'A+', on: this.canStyle(), onTap: () => this.onTextStyle('size', 1) })
    if (!this.isMathSel()) {
      this.divider()
      TextBtn({
        text: 'B', bold: true, on: this.canStyle(), active: this.dispBold(),
        onTap: () => this.onTextStyle('bold', !this.dispBold())
      })
      TextBtn({
        text: 'I', italic: true, on: this.canStyle(), active: this.dispItalic(),
        onTap: () => this.onTextStyle('italic', !this.dispItalic())
      })
      TextBtn({
        text: 'U', underline: true, on: this.canStyle(), active: this.dispUnderline(),
        onTap: () => this.onTextStyle('underline', !this.dispUnderline())
      })
      this.divider()
      ForEach(TEXT_COLORS, (c: ColorChoice) => {
        Stack() {
          Circle()
            .width(22)
            .height(22)
            .fill(c.hex.length > 0 ? c.hex : Colors.textPrimary)
            .opacity(this.canStyle() ? 1 : 0.35)
          if (this.dispColor() === c.hex && this.canStyle()) {
            SymbolGlyph($r('sys.symbol.checkmark'))
              .fontSize(12)
              .fontColor([Color.White])
          }
        }
        .width(30)
        .height(BTN_H)
        .accessibilityText(c.label)
        .enabled(this.canStyle())
        .onClick(() => this.onTextStyle('color', c.hex))
      }, (c: ColorChoice) => c.label)
      this.divider()
      ForEach(TextStyles.fonts(), (f: FontChoice) => {
        TextBtn({
          text: f.label, on: this.canStyle(), active: this.canStyle() && this.dispFont() === f.family, minW: 0,
          onTap: () => this.onTextStyle('font', f.family)
        })
      }, (f: FontChoice) => f.label)
    } else {
      Text('公式只能改大小')
        .fontSize(12)
        .fontColor(Colors.textTertiary)
        .margin({ left: 10 })
    }
  }

  @Builder
  insertRow() {
    BarBtn({ icon: $r('sys.symbol.rectangle_badge_plus'), label: '卡片', onTap: () => this.onAdd('card') })
    BarBtn({
      icon: $r('sys.symbol.arrow_right_to_line'), label: '下游', on: this.sel.kind === 'card',
      onTap: () => this.onAdd('child')
    })
    BarBtn({
      icon: $r('sys.symbol.arrow_down_and_rectangle'), label: '同级', on: this.sel.kind === 'card',
      onTap: () => this.onAdd('sibling')
    })
    BarBtn({ icon: $r('sys.symbol.square_dashed'), label: '容器', onTap: () => this.onAddFrame() })
    BarBtn({
      icon: $r('sys.symbol.line_diagonal_arrow'), label: this.linking ? '点目标' : '连线', active: this.linking,
      on: this.sel.kind === 'card', onTap: () => this.onLink()
    })
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.hand_draw'), label: '手写', on: this.sel.kind === 'card',
      active: this.inking && this.inkMode === 0, onTap: () => this.onInk(0)
    })
    BarBtn({
      icon: $r('sys.symbol.square_root'), label: '公式', on: this.sel.kind === 'card',
      active: this.inking && this.inkMode === 1, onTap: () => this.onInk(1)
    })
  }

  @Builder
  cardRow() {
    this.swatches()
    this.divider()
    BarBtn({
      icon: this.sel.density === 'capsule' ? $r('sys.symbol.rectangle_split_1x2') : $r('sys.symbol.rectangle'),
      label: this.sel.density === 'capsule' ? '展开' : '胶囊',
      onTap: () => this.send(EngineCommands.toggleDensity(this.sel.id))
    })
    if (this.sel.has_children) {
      BarBtn({
        icon: this.sel.collapsed ? $r('sys.symbol.chevron_down_circle') : $r('sys.symbol.chevron_up_circle'),
        label: this.sel.collapsed ? '展开下游' : '折叠下游', active: this.sel.collapsed,
        onTap: () => this.send(EngineCommands.toggleCollapsed(this.sel.id))
      })
    }
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.plus_square_on_square'), label: '复制',
      onTap: () => this.send(EngineCommands.copySelection())
    })
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  multiRow() {
    ForEach(ALIGN_ITEMS, (a: AlignItem) => {
      BarBtn({ icon: a.icon, label: a.label, onTap: () => this.send(EngineCommands.align(a.mode)) })
    }, (a: AlignItem) => a.mode)
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.plus_square_on_square'), label: '复制',
      onTap: () => this.send(EngineCommands.copySelection())
    })
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  linkRow() {
    BarBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'), label: '层级线', active: this.sel.link_kind === 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'tree'))
    })
    BarBtn({
      icon: $r('sys.symbol.link'), label: '关系线', active: this.sel.link_kind !== 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'rel'))
    })
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.line_diagonal'), label: '无箭头', active: this.sel.arrow === 'none',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'none'))
    })
    BarBtn({
      icon: $r('sys.symbol.arrow_right'), label: '单向', active: this.sel.arrow === 'to',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'to'))
    })
    BarBtn({
      icon: $r('sys.symbol.arrow_left_arrow_right'), label: '双向', active: this.sel.arrow === 'both',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'both'))
    })
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.textformat'), label: '标签', active: (this.sel.label ?? '').length > 0,
      onTap: () => this.onEdit()
    })
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteLink(this.sel.id)) })
  }

  @Builder
  frameRow() {
    this.swatches()
    this.divider()
    BarBtn({ icon: $r('sys.symbol.rename'), label: '重命名', onTap: () => this.onEdit() })
    BarBtn({
      icon: $r('sys.symbol.square_dashed_and_arrow_turn_up_right'), label: '解散',
      onTap: () => this.send(EngineCommands.dissolveFrame(this.sel.id))
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteFrame(this.sel.id)) })
  }

  /** 当前用的笔刷槽（橡皮 / 套索 / 选择时 -1） */
  private curPen(): number {
    const t: number = this.model.penTool;
    return t >= 0 && t < this.model.penSlots.length ? t : -1;
  }

  private penSpecOf(i: number): PenSpec {
    return penSpec(this.model.penSlots[i].kind);
  }

  private penLevel(i: number): number {
    return widthToLevel(this.model.penSlots[i].width, this.penSpecOf(i));
  }

  private setPenLevel(i: number, lv: number): void {
    const sp: PenSpec = this.penSpecOf(i);
    const v: number = Math.min(sp.levelMax, Math.max(sp.levelMin, lv));
    this.actions?.setSlotWidth(i, levelToWidth(v, sp));
  }

  private penColors(i: number): string[] {
    return this.penSpecOf(i).group === PenGroup.Highlight ? DRAW_HIGHLIGHT_COLORS : DRAW_COLORS;
  }

  /** 选一支笔：同时切到笔工具（选择 / 橡皮 / 套索时也一样） */
  private pickPen(i: number): void {
    this.actions?.selectTool(i);
  }

  /** 绘图：8 种笔 · 橡皮 / 套索 · 当前笔的粗细 / 颜色 / 压感，全部直接在栏里 */
  @Builder
  drawRow() {
    ForEach(this.model.penSlots, (s: PenSlot, i: number) => {
      PenBtn({
        icon: brushSymbol(s.kind), label: penSpec(s.kind).name, color: s.color, alpha: s.opacity,
        active: this.model.penTool === i, onTap: () => this.pickPen(i)
      })
    }, (s: PenSlot, i: number) => `${i}-${s.kind}`)
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.eraser_line'), label: '橡皮', active: this.model.penTool === TOOL_ERASER,
      onTap: () => this.actions?.selectTool(TOOL_ERASER)
    })
    BarBtn({
      icon: $r('sys.symbol.circle_dashed'), label: '套索', active: this.model.penTool === TOOL_LASSO,
      onTap: () => this.actions?.selectTool(TOOL_LASSO)
    })
    if (this.curPen() >= 0) {
      this.divider()
      Text('粗细')
        .fontSize(11)
        .fontColor(Colors.textSecondary)
        .margin({ right: 2 })
      TextBtn({ text: '−', onTap: () => this.setPenLevel(this.curPen(), this.penLevel(this.curPen()) - 1) })
      Text(`${this.penLevel(this.curPen())}`)
        .fontSize(14)
        .width(26)
        .textAlign(TextAlign.Center)
        .fontColor(Colors.textPrimary)
      TextBtn({ text: '+', onTap: () => this.setPenLevel(this.curPen(), this.penLevel(this.curPen()) + 1) })
      ForEach(quickLevels(this.penSpecOf(this.curPen()).group), (lv: number, k: number) => {
        Stack() {
          Circle()
            .width(6 + k * 5)
            .height(6 + k * 5)
            .fill(this.penLevel(this.curPen()) === lv ? Colors.accent : Colors.textPrimary)
        }
        .width(34)
        .height(34)
        .borderRadius(17)
        .backgroundColor(this.penLevel(this.curPen()) === lv ? Colors.accentSoft : Color.Transparent)
        .accessibilityText(`粗细 ${lv}`)
        .onClick(() => this.setPenLevel(this.curPen(), lv))
      }, (lv: number, k: number) => `${k}-${lv}`)
      this.divider()
      ForEach(this.penColors(this.curPen()), (c: string) => {
        Stack() {
          Circle()
            .width(22)
            .height(22)
            .fill(c)
          if (this.model.penSlots[this.curPen()].color.toUpperCase() === c.toUpperCase()) {
            SymbolGlyph($r('sys.symbol.checkmark'))
              .fontSize(12)
              .fontColor([Color.White])
          }
        }
        .width(30)
        .height(BTN_H)
        .accessibilityText(`颜色 ${c}`)
        .onClick(() => this.actions?.selectColor(c))
      }, (c: string) => c)
      if (this.penSpecOf(this.curPen()).pressure) {
        this.divider()
        TextBtn({
          text: '压感', active: this.model.penSlots[this.curPen()].pressure, minW: 0,
          onTap: () => this.actions?.setSlotPressure(this.curPen(), !this.model.penSlots[this.curPen()].pressure)
        })
      }
    }
  }

  @Builder
  viewRow() {
    BarBtn({ icon: $r('sys.symbol.wand_and_stars'), label: '整理', onTap: () => this.send(EngineCommands.tidy()) })
    BarBtn({ icon: $r('sys.symbol.fullscreen'), label: '适应全图', onTap: () => this.onFit() })
    this.divider()
    BarBtn({
      icon: $r('sys.symbol.dot_grid_2x2'), label: '网格吸附', active: this.gridOn,
      onTap: () => this.send(EngineCommands.setGrid(!this.gridOn))
    })
    BarBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'), label: '带下游', active: this.downstreamOn,
      onTap: () => this.send(EngineCommands.setDownstream(!this.downstreamOn))
    })
    BarBtn({
      icon: this.annotationsOn ? $r('sys.symbol.eye') : $r('sys.symbol.eye_slash'), label: '批注',
      active: this.annotationsOn, onTap: () => this.send(EngineCommands.setAnnotations(!this.annotationsOn))
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.share'), label: '导出', onTap: () => this.onExport() })
  }

  build() {
    Column() {
      // 上一行：工具 · 选项卡 · 撤销 / 重做
      Row() {
        ToolToggle({
          icon: $r('sys.symbol.arrow_up_left'), label: '选择', active: this.tool === MapTool.Select,
          onTap: () => this.onSelect()
        })
        ToolToggle({
          icon: $r('sys.symbol.pen_tip'), label: '笔', active: this.tool === MapTool.Pen,
          onTap: () => {
            this.tab = TAB_DRAW;  // 渐进式：拿起笔 → 绘图选项卡
            this.onPen();
          }
        })
        this.divider()
        TabItem({ text: '开始', active: this.tab === TAB_HOME, onTap: () => {
          this.tab = TAB_HOME;
        } })
        TabItem({ text: '插入', active: this.tab === TAB_INSERT, onTap: () => {
          this.tab = TAB_INSERT;
        } })
        TabItem({ text: '绘图', active: this.tab === TAB_DRAW, onTap: () => {
          this.tab = TAB_DRAW;
        } })
        if (this.ctxLabel().length > 0) {
          TabItem({ text: this.ctxLabel(), active: this.tab === TAB_CTX, contextual: true, onTap: () => {
            this.tab = TAB_CTX;
          } })
        }
        TabItem({ text: '视图', active: this.tab === TAB_VIEW, onTap: () => {
          this.tab = TAB_VIEW;
        } })
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.undo'))
            .fontSize(19)
            .fontColor([this.canUndo ? Colors.textPrimary : Colors.textTertiary])
        }
        .width(36)
        .height(36)
        .backgroundColor(Color.Transparent)
        .enabled(this.canUndo)
        .focusable(false)
        .accessibilityText('撤销')
        .onClick(() => this.onUndo())
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.redo'))
            .fontSize(19)
            .fontColor([this.canRedo ? Colors.textPrimary : Colors.textTertiary])
        }
        .width(36)
        .height(36)
        .backgroundColor(Color.Transparent)
        .enabled(this.canRedo)
        .focusable(false)
        .accessibilityText('重做')
        .onClick(() => this.onRedo())
      }
      .width('100%')
      .height(TAB_ROW_H)
      .padding({ left: 8, right: 8 })

      // 下一行：当前选项卡的按钮（放不下时左右滑）
      Scroll() {
        Row() {
          if (this.tab === TAB_HOME) {
            this.homeRow()
          } else if (this.tab === TAB_INSERT) {
            this.insertRow()
          } else if (this.tab === TAB_DRAW) {
            this.drawRow()
          } else if (this.tab === TAB_CTX && this.sel.kind === 'card') {
            this.cardRow()
          } else if (this.tab === TAB_CTX && this.sel.kind === 'cards') {
            this.multiRow()
          } else if (this.tab === TAB_CTX && this.sel.kind === 'link') {
            this.linkRow()
          } else if (this.tab === TAB_CTX && this.sel.kind === 'frame') {
            this.frameRow()
          } else {
            this.viewRow()
          }
        }
        .height(TOOL_ROW_H)
        .padding({ left: 8, right: 8 })
        .constraintSize({ minWidth: '100%' })
        .justifyContent(FlexAlign.Start)
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .width('100%')
      .height(TOOL_ROW_H)
      .backgroundColor(Colors.bgMap)
    }
    .width('100%')
    .backgroundColor(Colors.bgContent)
    .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })
  }
}
