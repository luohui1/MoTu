/*
 * 导图控制栏与近场悬浮操作体系（2026-11 全面重设计）：
 *   1. NoteToolbar：精简单行控制条（46vp 高），消除原本 88vp 双层跳动功能区；
 *      左侧 [导图 | 批注] 模式分段开关，中间常用建卡与布局动作，右侧适应全图与视图/主题菜单。
 *   2. MapContextBar：选中卡片 / 多选 / 连线 / 容器时在目标近场浮出的高颜值毛玻璃胶囊条，
 *      常用操作（样式 / 编辑 / +子级 / +同级 / 连线 / 手写 / 图片 / 折叠 / 复制 / 删除）一触即达，
 *      处于批注画笔模式或拖动缩放时自动隐藏，不遮挡书写。
 *   3. CardStylePanel：一体化“卡片样式与文字”弹出面板，把原本分散的卡片配色、6 种形状、填充、
 *      边框、进线虚实与粗细、字号跳档、B/I/U、9 色文字、系统字体合并成清晰有序的三段式面板。
 */
import { RichRun, SelInfo } from '../engine/CanvasState';
import { EngineCommands } from '../engine/EngineCommands';
import { MapTool } from './MapToolbar';
import { Colors, Motion, Radius } from './Tokens';
import { NAMED_COLORS, NamedColor, namedColor } from './Palette';
import { ColorChoice, DEFAULT_FAMILY, FONT_SIZES, FontChoice, TEXT_COLORS, TextStyles } from '../engine/TextStyles';
import { AppModel, ViewMode } from '../model/AppModel';
import { AppActions } from '../model/AppActions';
import { ThemeInfo } from '../engine/AssetCatalog';
import { OUTLINE_W } from '../engine/OutlinePanel';

class StyleOpt {
  value: string;
  label: string;

  constructor(value: string, label: string) {
    this.value = value;
    this.label = label;
  }
}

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

const SHAPES: StyleOpt[] = [
  new StyleOpt('', '圆角矩形'),
  new StyleOpt('rect', '矩形'),
  new StyleOpt('pill', '胶囊'),
  new StyleOpt('ellipse', '椭圆'),
  new StyleOpt('underline', '下划线'),
  new StyleOpt('none', '无边框')
];

const FILLS: StyleOpt[] = [
  new StyleOpt('', '浅色填充'),
  new StyleOpt('solid', '实色填充'),
  new StyleOpt('none', '无填充')
];

const BORDERS: StyleOpt[] = [
  new StyleOpt('0', '无边线'),
  new StyleOpt('1', '1 px'),
  new StyleOpt('2', '2 px')
];

const LINE_WIDTHS: number[] = [1, 2, 3];

const ALIGN_ITEMS: AlignItem[] = [
  new AlignItem('left', '左对齐', $r('sys.symbol.align_left')),
  new AlignItem('hcenter', '水平居中', $r('sys.symbol.align_center')),
  new AlignItem('right', '右对齐', $r('sys.symbol.align_right')),
  new AlignItem('top', '顶对齐', $r('sys.symbol.align_top')),
  new AlignItem('vcenter', '垂直居中', $r('sys.symbol.align_middle')),
  new AlignItem('bottom', '底对齐', $r('sys.symbol.align_bottom')),
  new AlignItem('hdist', '横向等距', $r('sys.symbol.dot_grid_2x1')),
  new AlignItem('vdist', '纵向等距', $r('sys.symbol.dot_grid_1x2')),
  new AlignItem('samew', '等宽', $r('sys.symbol.adapt_window_width'))
];

const BAR_HEIGHT: number = 46;
const SEG_SHADOW_ON: ShadowOptions = { radius: 4, color: '#1F0F172A', offsetY: 1 };
const SEG_SHADOW_OFF: ShadowOptions = { radius: 0, color: Color.Transparent };

@Builder
function emptyMenuBuilder() {
}

/** 分段开关的一项（子组件保证状态刷新） */
@Component
struct ModeSegItem {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 5 }) {
      SymbolGlyph(this.icon)
        .fontSize(15)
        .fontColor([this.active ? Colors.accent : Colors.textSecondary])
      Text(this.label)
        .fontSize(13)
        .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.active ? Colors.textPrimary : Colors.textSecondary)
    }
    .height(28)
    .padding({ left: 12, right: 12 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.active ? Colors.bgContent : Color.Transparent)
    .shadow(this.active ? SEG_SHADOW_ON : SEG_SHADOW_OFF)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/** [导图 | 批注] 模式分段胶囊 */
@Component
struct ModeSwitch {
  @Prop penActive: boolean = false;
  onSelect: () => void = () => {
  };
  onPen: () => void = () => {
  };

  build() {
    Row({ space: 2 }) {
      ModeSegItem({
        icon: $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'),
        label: '导图',
        active: !this.penActive,
        onTap: () => this.onSelect()
      })
      ModeSegItem({
        icon: $r('sys.symbol.pen_tip'),
        label: '批注',
        active: this.penActive,
        onTap: () => this.onPen()
      })
    }
    .padding(3)
    .borderRadius(Radius.pill)
    .backgroundColor(Colors.bgCanvas)
    .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.pill })
  }
}

/** 顶栏单行轻按钮（图标 + 可选短标签） */
@Component
struct TopBarActionBtn {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop active: boolean = false;
  @Prop isEnabled: boolean = true;
  @Prop hasMenu: boolean = false;
  @BuilderParam menu: () => void = emptyMenuBuilder;
  @State private pressed: boolean = false;
  onTap: () => void = () => {
  };

  @Builder
  body() {
    Row({ space: 5 }) {
      SymbolGlyph(this.icon)
        .fontSize(17)
        .fontColor([this.active ? Colors.accent : (this.isEnabled ? Colors.textPrimary : Colors.textTertiary)])
      if (this.label.length > 0) {
        Text(this.label)
          .fontSize(13)
          .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
          .fontColor(this.active ? Colors.accent : (this.isEnabled ? Colors.textPrimary : Colors.textTertiary))
          .maxLines(1)
      }
      if (this.hasMenu) {
        SymbolGlyph($r('sys.symbol.chevron_down'))
          .fontSize(11)
          .fontColor([Colors.textSecondary])
      }
    }
    .height(32)
    .padding({ left: 10, right: 10 })
    .borderRadius(Radius.sm)
    .backgroundColor(this.active ? Colors.accentSoft : (this.pressed ? Colors.bgCanvas : Color.Transparent))
    .opacity(this.isEnabled ? 1 : 0.4)
    .scale({ x: this.pressed ? 0.96 : 1, y: this.pressed ? 0.96 : 1 })
    .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
    .enabled(this.isEnabled)
    .accessibilityText(this.label)
    .onTouch((e: TouchEvent) => {
      if (e.type === TouchType.Down) {
        this.pressed = true;
      } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
        this.pressed = false;
      }
    })
  }

  build() {
    if (this.hasMenu) {
      Row() {
        this.body()
      }
      .bindMenu(this.menu)
    } else {
      Row() {
        this.body()
      }
      .onClick(() => this.onTap())
    }
  }
}

/**
 * 导图控制栏（单行 46vp）：
 *   左侧：导图 / 批注 模式切换；
 *   中间：新卡片 · 加容器 · 自动整理 · 大纲；
 *   右侧：适应全图 · 主题与视图（含聚焦分支 / 缩略图 / 网格吸附 / 连带下游 / 显示批注 / 导出 / 8 套主题）。
 */
@Component
export struct NoteToolbar {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @Prop sel: SelInfo = new SelInfo();
  @Prop tool: MapTool = MapTool.Select;
  @Prop gridOn: boolean = true;
  @Prop downstreamOn: boolean = false;
  @Prop minimapOn: boolean = false;
  @Prop annotationsOn: boolean = true;
  @Prop canUndo: boolean = false;
  @Prop canRedo: boolean = false;
  @Prop linking: boolean = false;
  @Prop inking: boolean = false;
  @Prop inkMode: number = 0;
  @Prop textSel: boolean = false;
  @Prop selStyle: RichRun = new RichRun();
  @Prop selRev: number = 0;
  send: (json: string) => void = () => {
  };
  onSelect: () => void = () => {
  };
  onPen: () => void = () => {
  };
  onUndo: () => void = () => {
  };
  onRedo: () => void = () => {
  };
  onAdd: (kind: string) => void = () => {
  };
  onAddFrame: () => void = () => {
  };
  onLink: () => void = () => {
  };
  onInk: (mode: number) => void = () => {
  };
  onEdit: () => void = () => {
  };
  onInsertImage: () => void = () => {
  };
  onFit: () => void = () => {
  };
  onExport: () => void = () => {
  };
  onFonts: () => void = () => {
  };
  onTextStyle: (op: string, value: string | number | boolean) => void = () => {
  };

  aboutToAppear(): void {
    this.onFonts();
  }

  @Builder
  viewAndThemeMenu() {
    Menu() {
      MenuItemGroup({ header: '画布视图' }) {
        MenuItem({ content: '聚焦选中分支' })
          .enabled(this.sel.kind === 'card')
          .onClick(() => this.send(EngineCommands.fitBranch(this.model.viewMode === ViewMode.Outline ? OUTLINE_W : 0)))
        MenuItem({ content: '右下角缩略图' })
          .selected(this.minimapOn)
          .selectIcon(true)
          .onClick(() => this.send(EngineCommands.setMinimap(!this.minimapOn)))
        MenuItem({ content: '网格与参考线吸附' })
          .selected(this.gridOn)
          .selectIcon(true)
          .onClick(() => this.send(EngineCommands.setGrid(!this.gridOn)))
        MenuItem({ content: '拖动卡片连带下游' })
          .selected(this.downstreamOn)
          .selectIcon(true)
          .onClick(() => this.send(EngineCommands.setDownstream(!this.downstreamOn)))
        MenuItem({ content: '显示手写批注层' })
          .selected(this.annotationsOn)
          .selectIcon(true)
          .onClick(() => this.send(EngineCommands.setAnnotations(!this.annotationsOn)))
        MenuItem({ content: '导出 / 分享…' })
          .onClick(() => this.onExport())
      }
      if (this.model.themes.length > 0) {
        MenuItemGroup({ header: '导图主题' }) {
          ForEach(this.model.themes, (t: ThemeInfo) => {
            MenuItem({ content: t.name })
              .selected(this.model.themeId === t.id)
              .selectIcon(true)
              .onClick(() => this.actions?.setTheme(t.id))
          }, (t: ThemeInfo) => t.id)
        }
      }
    }
  }

  build() {
    Scroll() {
      Row({ space: 6 }) {
        ModeSwitch({
          penActive: this.tool === MapTool.Pen,
          onSelect: () => this.onSelect(),
          onPen: () => this.onPen()
        })

        Row().width(1).height(18).backgroundColor(Colors.lineSubtle).margin({ left: 4, right: 4 })

        TopBarActionBtn({
          icon: $r('sys.symbol.rectangle_badge_plus'),
          label: '新卡片',
          onTap: () => this.onAdd('card')
        })
        TopBarActionBtn({
          icon: $r('sys.symbol.square_dashed'),
          label: '加容器',
          onTap: () => this.onAddFrame()
        })
        TopBarActionBtn({
          icon: $r('sys.symbol.wand_and_stars'),
          label: '整理',
          onTap: () => this.send(EngineCommands.tidy())
        })
        TopBarActionBtn({
          icon: $r('sys.symbol.list_bullet'),
          label: '大纲',
          active: this.model.viewMode === ViewMode.Outline,
          onTap: () => this.actions?.setView(this.model.viewMode === ViewMode.Outline ? ViewMode.Map : ViewMode.Outline)
        })

        Blank().layoutWeight(1)

        TopBarActionBtn({
          icon: $r('sys.symbol.fullscreen'),
          label: '全图',
          onTap: () => this.onFit()
        })
        TopBarActionBtn({
          icon: $r('sys.symbol.slider_horizontal_2'),
          label: '视图与主题',
          hasMenu: true,
          menu: (): void => {
            this.viewAndThemeMenu()
          }
        })
      }
      .height(BAR_HEIGHT)
      .padding({ left: 12, right: 12 })
      .constraintSize({ minWidth: '100%' })
      .alignItems(VerticalAlign.Center)
    }
    .scrollable(ScrollDirection.Horizontal)
    .scrollBar(BarState.Off)
    .width('100%')
    .height(BAR_HEIGHT)
    .backgroundColor(Colors.bgContent)
    .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })
  }
}

/** 近场悬浮条里的紧凑操作按钮（图标 + 可选短标签） */
@Component
struct CtxActionBtn {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop active: boolean = false;
  @Prop danger: boolean = false;
  @Prop hasMenu: boolean = false;
  @BuilderParam menu: () => void = emptyMenuBuilder;
  @State private pressed: boolean = false;
  onTap: () => void = () => {
  };

  private iconTint(): ResourceColor {
    if (this.danger) {
      return $r('app.color.rose');
    }
    return this.active ? Colors.accent : Colors.textPrimary;
  }

  private textTint(): ResourceColor {
    if (this.danger) {
      return $r('app.color.rose');
    }
    return this.active ? Colors.accent : Colors.textPrimary;
  }

  @Builder
  content() {
    Row({ space: 4 }) {
      SymbolGlyph(this.icon)
        .fontSize(17)
        .fontColor([this.iconTint()])
      if (this.label.length > 0) {
        Text(this.label)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.textTint())
          .maxLines(1)
      }
    }
    .height(34)
    .padding({ left: this.label.length > 0 ? 9 : 8, right: this.label.length > 0 ? 9 : 8 })
    .borderRadius(Radius.sm)
    .backgroundColor(this.active ? Colors.accentSoft : (this.pressed ? Colors.accentSoft : Color.Transparent))
    .scale({ x: this.pressed ? 0.95 : 1, y: this.pressed ? 0.95 : 1 })
    .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
    .accessibilityText(this.label.length > 0 ? this.label : '操作')
    .onTouch((e: TouchEvent) => {
      if (e.type === TouchType.Down) {
        this.pressed = true;
      } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
        this.pressed = false;
      }
    })
  }

  build() {
    if (this.hasMenu) {
      Row() {
        this.content()
      }
      .bindMenu(this.menu)
    } else {
      Row() {
        this.content()
      }
      .onClick(() => this.onTap())
    }
  }
}

/**
 * 近场悬浮快捷操作条（随选中卡片 / 多选 / 连线 / 容器浮现在对象上方或下方）。
 */
@Component
export struct MapContextBar {
  @Prop sel: SelInfo = new SelInfo();
  @Prop canvasW: number = 800;
  @Prop canvasH: number = 600;
  @Prop linking: boolean = false;
  send: (json: string) => void = () => {
  };
  onEdit: () => void = () => {
  };
  onOpenStyle: () => void = () => {
  };
  onAdd: (kind: string) => void = () => {
  };
  onAddFrame: () => void = () => {
  };
  onLink: () => void = () => {
  };
  onInk: (mode: number) => void = () => {
  };
  onInsertImage: () => void = () => {
  };

  private estWidth(): number {
    let w: number = 320;
    if (this.sel.kind === 'card') {
      w = this.sel.has_children ? 488 : 448;
    } else if (this.sel.kind === 'cards') {
      w = 340;
    } else if (this.sel.kind === 'link') {
      w = 310;
    } else if (this.sel.kind === 'frame') {
      w = 270;
    }
    return Math.min(w, Math.max(220, this.canvasW - 24));
  }

  private barLeft(): number {
    const r: number[] = this.sel.rect ?? [];
    const cx: number = r.length >= 3 ? r[0] + r[2] / 2 : this.canvasW / 2;
    const w: number = this.estWidth();
    return Math.max(12, Math.min(this.canvasW - w - 12, Math.round(cx - w / 2)));
  }

  private barTop(): number {
    const r: number[] = this.sel.rect ?? [];
    if (r.length < 4) {
      return 14;
    }
    const y: number = r[1];
    const h: number = Math.max(r[3], 24);
    const preferred: number = y < 68 ? y + h + 14 : y - 54;
    return Math.max(10, Math.min(Math.max(10, this.canvasH - 56), Math.round(preferred)));
  }

  private arrowLabel(): string {
    if (this.sel.arrow === 'to') {
      return '单向箭头';
    }
    if (this.sel.arrow === 'both') {
      return '双向箭头';
    }
    return '无箭头';
  }

  private arrowIcon(): Resource {
    if (this.sel.arrow === 'to') {
      return $r('sys.symbol.arrow_right');
    }
    if (this.sel.arrow === 'both') {
      return $r('sys.symbol.arrow_left_arrow_right');
    }
    return $r('sys.symbol.line_diagonal');
  }

  @Builder
  alignMenu() {
    Menu() {
      ForEach(ALIGN_ITEMS, (a: AlignItem) => {
        MenuItem({ content: a.label })
          .onClick(() => this.send(EngineCommands.align(a.mode)))
      }, (a: AlignItem) => a.mode)
    }
  }

  @Builder
  frameColorMenu() {
    Menu() {
      ForEach(NAMED_COLORS, (c: NamedColor) => {
        MenuItem({ content: c.name === 'sky' ? '天空蓝' :
          (c.name === 'rose' ? '珊瑚红' :
            (c.name === 'amber' ? '琥珀橙' :
              (c.name === 'lemon' ? '柠檬黄' :
                (c.name === 'mint' ? '薄荷绿' :
                  (c.name === 'teal' ? '青碧' : (c.name === 'violet' ? '紫罗兰' : '樱花粉')))))) })
          .selected(this.sel.color === c.name)
          .selectIcon(true)
          .onClick(() => this.send(EngineCommands.setFrameColor(this.sel.id, c.name)))
      }, (c: NamedColor) => c.name)
    }
  }

  @Builder
  cardBar() {
    // 当前卡片颜色圆点 + 样式按钮
    Row({ space: 5 }) {
      Circle()
        .width(14)
        .height(14)
        .fill(namedColor(this.sel.color).hex)
        .stroke(Colors.lineSubtle)
        .strokeWidth(1)
      Text('样式')
        .fontSize(12)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
    }
    .height(34)
    .padding({ left: 9, right: 9 })
    .borderRadius(Radius.sm)
    .onClick(() => this.onOpenStyle())

    Row().width(1).height(18).backgroundColor(Colors.lineSubtle).margin({ left: 2, right: 2 })

    CtxActionBtn({ icon: $r('sys.symbol.square_and_pencil'), label: '编辑', onTap: () => this.onEdit() })
    CtxActionBtn({ icon: $r('sys.symbol.arrow_right_to_line'), label: '子级', onTap: () => this.onAdd('child') })
    CtxActionBtn({ icon: $r('sys.symbol.arrow_down_and_rectangle'), label: '同级', onTap: () => this.onAdd('sibling') })
    CtxActionBtn({
      icon: $r('sys.symbol.line_diagonal_arrow'),
      label: '连线',
      active: this.linking,
      onTap: () => this.onLink()
    })
    CtxActionBtn({ icon: $r('sys.symbol.hand_draw'), label: '手写', onTap: () => this.onInk(0) })
    CtxActionBtn({ icon: $r('sys.symbol.picture'), onTap: () => this.onInsertImage() })

    if (this.sel.has_children) {
      CtxActionBtn({
        icon: this.sel.collapsed ? $r('sys.symbol.chevron_down_circle') : $r('sys.symbol.chevron_up_circle'),
        active: this.sel.collapsed,
        onTap: () => this.send(EngineCommands.toggleCollapsed(this.sel.id))
      })
    }

    Row().width(1).height(18).backgroundColor(Colors.lineSubtle).margin({ left: 2, right: 2 })
    CtxActionBtn({ icon: $r('sys.symbol.plus_square_on_square'), onTap: () => this.send(EngineCommands.copySelection()) })
    CtxActionBtn({
      icon: $r('sys.symbol.trash'),
      danger: true,
      onTap: () => this.send(EngineCommands.deleteSelection())
    })
  }

  @Builder
  multiBar() {
    CtxActionBtn({ icon: $r('sys.symbol.paintpalette'), label: '样式', onTap: () => this.onOpenStyle() })
    CtxActionBtn({
      icon: $r('sys.symbol.align_left'),
      label: '对齐',
      hasMenu: true,
      menu: (): void => {
        this.alignMenu()
      }
    })
    CtxActionBtn({ icon: $r('sys.symbol.wand_and_stars'), label: '整理', onTap: () => this.send(EngineCommands.tidy()) })
    CtxActionBtn({ icon: $r('sys.symbol.square_dashed'), label: '加容器', onTap: () => this.onAddFrame() })
    Row().width(1).height(18).backgroundColor(Colors.lineSubtle).margin({ left: 2, right: 2 })
    CtxActionBtn({ icon: $r('sys.symbol.plus_square_on_square'), onTap: () => this.send(EngineCommands.copySelection()) })
    CtxActionBtn({
      icon: $r('sys.symbol.trash'),
      danger: true,
      onTap: () => this.send(EngineCommands.deleteSelection())
    })
  }

  @Builder
  linkBar() {
    CtxActionBtn({
      icon: $r('sys.symbol.arrow_triangle_merge'),
      label: '层级线',
      active: this.sel.link_kind === 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'tree'))
    })
    CtxActionBtn({
      icon: $r('sys.symbol.link'),
      label: '关系线',
      active: this.sel.link_kind !== 'tree',
      onTap: () => this.send(EngineCommands.setLinkKind(this.sel.id, 'rel'))
    })
    CtxActionBtn({
      icon: this.arrowIcon(),
      label: this.arrowLabel(),
      onTap: () => this.send(EngineCommands.cycleArrow(this.sel.id))
    })
    CtxActionBtn({
      icon: $r('sys.symbol.textformat'),
      label: '标签',
      active: (this.sel.label ?? '').length > 0,
      onTap: () => this.onEdit()
    })
    CtxActionBtn({
      icon: $r('sys.symbol.trash'),
      danger: true,
      onTap: () => this.send(EngineCommands.deleteLink(this.sel.id))
    })
  }

  @Builder
  frameBar() {
    CtxActionBtn({
      icon: $r('sys.symbol.paintpalette'),
      label: '颜色',
      hasMenu: true,
      menu: (): void => {
        this.frameColorMenu()
      }
    })
    CtxActionBtn({ icon: $r('sys.symbol.rename'), label: '重命名', onTap: () => this.onEdit() })
    CtxActionBtn({
      icon: $r('sys.symbol.square_dashed_and_arrow_turn_up_right'),
      label: '解散',
      onTap: () => this.send(EngineCommands.dissolveFrame(this.sel.id))
    })
    CtxActionBtn({
      icon: $r('sys.symbol.trash'),
      danger: true,
      onTap: () => this.send(EngineCommands.deleteFrame(this.sel.id))
    })
  }

  build() {
    Scroll() {
      Row({ space: 2 }) {
        if (this.sel.kind === 'card') {
          this.cardBar()
        } else if (this.sel.kind === 'cards') {
          this.multiBar()
        } else if (this.sel.kind === 'link') {
          this.linkBar()
        } else if (this.sel.kind === 'frame') {
          this.frameBar()
        }
      }
      .height(44)
      .padding({ left: 6, right: 6 })
      .alignItems(VerticalAlign.Center)
    }
    .scrollable(ScrollDirection.Horizontal)
    .scrollBar(BarState.Off)
    .constraintSize({ maxWidth: Math.max(220, this.canvasW - 24) })
    .height(44)
    .borderRadius(Radius.lg)
    .backgroundBlurStyle(BlurStyle.COMPONENT_REGULAR, {
      colorMode: ThemeColorMode.SYSTEM,
      adaptiveColor: AdaptiveColor.DEFAULT
    })
    .backgroundColor(Colors.glassFillSolid)
    .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.lg })
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
    .position({ x: this.barLeft(), y: this.barTop() })
    .transition(TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
      .animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }
}

/** 样式面板选项胶囊按钮 */
@Component
struct StyleChipBtn {
  @Prop label: string = '';
  @Prop active: boolean = false;
  @Prop family: string = '';
  onTap: () => void = () => {
  };

  build() {
    Text(this.label)
      .fontSize(13)
      .fontFamily(this.family.length > 0 ? this.family : DEFAULT_FAMILY)
      .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.active ? Colors.accent : Colors.textPrimary)
      .height(34)
      .padding({ left: 12, right: 12 })
      .borderRadius(Radius.sm)
      .backgroundColor(this.active ? Colors.accentSoft : Colors.bgCanvas)
      .border({ width: 1, color: this.active ? Colors.accent : Colors.lineSubtle, radius: Radius.sm })
      .onClick(() => this.onTap())
  }
}

/** 颜色圆点（选中带同色外圈） */
@Component
struct PanelSwatch {
  @Prop hex: string = '';
  @Prop picked: boolean = false;
  @Prop dotSize: number = 26;
  @Prop label: string = '';
  onTap: () => void = () => {
  };

  build() {
    Stack() {
      Circle()
        .width(this.dotSize + 8)
        .height(this.dotSize + 8)
        .fillOpacity(0)
        .stroke(this.hex.length > 0 ? this.hex : Colors.textPrimary)
        .strokeWidth(2)
        .opacity(this.picked ? 1 : 0)
      Circle()
        .width(this.dotSize)
        .height(this.dotSize)
        .fill(this.hex.length > 0 ? this.hex : Colors.textPrimary)
        .stroke(Colors.lineSubtle)
        .strokeWidth(1)
    }
    .width(this.dotSize + 10)
    .height(this.dotSize + 10)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
  }
}

/**
 * 一体化【卡片样式与文字】面板（bindSheet 承载）。
 * 整合卡片配色、形状/填充/边框/进线样式，以及文字排版（字号/B/I/U/9 色/字体）。
 */
@Component
export struct CardStylePanel {
  @Prop sel: SelInfo = new SelInfo();
  @Prop textSel: boolean = false;
  @Prop selStyle: RichRun = new RichRun();
  @StorageLink('motu.recentFonts') recentFonts: string = '[]';
  send: (json: string) => void = () => {
  };
  onTextStyle: (op: string, value: string | number | boolean) => void = () => {
  };

  private target(): string {
    return this.sel.kind === 'cards' ? '$selection' : this.sel.id;
  }

  private borderVal(): string {
    const b: number = this.sel.border ?? -1;
    return b < 0 ? '1' : `${b}`;
  }

  private lineW(): number {
    const w: number = this.sel.line_w ?? 0;
    return w > 0 ? w : 2;
  }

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
    const runs: RichRun[] = (this.sel.rich ?? []).filter((r: RichRun) => r.t === 'text');
    return runs.length > 0 && runs.every((r: RichRun) => r.italic === true);
  }

  private dispUnderline(): boolean {
    if (this.textSel) {
      return this.selStyle.underline === true;
    }
    const runs: RichRun[] = (this.sel.rich ?? []).filter((r: RichRun) => r.t === 'text');
    return runs.length > 0 && runs.every((r: RichRun) => r.underline === true);
  }

  private pickFont(family: string): void {
    this.onTextStyle('font', family);
    this.recentFonts = TextStyles.pushRecentFont(this.recentFonts, family);
  }

  @Builder
  sizeMenu() {
    Menu() {
      ForEach(FONT_SIZES, (v: number) => {
        MenuItem({ content: `${v}` })
          .selected(Math.abs(this.dispSize() - v) < 0.01)
          .selectIcon(true)
          .onClick(() => this.onTextStyle('size_to', v))
      }, (v: number) => `${v}`)
    }
  }

  @Builder
  fontItem(f: FontChoice) {
    MenuItem({ content: f.label })
      .contentFont({ size: 16, family: f.family.length > 0 ? f.family : DEFAULT_FAMILY })
      .selected(this.dispFont() === f.family)
      .selectIcon(true)
      .onClick(() => this.pickFont(f.family))
  }

  @Builder
  fontMenu() {
    Menu() {
      if (TextStyles.recentFonts(this.recentFonts).length > 0) {
        MenuItemGroup({ header: '最近' }) {
          ForEach(TextStyles.recentFonts(this.recentFonts), (f: FontChoice) => {
            this.fontItem(f)
          }, (f: FontChoice) => `r-${f.label}`)
        }
        MenuItemGroup({ header: '全部' }) {
          ForEach(TextStyles.fonts(), (f: FontChoice) => {
            this.fontItem(f)
          }, (f: FontChoice) => f.label)
        }
      } else {
        ForEach(TextStyles.fonts(), (f: FontChoice) => {
          this.fontItem(f)
        }, (f: FontChoice) => f.label)
      }
    }
  }

  @Builder
  sectionTitle(title: string, badge: string = '') {
    Row({ space: 8 }) {
      Text(title)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textSecondary)
      if (badge.length > 0) {
        Text(badge)
          .fontSize(11)
          .fontColor(Colors.accent)
          .padding({ left: 7, right: 7, top: 2, bottom: 2 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.accentSoft)
      }
    }
    .width('100%')
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 1. 卡片配色
        Column({ space: 10 }) {
          this.sectionTitle('卡片颜色')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(NAMED_COLORS, (c: NamedColor) => {
              Column() {
                PanelSwatch({
                  hex: c.hex,
                  picked: this.sel.color === c.name,
                  dotSize: 28,
                  label: `颜色 ${c.name}`,
                  onTap: () => this.send(EngineCommands.setCardColor(this.target(), c.name))
                })
              }
              .margin({ right: 6, bottom: 4 })
            }, (c: NamedColor) => c.name)
          }
        }
        .width('100%')
        .padding(14)
        .borderRadius(Radius.md)
        .backgroundColor(Colors.bgCanvas)

        // 2. 外观与进线样式
        Column({ space: 12 }) {
          this.sectionTitle('卡片形状')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(SHAPES, (o: StyleOpt) => {
              Column() {
                StyleChipBtn({
                  label: o.label,
                  active: (this.sel.shape ?? '') === o.value,
                  onTap: () => this.send(EngineCommands.setCardShape(this.target(), o.value))
                })
              }
              .margin({ right: 8, bottom: 8 })
            }, (o: StyleOpt) => `sh-${o.value}`)
          }

          this.sectionTitle('填充与边框')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(FILLS, (o: StyleOpt) => {
              Column() {
                StyleChipBtn({
                  label: o.label,
                  active: (this.sel.fill ?? '') === o.value,
                  onTap: () => this.send(EngineCommands.setCardFill(this.target(), o.value))
                })
              }
              .margin({ right: 8, bottom: 8 })
            }, (o: StyleOpt) => `fl-${o.value}`)
            ForEach(BORDERS, (o: StyleOpt) => {
              Column() {
                StyleChipBtn({
                  label: o.label,
                  active: this.borderVal() === o.value,
                  onTap: () => this.send(EngineCommands.setCardBorder(this.target(), Number(o.value)))
                })
              }
              .margin({ right: 8, bottom: 8 })
            }, (o: StyleOpt) => `bd-${o.value}`)
          }

          this.sectionTitle('上游连线样式')
          Row({ space: 8 }) {
            StyleChipBtn({
              label: '实线',
              active: this.sel.line_dash !== true,
              onTap: () => this.send(EngineCommands.setCardLine(this.target(), false, undefined))
            })
            StyleChipBtn({
              label: '虚线',
              active: this.sel.line_dash === true,
              onTap: () => this.send(EngineCommands.setCardLine(this.target(), true, undefined))
            })
            ForEach(LINE_WIDTHS, (w: number) => {
              StyleChipBtn({
                label: `${w} px`,
                active: this.lineW() === w,
                onTap: () => this.send(EngineCommands.setCardLine(this.target(), undefined, w))
              })
            }, (w: number) => `lw-${w}`)
          }
          .width('100%')

          if (this.sel.kind === 'card') {
            Row({ space: 8 }) {
              StyleChipBtn({
                label: this.sel.density === 'capsule' ? '展开卡片内容' : '仅显示标题（胶囊态）',
                active: this.sel.density === 'capsule',
                onTap: () => this.send(EngineCommands.toggleDensity(this.sel.id))
              })
            }
            .width('100%')
          }
        }
        .width('100%')
        .padding(14)
        .borderRadius(Radius.md)
        .backgroundColor(Colors.bgCanvas)

        // 3. 文字排版
        Column({ space: 12 }) {
          this.sectionTitle('文字排版', this.textSel ? '仅选中的字' : '整张卡片')
          Row({ space: 8 }) {
            StyleChipBtn({ label: 'A−', onTap: () => this.onTextStyle('size', -1) })
            Row({ space: 4 }) {
              Text(`${this.dispSize()}`)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(Colors.textPrimary)
              SymbolGlyph($r('sys.symbol.chevron_down'))
                .fontSize(12)
                .fontColor([Colors.textSecondary])
            }
            .height(34)
            .padding({ left: 12, right: 10 })
            .borderRadius(Radius.sm)
            .backgroundColor(Colors.bgContent)
            .border({ width: 1, color: Colors.lineSubtle, radius: Radius.sm })
            .bindMenu(this.sizeMenu())

            StyleChipBtn({ label: 'A+', onTap: () => this.onTextStyle('size', 1) })
            Blank()
            StyleChipBtn({ label: 'B', active: this.dispBold(), onTap: () => this.onTextStyle('bold', !this.dispBold()) })
            StyleChipBtn({ label: 'I', active: this.dispItalic(), onTap: () => this.onTextStyle('italic', !this.dispItalic()) })
            StyleChipBtn({
              label: 'U',
              active: this.dispUnderline(),
              onTap: () => this.onTextStyle('underline', !this.dispUnderline())
            })
          }
          .width('100%')

          Row({ space: 8 }) {
            Text('字体')
              .fontSize(13)
              .fontColor(Colors.textSecondary)
            Row({ space: 6 }) {
              Text(TextStyles.fontLabel(this.dispFont()))
                .fontSize(14)
                .fontFamily(this.dispFont().length > 0 ? this.dispFont() : DEFAULT_FAMILY)
                .fontColor(Colors.textPrimary)
              SymbolGlyph($r('sys.symbol.chevron_down'))
                .fontSize(12)
                .fontColor([Colors.textSecondary])
            }
            .height(34)
            .padding({ left: 12, right: 10 })
            .borderRadius(Radius.sm)
            .backgroundColor(Colors.bgContent)
            .border({ width: 1, color: Colors.lineSubtle, radius: Radius.sm })
            .bindMenu(this.fontMenu())
          }
          .width('100%')

          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(TEXT_COLORS, (c: ColorChoice) => {
              Column() {
                PanelSwatch({
                  hex: c.hex,
                  picked: this.dispColor() === c.hex,
                  dotSize: 24,
                  label: c.label,
                  onTap: () => this.onTextStyle('color', c.hex)
                })
              }
              .margin({ right: 6, bottom: 4 })
            }, (c: ColorChoice) => c.label)
          }
        }
        .width('100%')
        .padding(14)
        .borderRadius(Radius.md)
        .backgroundColor(Colors.bgCanvas)
      }
      .width('100%')
      .padding({ left: 16, right: 16, bottom: 24, top: 4 })
    }
    .width('100%')
    .constraintSize({ maxHeight: 520 })
    .scrollBar(BarState.Off)
  }
}
