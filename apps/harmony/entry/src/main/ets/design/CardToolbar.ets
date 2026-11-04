/*
 * 笔记通用工具栏（学 Word 的分页工具栏）：选中卡片、编辑文字都用这一条，不再有两套。
 *   - 上一行：拖动把手 · 分页（开始 / 插入 / 随选中出现的“卡片 / 多选 / 连线 / 容器” / 视图） · 撤销 / 重做 · 编辑时“完成”；
 *   - 下一行是当前分页的按钮：
 *       开始：字号 − / +、颜色、字体、粗体、斜体、下划线、公式 —— 编辑时改选中的字（没选中就是接着写的字），
 *             没在编辑、选中了卡片时改整张卡片的文字（引擎 card_style）；
 *       插入：新卡片、下游、同级、容器、连线、公式；
 *       卡片：卡片颜色、编辑、胶囊 / 展开、折叠下游、复制、删除；多选：对齐 / 等距 / 等宽、复制、删除；
 *       连线：层级 / 关系、箭头、标签、删除；容器：颜色、重命名、解散、删除；
 *       视图：整理、适应全图、网格吸附、带下游；
 *   - 按住左侧把手拖动可以把整条工具栏挪到任意位置，位置记住（PersistentStorage）。
 * 系统 Button + SymbolGlyph + Text 组合；高级组件 ToolBar 是整条底栏一行的形态，放不下分页。
 */
import { SelInfo, RichRun } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { Colors, Radius } from './Tokens';
import { BODY_DEFAULT_SIZE, ColorChoice, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';

// 工具栏拖动后的位置（相对默认的底部居中），跨次启动记住
PersistentStorage.persistProp('motuToolbarDX', 0);
PersistentStorage.persistProp('motuToolbarDY', 0);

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

/**
 * 一个工具按钮。做成子组件而不是 @Builder：@Builder 按值传的参数在状态变化后不会刷新
 * （真机上选中卡片后“下游 / 同级”仍是灰的、改动后“撤销”不亮），@Prop 会。
 */
@Component
struct ToolBtn {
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
          .fontSize(22)
          .fontColor([this.tint.length > 0 ? this.tint :
            (this.active ? Colors.accent : (this.on ? Colors.textPrimary : Colors.textTertiary))])
        Text(this.label)
          .fontSize(10)
          .maxLines(1)
          .fontColor(this.active ? Colors.accent : (this.on ? Colors.textSecondary : Colors.textTertiary))
      }
      .justifyContent(FlexAlign.Center)
    }
    .width(54)
    .height(52)
    .padding(0)
    .borderRadius(14)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .enabled(this.on)
    .focusable(false)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** 分页标签 */
@Component
struct TabChip {
  @Prop text: string = '';
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Text(this.text)
      .fontSize(14)
      .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.active ? Colors.accent : Colors.textSecondary)
      .padding({ left: 12, right: 12, top: 5, bottom: 5 })
      .borderRadius(Radius.pill)
      .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
      .focusable(false)
      .onClick(() => this.onTap())
  }
}

@Component
export struct NoteToolbar {
  @Prop @Watch('onSelChange') sel: SelInfo = new SelInfo();
  @Prop gridOn: boolean = true;
  @Prop downstreamOn: boolean = false;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  /** 可用宽高（放不下时按钮折行；拖动不出这个范围） */
  @Prop maxWidth: number = 800;
  @Prop areaH: number = 800;
  /** 连线：点一下进入“选目标卡片”，再点一下取消 */
  @Prop linking: boolean = false;
  /** 正在就地编辑卡片文字；编辑时“开始”显示的是光标处的格式 */
  @Prop @Watch('onEditingChange') editing: boolean = false;
  @Prop fmtSize: number = BODY_DEFAULT_SIZE;
  @Prop fmtColor: string = '';
  @Prop fmtFont: string = '';
  @Prop fmtBold: boolean = false;
  @Prop fmtItalic: boolean = false;
  @Prop fmtUnderline: boolean = false;
  send: (json: string) => void = (json: string) => {
  };
  onUndo: () => void = () => {
  };
  onRedo: () => void = () => {
  };
  /** card：视口中央新卡片；child / sibling：选中卡片的下游 / 同级（新建后直接编辑） */
  onAdd: (kind: string) => void = (kind: string) => {
  };
  /** 编辑选中的卡片（就地编辑）/ 容器名 / 连线标签 */
  onEdit: () => void = () => {
  };
  /** 插入公式（编辑时插在光标处；选中卡片时加在正文末尾） */
  onFormula: () => void = () => {
  };
  onLink: () => void = () => {
  };
  onFit: () => void = () => {
  };
  /** 文字格式：size（+1 / -1）| color | font | bold / italic / underline */
  onFormat: (op: string, value: string | number | boolean) => void = (op: string, value: string | number | boolean) => {
  };
  /** 打开字体菜单前（外层读系统字体表） */
  onFonts: () => void = () => {
  };
  onDone: () => void = () => {
  };
  @State private tab: string = TAB_HOME;
  @State private colorPop: boolean = false;
  @State private fontMenu: boolean = false;
  @StorageLink('motuToolbarDX') dx: number = 0;
  @StorageLink('motuToolbarDY') dy: number = 0;
  private dragX0: number = 0;
  private dragY0: number = 0;
  private lastKind: string = 'none';

  /** 选中变了：连线 / 容器 / 多选自动切到对应分页；卡片没了就离开“卡片”分页 */
  onSelChange(): void {
    const k: string = this.sel.kind;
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

  onEditingChange(): void {
    if (this.editing) {
      this.tab = TAB_HOME;
    }
  }

  private ctxLabel(): string {
    const k: string = this.sel.kind;
    return k === 'card' ? '卡片' : (k === 'cards' ? '多选' : (k === 'link' ? '连线' : (k === 'frame' ? '容器' : '')));
  }

  /** “开始”能用：编辑中，或选中了卡片 */
  private canFormat(): boolean {
    return this.editing || this.sel.kind === 'card' || this.sel.kind === 'cards';
  }

  private textRuns(): RichRun[] {
    return (this.sel.rich ?? []).filter((r: RichRun) => r.t === 'text');
  }

  private dispSize(): number {
    return this.editing ? this.fmtSize : this.sel.font_size;
  }

  private dispColor(): string {
    return this.editing ? this.fmtColor : this.sel.title_color;
  }

  private dispFont(): string {
    return this.editing ? this.fmtFont : this.sel.title_font;
  }

  private dispBold(): boolean {
    return this.editing ? this.fmtBold : this.sel.title_bold;
  }

  private dispItalic(): boolean {
    const runs: RichRun[] = this.textRuns();
    return this.editing ? this.fmtItalic : runs.length > 0 && runs.every((r: RichRun) => r.italic === true);
  }

  private dispUnderline(): boolean {
    const runs: RichRun[] = this.textRuns();
    return this.editing ? this.fmtUnderline : runs.length > 0 && runs.every((r: RichRun) => r.underline === true);
  }

  /** 切换类（粗 / 斜 / 下划线）：编辑时由会话自己翻转；整卡时按当前显示取反 */
  private toggle(op: string, cur: boolean): void {
    this.onFormat(op, this.editing ? '' : !cur);
  }

  private fontItems(): Array<MenuElement> {
    const out: Array<MenuElement> = [];
    TextStyles.fonts().forEach((f: FontChoice) => {
      out.push({
        value: (this.dispFont() === f.family ? '✓ ' : '') + f.label,
        action: () => {
          this.fontMenu = false;
          this.onFormat('font', f.family);
        }
      });
    });
    return out;
  }

  @Builder
  colorPanel() {
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(TEXT_COLORS, (c: ColorChoice) => {
        Column({ space: 2 }) {
          Stack() {
            Circle()
              .width(28)
              .height(28)
              .fill(c.hex.length > 0 ? c.hex : Colors.textPrimary)
            if (this.dispColor() === c.hex) {
              SymbolGlyph($r('sys.symbol.checkmark'))
                .fontSize(16)
                .fontColor([Color.White])
            }
          }
          Text(c.label)
            .fontSize(10)
            .fontColor(Colors.textSecondary)
        }
        .margin(6)
        .onClick(() => {
          this.colorPop = false;
          this.onFormat('color', c.hex);
        })
      }, (c: ColorChoice) => c.label)
    }
    .width(220)
    .padding(8)
  }

  @Builder
  gap() {
    Divider()
      .vertical(true)
      .height(28)
      .margin({ left: 4, right: 4 })
      .color(Colors.lineSubtle)
  }

  @Builder
  colors(onPick: (name: string) => void) {
    ForEach(CARD_COLORS, (c: CardColor) => {
      Button({ type: ButtonType.Circle, stateEffect: true }) {
      }
      .width(26)
      .height(26)
      .margin({ left: 4, right: 4 })
      .backgroundColor(c.hex)
      .border({ width: this.sel.color === c.name ? 3 : 0, color: '#FFFFFF' })
      .outline({ width: this.sel.color === c.name ? 1.5 : 0, color: c.hex, radius: 15 })
      .focusable(false)
      .accessibilityText(`颜色 ${c.name}`)
      .onClick(() => onPick(c.name))
    }, (c: CardColor) => c.name)
  }

  /** 开始：文字格式 + 公式 */
  @Builder
  homeRow() {
    ToolBtn({
      icon: $r('sys.symbol.character_upper_minus'), label: '缩小', on: this.canFormat(),
      onTap: () => this.onFormat('size', -1)
    })
    Text(`${this.dispSize()}`)
      .fontSize(15)
      .width(34)
      .textAlign(TextAlign.Center)
      .fontColor(this.canFormat() ? Colors.textPrimary : Colors.textTertiary)
    ToolBtn({
      icon: $r('sys.symbol.character_upper_plus'), label: '放大', on: this.canFormat(),
      onTap: () => this.onFormat('size', 1)
    })
    Column() {
      ToolBtn({
        icon: $r('sys.symbol.paintpalette'), label: '颜色', on: this.canFormat(), active: this.dispColor().length > 0,
        tint: this.dispColor(),
        onTap: () => {
          this.colorPop = true;
        }
      })
    }
    .bindPopup(this.colorPop, {
      builder: this.colorPanel(),
      placement: Placement.Top,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.colorPop = false;
        }
      }
    })
    Column() {
      ToolBtn({
        icon: $r('sys.symbol.textformat'), label: TextStyles.fontLabel(this.dispFont()), on: this.canFormat(),
        active: this.dispFont().length > 0,
        onTap: () => {
          this.onFonts();
          this.fontMenu = true;
        }
      })
    }
    .bindMenu(this.fontMenu, this.fontItems(), {
      onDisappear: () => {
        this.fontMenu = false;
      }
    })
    ToolBtn({
      icon: $r('sys.symbol.bold'), label: '粗体', on: this.canFormat(), active: this.dispBold(),
      onTap: () => this.toggle('bold', this.dispBold())
    })
    ToolBtn({
      icon: $r('sys.symbol.italic'), label: '斜体', on: this.canFormat(), active: this.dispItalic(),
      onTap: () => this.toggle('italic', this.dispItalic())
    })
    ToolBtn({
      icon: $r('sys.symbol.underline'), label: '下划线', on: this.canFormat(), active: this.dispUnderline(),
      onTap: () => this.toggle('underline', this.dispUnderline())
    })
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.square_root'), label: '公式', on: this.editing || this.sel.kind === 'card',
      onTap: () => this.onFormula()
    })
  }

  @Builder
  insertRow() {
    ToolBtn({ icon: $r('sys.symbol.rectangle_badge_plus'), label: '新卡片', onTap: () => this.onAdd('card') })
    ToolBtn({
      icon: $r('sys.symbol.arrow_right_to_line'), label: '下游', on: this.sel.kind === 'card',
      onTap: () => this.onAdd('child')
    })
    ToolBtn({
      icon: $r('sys.symbol.arrow_down_and_rectangle'), label: '同级', on: this.sel.kind === 'card',
      onTap: () => this.onAdd('sibling')
    })
    ToolBtn({ icon: $r('sys.symbol.square_dashed'), label: '容器', onTap: () => this.send(EngineCommands.addFrame()) })
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.line_diagonal_arrow'), label: this.linking ? '点目标' : '连线', active: this.linking,
      on: this.sel.kind === 'card', onTap: () => this.onLink()
    })
    ToolBtn({
      icon: $r('sys.symbol.square_root'), label: '公式', on: this.editing || this.sel.kind === 'card',
      onTap: () => this.onFormula()
    })
  }

  @Builder
  cardRow() {
    this.colors((name: string) => this.send(EngineCommands.setCardColor(this.sel.id, name)))
    this.gap()
    ToolBtn({ icon: $r('sys.symbol.square_and_pencil'), label: '编辑', onTap: () => this.onEdit() })
    ToolBtn({
      icon: this.sel.density === 'capsule' ? $r('sys.symbol.rectangle_split_1x2') : $r('sys.symbol.rectangle'),
      label: this.sel.density === 'capsule' ? '展开' : '胶囊',
      onTap: () => this.send(EngineCommands.toggleDensity(this.sel.id))
    })
    if (this.sel.has_children) {
      ToolBtn({
        icon: this.sel.collapsed ? $r('sys.symbol.chevron_down_circle') : $r('sys.symbol.chevron_up_circle'),
        label: this.sel.collapsed ? '展开下游' : '折叠下游', active: this.sel.collapsed,
        onTap: () => this.send(EngineCommands.toggleCollapsed(this.sel.id))
      })
    }
    ToolBtn({
      icon: $r('sys.symbol.plus_square_on_square'), label: '复制',
      onTap: () => this.send(EngineCommands.copySelection())
    })
    ToolBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  multiRow() {
    Text(`已选 ${this.sel.count} 张`)
      .fontSize(12)
      .fontColor(Colors.textSecondary)
      .margin({ left: 6, right: 6 })
    ForEach(ALIGN_ITEMS, (a: AlignItem) => {
      ToolBtn({ icon: a.icon, label: a.label, onTap: () => this.send(EngineCommands.align(a.mode)) })
    }, (a: AlignItem) => a.mode)
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.plus_square_on_square'), label: '复制',
      onTap: () => this.send(EngineCommands.copySelection())
    })
    ToolBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  linkRow() {
    ToolBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'), label: '层级线', active: this.sel.link_kind === 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'tree'))
    })
    ToolBtn({
      icon: $r('sys.symbol.link'), label: '关系线', active: this.sel.link_kind !== 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'rel'))
    })
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.line_diagonal'), label: '无箭头', active: this.sel.arrow === 'none',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'none'))
    })
    ToolBtn({
      icon: $r('sys.symbol.arrow_right'), label: '单向', active: this.sel.arrow === 'to',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'to'))
    })
    ToolBtn({
      icon: $r('sys.symbol.arrow_left_arrow_right'), label: '双向', active: this.sel.arrow === 'both',
      onTap: () => this.send(EngineCommands.setArrow(this.sel.id, 'both'))
    })
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.textformat'), label: '标签', active: this.sel.label.length > 0,
      onTap: () => this.onEdit()
    })
    ToolBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteLink(this.sel.id)) })
  }

  @Builder
  frameRow() {
    this.colors((name: string) => this.send(EngineCommands.setFrameColor(this.sel.id, name)))
    this.gap()
    ToolBtn({ icon: $r('sys.symbol.rename'), label: '重命名', onTap: () => this.onEdit() })
    ToolBtn({
      icon: $r('sys.symbol.square_dashed_and_arrow_turn_up_right'), label: '解散',
      onTap: () => this.send(EngineCommands.dissolveFrame(this.sel.id))
    })
    ToolBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteFrame(this.sel.id)) })
  }

  @Builder
  viewRow() {
    ToolBtn({ icon: $r('sys.symbol.wand_and_stars'), label: '整理', onTap: () => this.send(EngineCommands.tidy()) })
    ToolBtn({ icon: $r('sys.symbol.fullscreen'), label: '适应', onTap: () => this.onFit() })
    this.gap()
    ToolBtn({
      icon: $r('sys.symbol.dot_grid_2x2'), label: '网格吸附', active: this.gridOn,
      onTap: () => this.send(EngineCommands.setGrid(!this.gridOn))
    })
    ToolBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'), label: '带下游', active: this.downstreamOn,
      onTap: () => this.send(EngineCommands.setDownstream(!this.downstreamOn))
    })
  }

  /** 拖动把手：整条工具栏跟着手指走，松手记住位置 */
  @Builder
  grip() {
    Column({ space: 3 }) {
      ForEach([0, 1, 2], (i: number) => {
        Row({ space: 3 }) {
          Circle().width(4).height(4).fill(Colors.textTertiary)
          Circle().width(4).height(4).fill(Colors.textTertiary)
        }
      }, (i: number) => `${i}`)
    }
    .width(30)
    .height(34)
    .justifyContent(FlexAlign.Center)
    .accessibilityText('拖动工具栏')
    .gesture(PanGesture({ distance: 1 })
      .onActionStart(() => {
        this.dragX0 = this.dx;
        this.dragY0 = this.dy;
      })
      .onActionUpdate((e: GestureEvent) => {
        const limX: number = Math.max(0, this.maxWidth / 2 - 60);
        this.dx = Math.max(-limX, Math.min(limX, this.dragX0 + e.offsetX));
        this.dy = Math.max(-(this.areaH - 150), Math.min(0, this.dragY0 + e.offsetY));
      }))
  }

  build() {
    Column({ space: 2 }) {
      Row({ space: 2 }) {
        this.grip()
        TabChip({ text: '开始', active: this.tab === TAB_HOME, onTap: () => {
          this.tab = TAB_HOME;
        } })
        TabChip({ text: '插入', active: this.tab === TAB_INSERT, onTap: () => {
          this.tab = TAB_INSERT;
        } })
        if (this.ctxLabel().length > 0) {
          TabChip({ text: this.ctxLabel(), active: this.tab === TAB_CTX, onTap: () => {
            this.tab = TAB_CTX;
          } })
        }
        TabChip({ text: '视图', active: this.tab === TAB_VIEW, onTap: () => {
          this.tab = TAB_VIEW;
        } })
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.undo'))
            .fontSize(20)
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
            .fontSize(20)
            .fontColor([this.canRedo ? Colors.textPrimary : Colors.textTertiary])
        }
        .width(36)
        .height(36)
        .backgroundColor(Color.Transparent)
        .enabled(this.canRedo)
        .focusable(false)
        .accessibilityText('重做')
        .onClick(() => this.onRedo())
        if (this.editing) {
          Button('完成', { type: ButtonType.Capsule, stateEffect: true })
            .fontSize(14)
            .height(32)
            .margin({ left: 4 })
            .focusable(false)
            .onClick(() => this.onDone())
        }
      }
      .width('100%')

      Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Center, alignItems: ItemAlign.Center }) {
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
      .constraintSize({ minHeight: 52 })
    }
    .constraintSize({ maxWidth: this.maxWidth })
    .padding({ left: 8, right: 12, top: 6, bottom: 6 })
    .borderRadius(24)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
    .offset({ x: this.dx, y: this.dy })
  }
}
