/*
 * 笔记工具栏：学 Word 的“选项卡 + 工具栏”，贴在标题栏下面，不弹窗口（用户：尽量不要拉出来窗口，做渐进式）。
 *   上一行：选择 / 笔 · 选项卡“开始 / 插入 /（卡片 | 多选 | 连线 | 容器，随选中出现）/ 视图” · 撤销 / 重做；
 *   下一行：当前选项卡的按钮，全部直接摆在栏里（放不下时左右滑）：
 *     开始：改谁（选中的字 / 整张卡片）· 字号 − / + · 粗体 / 斜体 / 下划线 · 一排文字颜色 · 字体；
 *     插入：卡片 / 下游 / 同级 / 容器 / 连线 · 手写 / 公式；
 *     卡片：一排卡片颜色 · 胶囊 / 折叠下游 · 复制 / 删除；多选：对齐 / 等距 / 等宽 · 复制 / 删除；
 *     连线：层级线 / 关系线 · 无箭头 / 单向 / 双向 · 标签 · 删除；容器：一排颜色 · 重命名 / 解散 · 删除；
 *     笔刷不在这里：用户要笔刷单独一条、放右边（2026-11-05），由画布上的独立笔栏 design/InkToolbar.ets 管；
 *     视图：整理 / 适应全图 · 网格吸附 / 带下游 / 批注 · 导出。
 *   渐进式：选中文字 / 点中公式 / 打开手写面板 → 自动切到“开始”；选中连线 / 容器 / 多张卡片 → 自动切到对应选项卡；
 *   点“笔” → 只切到写字状态（笔刷在独立笔栏里选）。
 * 按钮是系统 Button + SymbolGlyph + Text；颜色圆点（Swatch）选中时外加一圈同色描边。
 * 整理（用户 2026-11-05：“最上面 UI 改进一下，现在太乱了”）：
 *   - “选择 / 笔”是一个分段开关（灰底胶囊里白色滑块），和选项卡隔开一段距离，不再用竖线分；
 *   - 按钮分组靠留白（gap），不画竖分隔线；两行底色统一（白），只在整块底部一条细线；
 *   - 没选中东西时，“开始”不摆一排灰掉的按钮，换成一行提示；“插入”里要先选卡片的几项同样收成一行提示；行高不变，画布不跳。
 */
import { SelInfo, RichRun } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { MapTool } from './MapToolbar';
import { Colors, Radius } from './Tokens';
import { ColorChoice, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';
import { AppModel, ViewMode } from '../model/AppModel';
import { AppActions } from '../model/AppActions';
import { HIGHLIGHTS, ParaKind, RichFmt } from '../engine/RichDoc';
import { ThemeInfo } from '../engine/AssetCatalog';
import { OUTLINE_W } from '../engine/OutlinePanel';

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

const BTN_W: number = 46;
const BTN_H: number = 44;
const TAB_ROW_H: number = 38;
/** 分段开关选中滑块的阴影 */
const SEG_SHADOW_ON: ShadowOptions = { radius: 4, color: '#1F0F172A', offsetY: 1 };
const SEG_SHADOW_OFF: ShadowOptions = { radius: 0, color: Color.Transparent };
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

/**
 * 一个颜色圆点：选中时外面一圈同色描边（原来是白勾，黄色、浅绿上看不清；学 iOS / Goodnotes 选色）。
 * hex 为空 = 默认文字色。
 */
@Component
struct Swatch {
  @Prop hex: string = '';
  @Prop picked: boolean = false;
  @Prop on: boolean = true;
  @Prop dot: number = 22;
  @Prop label: string = '';
  onTap: () => void = () => {
  };

  build() {
    Stack() {
      Circle()
        .width(this.dot + 9)
        .height(this.dot + 9)
        .fillOpacity(0)
        .stroke(this.hex.length > 0 ? this.hex : Colors.textPrimary)
        .strokeWidth(2)
        .opacity(this.picked ? 1 : 0)
      Circle()
        .width(this.dot)
        .height(this.dot)
        .fill(this.hex.length > 0 ? this.hex : Colors.textPrimary)
        .stroke(Colors.lineSubtle)
        .strokeWidth(1)
    }
    .width(this.dot + 12)
    .height(BTN_H)
    .opacity(this.on ? 1 : 0.35)
    .enabled(this.on)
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
  @Prop strike: boolean = false;
  @Prop minW: number = 36;
  onTap: () => void = () => {
  };

  build() {
    Text(this.text)
      .fontSize(15)
      .fontWeight(this.bold ? FontWeight.Bold : FontWeight.Normal)
      .fontStyle(this.italic ? FontStyle.Italic : FontStyle.Normal)
      .decoration({
        type: this.underline ? TextDecorationType.Underline :
          (this.strike ? TextDecorationType.LineThrough : TextDecorationType.None)
      })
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

/** 分段开关里的一段 */
@Component
struct SegItem {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop on: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 4 }) {
      SymbolGlyph(this.icon)
        .fontSize(16)
        .fontColor([this.on ? Colors.accent : Colors.textSecondary])
      Text(this.label)
        .fontSize(13)
        .fontWeight(this.on ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.on ? Colors.textPrimary : Colors.textSecondary)
    }
    .height(28)
    .padding({ left: 12, right: 12 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.on ? Colors.bgContent : Color.Transparent)
    .shadow(this.on ? SEG_SHADOW_ON : SEG_SHADOW_OFF)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** 选择 / 笔（富文本页：文字 / 手写）：分段开关（灰底胶囊，选中的一段白底 + 浅阴影） */
@Component
struct ModeSwitch {
  @Prop penActive: boolean = true;
  @Prop leftLabel: string = '选择';
  @Prop rightLabel: string = '笔';
  @Prop leftIcon: Resource = $r('sys.symbol.arrow_up_left');
  @Prop rightIcon: Resource = $r('sys.symbol.pen_tip');
  onSelect: () => void = () => {
  };
  onPen: () => void = () => {
  };

  // 一段做成子组件（SegItem）：原来是 @Builder 按值传“选中”，切换后不刷新（2026-11-06 真机：切到手写，开关仍亮“文字”）
  build() {
    Row({ space: 2 }) {
      SegItem({ icon: this.leftIcon, label: this.leftLabel, on: !this.penActive, onTap: () => this.onSelect() })
      SegItem({ icon: this.rightIcon, label: this.rightLabel, on: this.penActive, onTap: () => this.onPen() })
    }
    .padding(2)
    .borderRadius(Radius.pill)
    .backgroundColor('#EEF0F3')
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
  @Prop minimapOn: boolean = false;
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
  /** 插入 → 图片：选中的卡片放一张图（文档/06 D1） */
  onInsertImage: () => void = () => {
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

  /** 按钮分组：只留白，不画竖线 */
  @Builder
  divider() {
    Row()
      .width(14)
      .height(1)
  }

  /** 一行提示（没选中东西时代替一排灰按钮） */
  @Builder
  hint(text: string) {
    Row({ space: 6 }) {
      SymbolGlyph($r('sys.symbol.info_circle'))
        .fontSize(15)
        .fontColor([Colors.textTertiary])
      Text(text)
        .fontSize(13)
        .fontColor(Colors.textTertiary)
    }
    .height(TOOL_ROW_H)
    .padding({ left: 6 })
  }

  /** 一排卡片 / 容器颜色（直接点，不弹窗） */
  @Builder
  swatches() {
    ForEach(CARD_COLORS, (c: CardColor) => {
      Swatch({
        hex: c.hex, dot: 24, picked: this.sel.color === c.name, label: `颜色 ${c.name}`,
        onTap: () => this.pickSwatch(c.name)
      })
    }, (c: CardColor) => c.name)
  }

  /** 开始：文字格式（选中的字 / 整张卡片），全部直接在栏里 */
  @Builder
  homeRow() {
    if (this.canStyle()) {
      this.homeTools()
    } else {
      this.hint('选中卡片或卡片里的一段字，就能改字号、粗细、颜色和字体')
    }
  }

  @Builder
  homeTools() {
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
        Swatch({
          hex: c.hex, picked: this.canStyle() && this.dispColor() === c.hex, on: this.canStyle(), label: c.label,
          onTap: () => this.onTextStyle('color', c.hex)
        })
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
    BarBtn({ icon: $r('sys.symbol.square_dashed'), label: '容器', onTap: () => this.onAddFrame() })
    this.divider()
    if (this.sel.kind === 'card') {
      BarBtn({ icon: $r('sys.symbol.arrow_right_to_line'), label: '下游', onTap: () => this.onAdd('child') })
      BarBtn({ icon: $r('sys.symbol.arrow_down_and_rectangle'), label: '同级', onTap: () => this.onAdd('sibling') })
      BarBtn({
        icon: $r('sys.symbol.line_diagonal_arrow'), label: this.linking ? '点目标' : '连线', active: this.linking,
        onTap: () => this.onLink()
      })
      this.divider()
      BarBtn({
        icon: $r('sys.symbol.hand_draw'), label: '手写', active: this.inking && this.inkMode === 0,
        onTap: () => this.onInk(0)
      })
      BarBtn({
        icon: $r('sys.symbol.square_root'), label: '公式', active: this.inking && this.inkMode === 1,
        onTap: () => this.onInk(1)
      })
      BarBtn({ icon: $r('sys.symbol.picture'), label: '图片', onTap: () => this.onInsertImage() })
    } else {
      this.hint('选中一张卡片后，可以加下游 / 同级、连线、手写、公式和图片')
    }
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

  @Builder
  viewRow() {
    BarBtn({ icon: $r('sys.symbol.wand_and_stars'), label: '整理', onTap: () => this.send(EngineCommands.tidy()) })
    BarBtn({ icon: $r('sys.symbol.fullscreen'), label: '适应全图', onTap: () => this.onFit() })
    BarBtn({
      icon: $r('sys.symbol.scope'), label: '聚焦分支', on: this.sel.kind === 'card',
      onTap: () => this.send(EngineCommands.fitBranch(this.model.viewMode === ViewMode.Outline ? OUTLINE_W : 0))
    })
    BarBtn({
      icon: $r('sys.symbol.square_grid_2x2'), label: '缩略图', active: this.minimapOn,
      onTap: () => this.send(EngineCommands.setMinimap(!this.minimapOn))
    })
    BarBtn({
      icon: $r('sys.symbol.list_bullet'), label: '大纲', active: this.model.viewMode === ViewMode.Outline,
      onTap: () => this.actions?.setView(this.model.viewMode === ViewMode.Outline ? ViewMode.Map : ViewMode.Outline)
    })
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
    // 导图主题一键切换（文档/06 D2；原来要“更多 → 导图主题”再选）
    Text('主题')
      .fontSize(12)
      .fontColor(Colors.textTertiary)
      .margin({ right: 2 })
    ForEach(this.model.themes, (t: ThemeInfo) => {
      TextBtn({
        text: t.name, minW: 0, active: this.model.themeId === t.id,
        onTap: () => this.actions?.setTheme(t.id)
      })
    }, (t: ThemeInfo) => t.id)
    this.divider()
    BarBtn({ icon: $r('sys.symbol.share'), label: '导出', onTap: () => this.onExport() })
  }

  build() {
    Column() {
      // 上一行：工具 · 选项卡 · 撤销 / 重做
      Row() {
        ModeSwitch({
          penActive: this.tool === MapTool.Pen,
          onSelect: () => this.onSelect(),
          onPen: () => this.onPen()
        })
        Row()
          .width(16)
          .height(1)
        TabItem({ text: '开始', active: this.tab === TAB_HOME, onTap: () => {
          this.tab = TAB_HOME;
        } })
        TabItem({ text: '插入', active: this.tab === TAB_INSERT, onTap: () => {
          this.tab = TAB_INSERT;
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
      .backgroundColor(Colors.bgContent)
    }
    .width('100%')
    .backgroundColor(Colors.bgContent)
    .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })
  }
}

/**
 * 富文本笔记的功能区（与导图页同一套“选项卡 + 工具栏”，文档/06 B2）：
 *   上一行：文字 / 手写 分段开关 · 开始 / 插入 / 绘图 · 撤销 / 重做；
 *   开始：段落（正文 / 标题 1–3）· 粗斜下划线删除线 · 列表 / 待办 / 引用 / 代码 · 文字颜色 · 高亮 · 对齐 · 缩进；
 *   插入：待办 / 分割线 / 公式 / 手写识字 / 手写公式 · 图片 / 拍照 / 扫描；
 *   绘图：打开 / 收起整页手写层（笔、颜色、橡皮在手写层自带的工具条里）。
 */
@Component
export struct RichToolbar {
  @Prop fmt: RichFmt = new RichFmt();
  @Prop doodle: boolean = false;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  onDoodle: (on: boolean) => void = (on: boolean) => {
  };
  onKind: (k: string) => void = (k: string) => {
  };
  onStyle: (op: string, value: string | number | boolean) => void = (op: string, value: string | number | boolean) => {
  };
  onInsert: (what: string) => void = (what: string) => {
  };
  onUndo: () => void = () => {
  };
  onRedo: () => void = () => {
  };
  @State private tab: string = TAB_HOME;

  @Builder
  gap() {
    Row()
      .width(14)
      .height(1)
  }

  @Builder
  homeRow() {
    TextBtn({ text: '正文', active: this.fmt.kind === ParaKind.P, minW: 0, onTap: () => this.onKind(ParaKind.P) })
    TextBtn({ text: '标题 1', active: this.fmt.kind === ParaKind.H1, minW: 0, onTap: () => this.onKind(ParaKind.H1) })
    TextBtn({ text: '标题 2', active: this.fmt.kind === ParaKind.H2, minW: 0, onTap: () => this.onKind(ParaKind.H2) })
    TextBtn({ text: '标题 3', active: this.fmt.kind === ParaKind.H3, minW: 0, onTap: () => this.onKind(ParaKind.H3) })
    this.gap()
    TextBtn({ text: 'B', bold: true, active: this.fmt.bold, onTap: () => this.onStyle('bold', !this.fmt.bold) })
    TextBtn({ text: 'I', italic: true, active: this.fmt.italic, onTap: () => this.onStyle('italic', !this.fmt.italic) })
    TextBtn({
      text: 'U', underline: true, active: this.fmt.underline,
      onTap: () => this.onStyle('underline', !this.fmt.underline)
    })
    TextBtn({ text: 'S', strike: true, active: this.fmt.strike, onTap: () => this.onStyle('strike', !this.fmt.strike) })
    this.gap()
    BarBtn({
      icon: $r('sys.symbol.list_bullet'), label: '列表', active: this.fmt.kind === ParaKind.UL,
      onTap: () => this.onKind(this.fmt.kind === ParaKind.UL ? ParaKind.P : ParaKind.UL)
    })
    BarBtn({
      icon: $r('sys.symbol.checkmark'), label: '待办',
      active: this.fmt.kind === ParaKind.TODO || this.fmt.kind === ParaKind.DONE,
      onTap: () => this.onKind(this.fmt.kind === ParaKind.TODO || this.fmt.kind === ParaKind.DONE ? ParaKind.P :
        ParaKind.TODO)
    })
    TextBtn({
      text: '引用', active: this.fmt.kind === ParaKind.QUOTE, minW: 0,
      onTap: () => this.onKind(this.fmt.kind === ParaKind.QUOTE ? ParaKind.P : ParaKind.QUOTE)
    })
    TextBtn({
      text: '代码', active: this.fmt.kind === ParaKind.CODE, minW: 0,
      onTap: () => this.onKind(this.fmt.kind === ParaKind.CODE ? ParaKind.P : ParaKind.CODE)
    })
    this.gap()
    ForEach(TEXT_COLORS, (c: ColorChoice) => {
      Swatch({
        hex: c.hex, picked: this.fmt.color === c.hex, label: `字色 ${c.label}`,
        onTap: () => this.onStyle('color', c.hex)
      })
    }, (c: ColorChoice) => c.label)
    this.gap()
    Text('高亮')
      .fontSize(12)
      .fontColor(Colors.textTertiary)
      .margin({ right: 2 })
    ForEach(HIGHLIGHTS, (c: ColorChoice) => {
      Swatch({
        hex: c.hex, picked: this.fmt.hl === c.hex, dot: 20, label: `高亮 ${c.label}`,
        onTap: () => this.onStyle('hl', this.fmt.hl === c.hex ? '' : c.hex)
      })
    }, (c: ColorChoice) => c.label)
    this.gap()
    BarBtn({
      icon: $r('sys.symbol.align_left'), label: '左对齐', active: this.fmt.align === 0,
      onTap: () => this.onStyle('align', 0)
    })
    BarBtn({
      icon: $r('sys.symbol.align_center'), label: '居中', active: this.fmt.align === 1,
      onTap: () => this.onStyle('align', 1)
    })
    BarBtn({
      icon: $r('sys.symbol.align_right'), label: '右对齐', active: this.fmt.align === 2,
      onTap: () => this.onStyle('align', 2)
    })
    TextBtn({ text: '缩进 −', minW: 0, onTap: () => this.onStyle('indent', -1) })
    TextBtn({ text: '缩进 +', minW: 0, onTap: () => this.onStyle('indent', 1) })
  }

  @Builder
  insertRow() {
    BarBtn({ icon: $r('sys.symbol.checkmark'), label: '待办', onTap: () => this.onInsert('todo') })
    BarBtn({ icon: $r('sys.symbol.minus'), label: '分割线', onTap: () => this.onInsert('hr') })
    BarBtn({ icon: $r('sys.symbol.square_root'), label: '公式', onTap: () => this.onInsert('formula') })
    this.gap()
    BarBtn({ icon: $r('sys.symbol.hand_draw'), label: '手写识字', onTap: () => this.onInsert('hand') })
    BarBtn({ icon: $r('sys.symbol.stylus_and_scribble'), label: '手写公式', onTap: () => this.onInsert('mathhand') })
    this.gap()
    BarBtn({ icon: $r('sys.symbol.picture'), label: '图片', onTap: () => this.onInsert('image') })
    BarBtn({ icon: $r('sys.symbol.camera'), label: '拍照', onTap: () => this.onInsert('camera') })
    BarBtn({ icon: $r('sys.symbol.doc_text'), label: '扫描', onTap: () => this.onInsert('scan') })
  }

  @Builder
  drawRow() {
    BarBtn({
      icon: $r('sys.symbol.stylus_and_scribble'), label: this.doodle ? '收起手写' : '整页手写', active: this.doodle,
      onTap: () => this.onDoodle(!this.doodle)
    })
    Row({ space: 6 }) {
      SymbolGlyph($r('sys.symbol.info_circle'))
        .fontSize(15)
        .fontColor([Colors.textTertiary])
      Text(this.doodle ? '笔、颜色、橡皮在手写层下方的工具条里；切回“文字”可继续打字' :
        '在整页上直接写写画画，和文字叠在一起（华为笔记“涂鸦”）')
        .fontSize(13)
        .fontColor(Colors.textTertiary)
    }
    .height(TOOL_ROW_H)
    .padding({ left: 6 })
  }

  build() {
    Column() {
      Row() {
        ModeSwitch({
          penActive: this.doodle,
          leftLabel: '文字',
          rightLabel: '手写',
          leftIcon: $r('sys.symbol.textformat'),
          rightIcon: $r('sys.symbol.stylus_and_scribble'),
          onSelect: () => this.onDoodle(false),
          onPen: () => this.onDoodle(true)
        })
        Row()
          .width(16)
          .height(1)
        TabItem({ text: '开始', active: this.tab === TAB_HOME, onTap: () => {
          this.tab = TAB_HOME;
        } })
        TabItem({ text: '插入', active: this.tab === TAB_INSERT, onTap: () => {
          this.tab = TAB_INSERT;
        } })
        TabItem({ text: '绘图', active: this.tab === TAB_DRAW, onTap: () => {
          this.tab = TAB_DRAW;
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

      Scroll() {
        Row() {
          if (this.tab === TAB_HOME) {
            this.homeRow()
          } else if (this.tab === TAB_INSERT) {
            this.insertRow()
          } else {
            this.drawRow()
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
      .backgroundColor(Colors.bgContent)
    }
    .width('100%')
    .backgroundColor(Colors.bgContent)
    .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })
  }
}
