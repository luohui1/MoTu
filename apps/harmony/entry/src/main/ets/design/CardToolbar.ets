/*
 * 导图卡片工具栏：与手写工具栏（InkToolbar）同一形式——底部居中白色圆角浮层，两行。
 *   上一行常用：撤销 / 重做 · 新卡片 / 下游 / 同级 / 容器 · 整理 / 适应全图；
 *   下一行随选中变化：卡片（颜色 · 密度 · 内容 · 标题 · 文字（标题字号 / 颜色 / 字体 / 加粗） · 公式 · 连线 · 折叠 · 复制 · 删除）、多选（对齐 / 等距 / 等宽 · 删除）、
 *   连线（层级 / 关系 · 无箭头 / 单向 / 双向 · 标签 · 删除）、容器（颜色 · 重命名 · 解散 · 删除）、
 *   没选中（网格吸附 · 带下游 · 操作提示）。
 * 取代原来浮在卡片上方的气泡（用户反馈：要一个工具栏做精细控制）。
 * 系统 Button + SymbolGlyph + Text 组合；高级组件 ToolBar 是整条底栏一行的形态，放不下按选中切换的第二行。
 */
import { SelInfo } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { Colors, Radius } from './Tokens';
import { ColorChoice, DEFAULT_FAMILY, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';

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

class FontSize {
  label: string;
  size: number;

  constructor(label: string, size: number) {
    this.label = label;
    this.size = size;
  }
}

/** 卡片标题字号（逻辑像素） */
const FONT_SIZES: FontSize[] = [new FontSize('小', 13), new FontSize('标准', 15), new FontSize('大', 18),
  new FontSize('特大', 22), new FontSize('标题', 28)];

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
  onTap: () => void = () => {
  };

  build() {
    Button({ type: ButtonType.Normal, stateEffect: true }) {
      Column({ space: 2 }) {
        SymbolGlyph(this.icon)
          .fontSize(22)
          .fontColor([this.active ? Colors.accent : (this.on ? Colors.textPrimary : Colors.textTertiary)])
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
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** “文字”面板里的一个选项块 */
@Component
struct StyleChip {
  @Prop text: string = '';
  @Prop active: boolean = false;
  @Prop fontFamily: string = '';
  @Prop bold: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Text(this.text)
      .fontSize(14)
      .fontFamily(this.fontFamily.length > 0 ? this.fontFamily : DEFAULT_FAMILY)
      .fontWeight(this.bold ? FontWeight.Bold : FontWeight.Normal)
      .fontColor(this.active ? Colors.accent : Colors.textPrimary)
      .padding({ left: 10, right: 10, top: 6, bottom: 6 })
      .borderRadius(Radius.pill)
      .backgroundColor(this.active ? Colors.accentSoft : Colors.glassFill)
      .onClick(() => this.onTap())
  }
}

@Component
export struct CardToolbar {
  @Prop sel: SelInfo = new SelInfo();
  @Prop gridOn: boolean = true;
  @Prop downstreamOn: boolean = false;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  /** 可用宽度（放不下时按钮折行） */
  @Prop maxWidth: number = 800;
  send: (json: string) => void = (json: string) => {
  };
  onUndo: () => void = () => {
  };
  onRedo: () => void = () => {
  };
  /** card：视口中央新卡片；child / sibling：选中卡片的下游 / 同级（新建后直接编辑标题） */
  onAdd: (kind: string) => void = (kind: string) => {
  };
  /** 编辑选中的卡片标题 / 容器名 / 连线标签 */
  onEdit: () => void = () => {
  };
  onBody: () => void = () => {
  };
  /** 打开公式编辑面板（文档/04 3.2） */
  onFormula: () => void = () => {
  };
  /** 连线：点一下进入“选目标卡片”，再点一下取消 */
  @Prop linking: boolean = false;
  onLink: () => void = () => {
  };
  onFit: () => void = () => {
  };
  /** 打开“文字”面板前（外层借机读系统字体表） */
  onTextStyle: () => void = () => {
  };
  /** 标题“文字”面板（字号 / 颜色 / 字体 / 加粗；bindPopup 受控显示） */
  @State private textPop: boolean = false;

  /** 标题“文字”面板：改了立刻生效，面板不关，可以连着调 */
  @Builder
  titleTextPanel() {
    Column({ space: 10 }) {
      Text('标题文字')
        .fontSize(13)
        .fontColor(Colors.textSecondary)
      Row({ space: 6 }) {
        ForEach(FONT_SIZES, (f: FontSize) => {
          StyleChip({
            text: f.label, active: this.sel.font_size === f.size,
            onTap: () => this.send(EngineCommands.setCardFontSize(this.sel.id, f.size))
          })
        }, (f: FontSize) => f.label)
      }
      Row({ space: 4 }) {
        ForEach(TEXT_COLORS, (c: ColorChoice) => {
          Stack() {
            Circle()
              .width(26)
              .height(26)
              .fill(c.hex.length > 0 ? c.hex : Colors.textPrimary)
            if (this.sel.title_color === c.hex) {
              SymbolGlyph($r('sys.symbol.checkmark'))
                .fontSize(15)
                .fontColor([Color.White])
            }
          }
          .padding(3)
          .accessibilityText(`标题颜色 ${c.label}`)
          .onClick(() => this.send(EngineCommands.setCardTitleStyle(this.sel.id, c.hex)))
        }, (c: ColorChoice) => c.label)
      }
      Row({ space: 6 }) {
        ForEach(TextStyles.fonts(), (f: FontChoice) => {
          StyleChip({
            text: f.label, active: this.sel.title_font === f.family, fontFamily: f.family,
            onTap: () => this.send(EngineCommands.setCardTitleStyle(this.sel.id, undefined, f.family))
          })
        }, (f: FontChoice) => f.label)
        StyleChip({
          text: '加粗', active: this.sel.title_bold, bold: true,
          onTap: () => this.send(EngineCommands.setCardTitleStyle(this.sel.id, undefined, undefined, !this.sel.title_bold))
        })
      }
      Text('正文的样式在“内容”里改：选中文字后用格式栏')
        .fontSize(11)
        .fontColor(Colors.textTertiary)
    }
    .alignItems(HorizontalAlign.Start)
    .padding(14)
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
      .accessibilityText(`颜色 ${c.name}`)
      .onClick(() => onPick(c.name))
    }, (c: CardColor) => c.name)
  }

  @Builder
  cardRow() {
    this.colors((name: string) => this.send(EngineCommands.setCardColor(this.sel.id, name)))
    this.gap()
    ToolBtn({
      icon: this.sel.density === 'capsule' ? $r('sys.symbol.rectangle_split_1x2') : $r('sys.symbol.rectangle'),
      label: this.sel.density === 'capsule' ? '展开' : '胶囊',
      onTap: () => this.send(EngineCommands.toggleDensity(this.sel.id))
    })
    ToolBtn({
      icon: $r('sys.symbol.doc_plaintext'), label: '内容', active: this.sel.body.length > 0,
      onTap: () => this.onBody()
    })
    ToolBtn({ icon: $r('sys.symbol.square_and_pencil'), label: '标题', onTap: () => this.onEdit() })
    Column() {
      ToolBtn({
        icon: $r('sys.symbol.textformat_size_square'), label: '文字',
        active: this.sel.font_size !== 15 || this.sel.title_color.length > 0 || this.sel.title_font.length > 0 ||
          this.sel.title_bold,
        onTap: () => {
          this.onTextStyle();
          this.textPop = true;
        }
      })
    }
    .bindPopup(this.textPop, {
      builder: this.titleTextPanel(),
      placement: Placement.Top,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.textPop = false;
        }
      }
    })
    ToolBtn({
      icon: $r('sys.symbol.square_root'), label: '公式', active: (this.sel.formula ?? '').length > 0,
      onTap: () => this.onFormula()
    })
    ToolBtn({
      icon: $r('sys.symbol.line_diagonal_arrow'), label: this.linking ? '点目标' : '连线', active: this.linking,
      onTap: () => this.onLink()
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
  emptyRow() {
    ToolBtn({
      icon: $r('sys.symbol.dot_grid_2x2'), label: '网格吸附', active: this.gridOn,
      onTap: () => this.send(EngineCommands.setGrid(!this.gridOn))
    })
    ToolBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'), label: '带下游', active: this.downstreamOn,
      onTap: () => this.send(EngineCommands.setDownstream(!this.downstreamOn))
    })
    this.gap()
    Text('点卡片选中 · 拖四向箭头移动 · 拖蓝色圆点连线 · 双击空白新建')
      .fontSize(12)
      .fontColor(Colors.textSecondary)
      .margin({ left: 6, right: 6 })
  }

  build() {
    Column({ space: 4 }) {
      Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Center, alignItems: ItemAlign.Center }) {
        ToolBtn({ icon: $r('sys.symbol.undo'), label: '撤销', on: this.canUndo, onTap: () => this.onUndo() })
        ToolBtn({ icon: $r('sys.symbol.redo'), label: '重做', on: this.canRedo, onTap: () => this.onRedo() })
        this.gap()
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
        ToolBtn({ icon: $r('sys.symbol.wand_and_stars'), label: '整理', onTap: () => this.send(EngineCommands.tidy()) })
        ToolBtn({ icon: $r('sys.symbol.fullscreen'), label: '适应', onTap: () => this.onFit() })
      }

      Divider()
        .color(Colors.lineSubtle)

      Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Center, alignItems: ItemAlign.Center }) {
        if (this.sel.kind === 'card') {
          this.cardRow()
        } else if (this.sel.kind === 'cards') {
          this.multiRow()
        } else if (this.sel.kind === 'link') {
          this.linkRow()
        } else if (this.sel.kind === 'frame') {
          this.frameRow()
        } else {
          this.emptyRow()
        }
      }
      .constraintSize({ minHeight: 52 })
    }
    .constraintSize({ maxWidth: this.maxWidth })
    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
    .borderRadius(28)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
  }
}
