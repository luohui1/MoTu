/*
 * 笔记工具栏：导图只有这一条，贴在标题栏下面（不悬浮、不分页；原来的底部工具条已并进来，用户反馈“上下两条重复”）。
 *   左：工具 —— 选择 / 笔（已在用笔时再点一下展开笔的设置）；
 *   中：新卡片 / 容器，后面跟着选中的东西变：
 *       卡片：下游 / 同级 / 连线 · 颜色 / 文字（字号、颜色、字体、粗斜下划线，整张卡片）/ 手写 / 公式 · 删除；
 *       多选：对齐（菜单）· 删除；连线：线型 / 箭头（菜单）/ 标签 · 删除；容器：颜色 / 重命名 / 解散 · 删除；
 *     放不下时这一段左右滑；
 *   右：撤销 / 重做 / 更多（复制、胶囊、折叠下游、整理、适应全图、网格、带下游、批注、导出）。
 * 按钮是系统 Button + SymbolGlyph + 小字（与系统 ToolBar 同样的图标在上、字在下）。
 */
import { SelInfo, RichRun } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { MapTool } from './MapToolbar';
import { Colors, Radius } from './Tokens';
import { ColorChoice, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';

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

  constructor(mode: string, label: string) {
    this.mode = mode;
    this.label = label;
  }
}

/** 多选对齐：左 / 水平居中 / 右 / 上 / 垂直居中 / 下 / 横向等距 / 纵向等距 / 等宽 */
const ALIGN_ITEMS: AlignItem[] = [
  new AlignItem('left', '左对齐'), new AlignItem('hcenter', '水平居中'), new AlignItem('right', '右对齐'),
  new AlignItem('top', '顶对齐'), new AlignItem('vcenter', '垂直居中'), new AlignItem('bottom', '底对齐'),
  new AlignItem('hdist', '横向等距'), new AlignItem('vdist', '纵向等距'), new AlignItem('samew', '等宽')
];

const BTN_W: number = 46;
const BTN_H: number = 46;
export const NOTE_BAR_H: number = 52;

/**
 * 一个工具按钮：图标在上、小字在下。做成子组件而不是 @Builder：@Builder 按值传的参数在状态变化后不会刷新
 * （真机上选中卡片后“下游 / 同级”仍是灰的），@Prop 会。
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

/** 只有图标的按钮（撤销 / 重做 / 更多） */
@Component
struct IconBtn {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop on: boolean = true;
  onTap: () => void = () => {
  };

  build() {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(this.icon)
        .fontSize(20)
        .fontColor([this.on ? Colors.textPrimary : Colors.textTertiary])
    }
    .width(40)
    .height(40)
    .backgroundColor(Color.Transparent)
    .enabled(this.on)
    .focusable(false)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

@Component
export struct NoteToolbar {
  @Prop sel: SelInfo = new SelInfo();
  @Prop tool: MapTool = MapTool.Pen;
  @Prop gridOn: boolean = true;
  @Prop downstreamOn: boolean = false;
  @Prop annotationsOn: boolean = true;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  /** 连线：点一下进入“选目标卡片”，再点一下取消 */
  @Prop linking: boolean = false;
  /** 手写面板开着、开在哪一页（0 手写 / 1 公式） */
  @Prop inking: boolean = false;
  @Prop inkMode: number = 0;
  /** 手写编辑中选中了一段字：“文字”只改这一段，显示的也是这一段的样式（selStyle） */
  @Prop textSel: boolean = false;
  @Prop selStyle: RichRun = new RichRun();
  /** 每选中一次 +1：自动弹出文字样式面板（用户：选中后应该自动弹出来格式） */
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
  /** 打开文字样式前（外层读系统字体表） */
  onFonts: () => void = () => {
  };
  /** 整张卡片的文字样式：size（+1 / -1）| color | font | bold / italic / underline（引擎 card_style） */
  onTextStyle: (op: string, value: string | number | boolean) => void =
    (op: string, value: string | number | boolean) => {
    };
  @State private swatchPop: boolean = false;
  @State private stylePop: boolean = false;
  @State private alignMenu: boolean = false;
  @State private kindMenu: boolean = false;
  @State private arrowMenu: boolean = false;
  @State private moreMenu: boolean = false;

  onSelRev(): void {
    if (this.textSel) {
      this.onFonts();
      this.stylePop = true;
    }
  }

  private isCard(): boolean {
    return this.sel.kind === 'card';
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

  /** 卡片 / 容器当前颜色（没设过时显示浅灰） */
  private swatchHex(): string {
    const c: CardColor | undefined = CARD_COLORS.find((x: CardColor) => x.name === this.sel.color);
    return c !== undefined ? c.hex : '';
  }

  private pickSwatch(name: string): void {
    this.swatchPop = false;
    if (this.sel.kind === 'frame') {
      this.send(EngineCommands.setFrameColor(this.sel.id, name));
    } else {
      this.send(EngineCommands.setCardColor(this.sel.id, name));
    }
  }

  private alignItems(): Array<MenuElement> {
    return ALIGN_ITEMS.map((a: AlignItem) => {
      const m: MenuElement = {
        value: a.label,
        action: () => {
          this.alignMenu = false;
          this.send(EngineCommands.align(a.mode));
        }
      };
      return m;
    });
  }

  private kindItems(): Array<MenuElement> {
    const tree: boolean = this.sel.link_kind === 'tree';
    return [
      {
        value: (tree ? '✓ ' : '') + '层级线（上下游）', action: () => {
          this.kindMenu = false;
          this.send(EngineCommands.setLinkKind(this.sel.id, 'tree'));
        }
      },
      {
        value: (tree ? '' : '✓ ') + '关系线', action: () => {
          this.kindMenu = false;
          this.send(EngineCommands.setLinkKind(this.sel.id, 'rel'));
        }
      }
    ];
  }

  private arrowItems(): Array<MenuElement> {
    const a: string = this.sel.arrow ?? '';
    return [
      {
        value: (a === 'none' ? '✓ ' : '') + '无箭头', action: () => {
          this.arrowMenu = false;
          this.send(EngineCommands.setArrow(this.sel.id, 'none'));
        }
      },
      {
        value: (a === 'to' ? '✓ ' : '') + '单向箭头', action: () => {
          this.arrowMenu = false;
          this.send(EngineCommands.setArrow(this.sel.id, 'to'));
        }
      },
      {
        value: (a === 'both' ? '✓ ' : '') + '双向箭头', action: () => {
          this.arrowMenu = false;
          this.send(EngineCommands.setArrow(this.sel.id, 'both'));
        }
      }
    ];
  }

  private moreItems(): Array<MenuElement> {
    const out: Array<MenuElement> = [];
    const add = (label: string, act: () => void) => {
      out.push({
        value: label, action: () => {
          this.moreMenu = false;
          act();
        }
      });
    };
    if (this.isCard() || this.sel.kind === 'cards') {
      add('复制', () => this.send(EngineCommands.copySelection()));
    }
    if (this.isCard()) {
      add(this.sel.density === 'capsule' ? '展开成卡片' : '收成胶囊',
        () => this.send(EngineCommands.toggleDensity(this.sel.id)));
      if (this.sel.has_children) {
        add(this.sel.collapsed ? '展开下游' : '折叠下游', () => this.send(EngineCommands.toggleCollapsed(this.sel.id)));
      }
    }
    add('整理排版', () => this.send(EngineCommands.tidy()));
    add('适应全图', () => this.onFit());
    add(this.gridOn ? '关闭网格吸附' : '打开网格吸附', () => this.send(EngineCommands.setGrid(!this.gridOn)));
    add(this.downstreamOn ? '拖动时不带下游' : '拖动时带上下游', () => this.send(EngineCommands.setDownstream(!this.downstreamOn)));
    add(this.annotationsOn ? '隐藏批注' : '显示批注', () => this.send(EngineCommands.setAnnotations(!this.annotationsOn)));
    add('导出', () => this.onExport());
    return out;
  }

  @Builder
  divider() {
    Divider()
      .vertical(true)
      .height(26)
      .margin({ left: 3, right: 3 })
      .color(Colors.lineSubtle)
  }

  /** 卡片 / 容器颜色面板 */
  @Builder
  swatchPanel() {
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(CARD_COLORS, (c: CardColor) => {
        Stack() {
          Circle()
            .width(30)
            .height(30)
            .fill(c.hex)
          if (this.sel.color === c.name) {
            SymbolGlyph($r('sys.symbol.checkmark'))
              .fontSize(16)
              .fontColor([Color.White])
          }
        }
        .margin(6)
        .accessibilityText(`颜色 ${c.name}`)
        .onClick(() => this.pickSwatch(c.name))
      }, (c: CardColor) => c.name)
    }
    .width(184)
    .padding(8)
  }

  @Builder
  styleToggle(label: string, on: boolean, op: string) {
    Text(label)
      .fontSize(16)
      .fontWeight(op === 'bold' ? FontWeight.Bold : FontWeight.Normal)
      .fontStyle(op === 'italic' ? FontStyle.Italic : FontStyle.Normal)
      .decoration({ type: op === 'underline' ? TextDecorationType.Underline : TextDecorationType.None })
      .fontColor(on ? Colors.accent : Colors.textPrimary)
      .textAlign(TextAlign.Center)
      .width(44)
      .height(36)
      .borderRadius(10)
      .backgroundColor(on ? Colors.accentSoft : Colors.bgMap)
      .onClick(() => this.onTextStyle(op, !on))
  }

  /** 文字样式面板：选中了字时只改选中的这一段，否则改整张卡片（标题和正文一起） */
  @Builder
  stylePanel() {
    Column({ space: 12 }) {
      Text(this.textSel ? (this.selStyle.t === 'math' ? '改选中的公式（只能改大小）' : '改选中的字') :
        '改整张卡片（在卡片文字上拖一下可只选一段，点公式可单独改公式）')
        .fontSize(12)
        .fontColor(this.textSel ? Colors.accent : Colors.textSecondary)
        .width('100%')
      Row({ space: 8 }) {
        Text('字号')
          .fontSize(13)
          .fontColor(Colors.textSecondary)
          .layoutWeight(1)
        Button('A−', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(14)
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.bgMap)
          .height(32)
          .onClick(() => this.onTextStyle('size', -1))
        Text(`${this.dispSize()}`)
          .fontSize(15)
          .width(30)
          .textAlign(TextAlign.Center)
        Button('A+', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(14)
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.bgMap)
          .height(32)
          .onClick(() => this.onTextStyle('size', 1))
      }
      .width('100%')

      Row({ space: 8 }) {
        this.styleToggle('B', this.dispBold(), 'bold')
        this.styleToggle('I', this.dispItalic(), 'italic')
        this.styleToggle('U', this.dispUnderline(), 'underline')
      }
      .width('100%')

      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(TEXT_COLORS, (c: ColorChoice) => {
          Stack() {
            Circle()
              .width(26)
              .height(26)
              .fill(c.hex.length > 0 ? c.hex : Colors.textPrimary)
            if (this.dispColor() === c.hex) {
              SymbolGlyph($r('sys.symbol.checkmark'))
                .fontSize(14)
                .fontColor([Color.White])
            }
          }
          .margin(4)
          .accessibilityText(c.label)
          .onClick(() => this.onTextStyle('color', c.hex))
        }, (c: ColorChoice) => c.label)
      }
      .width('100%')

      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(TextStyles.fonts(), (f: FontChoice) => {
          Text(f.label)
            .fontSize(13)
            .fontColor(this.dispFont() === f.family ? Colors.accent : Colors.textPrimary)
            .padding({ left: 10, right: 10, top: 6, bottom: 6 })
            .margin(3)
            .borderRadius(Radius.pill)
            .backgroundColor(this.dispFont() === f.family ? Colors.accentSoft : Colors.bgMap)
            .onClick(() => this.onTextStyle('font', f.family))
        }, (f: FontChoice) => f.label)
      }
      .width('100%')
    }
    .width(264)
    .padding(14)
  }

  @Builder
  cardRow() {
    BarBtn({ icon: $r('sys.symbol.arrow_right_to_line'), label: '下游', onTap: () => this.onAdd('child') })
    BarBtn({ icon: $r('sys.symbol.arrow_down_and_rectangle'), label: '同级', onTap: () => this.onAdd('sibling') })
    BarBtn({
      icon: $r('sys.symbol.line_diagonal_arrow'), label: this.linking ? '点目标' : '连线', active: this.linking,
      onTap: () => this.onLink()
    })
    this.divider()
    Column() {
      BarBtn({
        icon: $r('sys.symbol.circle_fill'), label: '颜色', tint: this.swatchHex(),
        onTap: () => {
          this.swatchPop = true;
        }
      })
    }
    .bindPopup(this.swatchPop, {
      builder: this.swatchPanel(),
      placement: Placement.Bottom,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.swatchPop = false;
        }
      }
    })
    Column() {
      BarBtn({
        icon: $r('sys.symbol.textformat'), label: this.textSel ? '选中文字' : '文字', active: this.textSel,
        onTap: () => {
          this.onFonts();
          this.stylePop = true;
        }
      })
    }
    .bindPopup(this.stylePop, {
      builder: this.stylePanel(),
      placement: Placement.Bottom,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.stylePop = false;
        }
      }
    })
    BarBtn({
      icon: $r('sys.symbol.hand_draw'), label: '手写', active: this.inking && this.inkMode === 0,
      onTap: () => this.onInk(0)
    })
    BarBtn({
      icon: $r('sys.symbol.square_root'), label: '公式', active: this.inking && this.inkMode === 1,
      onTap: () => this.onInk(1)
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  multiRow() {
    Column() {
      BarBtn({
        icon: $r('sys.symbol.align_left'), label: '对齐', onTap: () => {
          this.alignMenu = true;
        }
      })
    }
    .bindMenu(this.alignMenu, this.alignItems(), {
      onDisappear: () => {
        this.alignMenu = false;
      }
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteSelection()) })
  }

  @Builder
  linkRow() {
    Column() {
      BarBtn({
        icon: $r('sys.symbol.arrow_triangle_merge'), label: '线型', onTap: () => {
          this.kindMenu = true;
        }
      })
    }
    .bindMenu(this.kindMenu, this.kindItems(), {
      onDisappear: () => {
        this.kindMenu = false;
      }
    })
    Column() {
      BarBtn({
        icon: $r('sys.symbol.arrow_right'), label: '箭头', onTap: () => {
          this.arrowMenu = true;
        }
      })
    }
    .bindMenu(this.arrowMenu, this.arrowItems(), {
      onDisappear: () => {
        this.arrowMenu = false;
      }
    })
    BarBtn({
      icon: $r('sys.symbol.textformat'), label: '标签', active: (this.sel.label ?? '').length > 0,
      onTap: () => this.onEdit()
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteLink(this.sel.id)) })
  }

  @Builder
  frameRow() {
    Column() {
      BarBtn({
        icon: $r('sys.symbol.circle_fill'), label: '颜色', tint: this.swatchHex(),
        onTap: () => {
          this.swatchPop = true;
        }
      })
    }
    .bindPopup(this.swatchPop, {
      builder: this.swatchPanel(),
      placement: Placement.Bottom,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.swatchPop = false;
        }
      }
    })
    BarBtn({ icon: $r('sys.symbol.rename'), label: '重命名', onTap: () => this.onEdit() })
    BarBtn({
      icon: $r('sys.symbol.square_dashed_and_arrow_turn_up_right'), label: '解散',
      onTap: () => this.send(EngineCommands.dissolveFrame(this.sel.id))
    })
    this.divider()
    BarBtn({ icon: $r('sys.symbol.trash'), label: '删除', onTap: () => this.send(EngineCommands.deleteFrame(this.sel.id)) })
  }

  build() {
    Row() {
      // 工具
      BarBtn({
        icon: $r('sys.symbol.arrow_up_left'), label: '选择', active: this.tool === MapTool.Select,
        onTap: () => this.onSelect()
      })
      BarBtn({
        icon: $r('sys.symbol.pen_tip'), label: '笔', active: this.tool === MapTool.Pen,
        onTap: () => this.onPen()
      })
      this.divider()

      // 新建 + 跟着选中变的操作（放不下时左右滑）
      Scroll() {
        Row() {
          BarBtn({ icon: $r('sys.symbol.rectangle_badge_plus'), label: '卡片', onTap: () => this.onAdd('card') })
          BarBtn({ icon: $r('sys.symbol.square_dashed'), label: '容器', onTap: () => this.onAddFrame() })
          if (this.sel.kind !== 'none' && this.sel.kind !== undefined) {
            this.divider()
          }
          if (this.sel.kind === 'card') {
            this.cardRow()
          } else if (this.sel.kind === 'cards') {
            this.multiRow()
          } else if (this.sel.kind === 'link') {
            this.linkRow()
          } else if (this.sel.kind === 'frame') {
            this.frameRow()
          }
        }
        .height(BTN_H)
        .constraintSize({ minWidth: '100%' })
        .justifyContent(FlexAlign.Start)
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .layoutWeight(1)
      .height(BTN_H)

      // 撤销 / 重做 / 更多
      this.divider()
      IconBtn({ icon: $r('sys.symbol.undo'), label: '撤销', on: this.canUndo, onTap: () => this.onUndo() })
      IconBtn({ icon: $r('sys.symbol.redo'), label: '重做', on: this.canRedo, onTap: () => this.onRedo() })
      Column() {
        IconBtn({
          icon: $r('sys.symbol.more'), label: '更多', onTap: () => {
            this.moreMenu = true;
          }
        })
      }
      .bindMenu(this.moreMenu, this.moreItems(), {
        onDisappear: () => {
          this.moreMenu = false;
        }
      })
    }
    .width('100%')
    .height(NOTE_BAR_H)
    .padding({ left: 6, right: 6 })
    .backgroundColor(Colors.bgContent)
    .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })
  }
}
