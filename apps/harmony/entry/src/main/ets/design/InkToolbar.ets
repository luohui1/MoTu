/*
 * 笔栏（导图 / 画布页，自研画布）：笔刷单独一条，不放进顶部选项卡（用户 2026-11-05：“笔刷手写要单独最好，
 * 就和原生的那个一样，可以放在侧边”）。形式对齐 Pen Kit 手写套件自带的工具栏：白色圆角浮层，笔身一排，选中的笔抬起；
 *   - 停靠：底部横排 / 左侧竖排 / 右侧竖排，按住笔栏空白处（或顶上的小横条）拖到哪边松手就吸附到哪边；
 *     收起后只剩一个圆钮（显示当前笔），点一下展开。停靠位置、收起状态用 PersistentStorage 记住，下次打开不变。
 *   - 内容：8 支笔（PenSlot 0–7）+ 橡皮 + 套索；常用粗细三档；当前色 + 最近色；收起。
 *     粗细 / 颜色作用于当前笔；拿着橡皮 / 套索时点粗细或颜色 = 拿起上一支笔并改它。
 *   - 再点一次已选中的笔（或长按）弹出笔参数面板（布局对照同机华为笔记）：笔名 → 粗细 → 压感 → 不透明度 →
 *     吸管 / 更多颜色 / 当前色 / 最近色；面板从笔栏朝内弹出（底部 → 上方，左侧 → 右边，右侧 → 左边）。
 * 位置由挂载方按 penBarEdges / penBarShift 摆（自身不包透明整屏层：透明包裹会让点笔栏的触摸同时落到下面的画布上）。
 * 书写时笔栏不变灰、不变淡：只在点笔 / 拖动 / 收起时变化。
 * 为什么不直接用 Pen Kit 的：它的工具栏长在 HandwriteComponent 里面，不能单独拿出来驱动我们的画布
 * （导图和笔迹要在同一张画布上当元素），所以用系统 Button + SymbolGlyph + Slider + Toggle + Grid + bindPopup + PanGesture 组合。
 * 吸管取色用 Pen Kit 的系统取色器 imageFeaturePicker.pickForResult（与华为笔记同一个）。
 * 依据：
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 *   Slider（trackColor 支持 LinearGradient，API 12）https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-slider
 *   bindPopup https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-popup
 *   PanGesture https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pangesture
 *   PersistentStorage https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-state-management
 *   imageFeaturePicker（@hms.officeservice.imageFeaturePicker.d.ts，5.0.0(12)）
 */
import { imageFeaturePicker } from '@kit.Penkit';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASSO } from './PenDock';
import { defaultRecent, levelToWidth, PALETTE, penSpec, PenSpec, quickLevels, widthToLevel } from './PenCatalog';
import { Colors } from './Tokens';
import { Log } from '../common/Log';

/** 笔栏停在哪 */
export enum PenBarDock {
  Bottom = 0,
  Left = 1,
  Right = 2
}

/** PersistentStorage 键：入口页（pages/Index.ets）启动时 persistProps，挂载方和笔栏用 @StorageLink 读写（装饰器只收字面量，改键要两处一起改） */
export const PEN_BAR_DOCK: string = 'motu.penBar.dock';
export const PEN_BAR_FOLDED: string = 'motu.penBar.folded';
/** 默认停左侧：右手写字时手掌不会压到笔栏 */
export const PEN_BAR_DEFAULT_DOCK: number = PenBarDock.Left;

/** 离画布边缘的距离 */
const EDGE: number = 12;

/** 挂载方用：笔栏贴哪条边（底部居中 / 左右垂直居中），配合 penBarShift 居中 */
export function penBarEdges(dock: number, bottom: number): Edges {
  if (dock === PenBarDock.Left) {
    return { left: EDGE, top: '50%' };
  }
  if (dock === PenBarDock.Right) {
    return { right: EDGE, top: '50%' };
  }
  return { left: '50%', bottom: bottom };
}

export function penBarShift(dock: number): TranslateOptions {
  return dock === PenBarDock.Bottom ? { x: '-50%' } : { y: '-50%' };
}

function kindSymbol(kind: BrushKind | undefined): Resource {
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

function toolSymbol(tool: number, kind: BrushKind | undefined): Resource {
  if (tool === TOOL_LASSO) {
    return $r('sys.symbol.circle_dashed');
  }
  if (tool === TOOL_ERASER) {
    return $r('sys.symbol.eraser_line');
  }
  return kindSymbol(kind);
}

function hex2(v: number): string {
  const s: string = Math.round(Math.min(255, Math.max(0, v))).toString(16).toUpperCase();
  return s.length < 2 ? '0' + s : s;
}

@Component
export struct InkToolbar {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  /** 保留给挂载方（以前笔栏里有“适应全图”，现在在顶部“视图”里） */
  onFit: () => void = () => {
  };
  @StorageLink('motu.penBar.dock') dock: number = PEN_BAR_DEFAULT_DOCK;
  @StorageLink('motu.penBar.folded') folded: boolean = false;
  /** 打开参数面板的笔刷槽（-1 = 没打开） */
  @State private panelFor: number = -1;
  @State private paletteOpen: boolean = false;
  /** 拖动中笔栏跟手的位移（松手吸附后归零） */
  @State private dragX: number = 0;
  @State private dragY: number = 0;
  /** 拿着橡皮 / 套索时，粗细 / 颜色改的是这支笔 */
  @State private lastPen: number = 0;
  private dragStartX: number = 0;
  private dragStartY: number = 0;

  aboutToAppear(): void {
    if (this.model.penTool < this.model.penSlots.length) {
      this.lastPen = this.model.penTool;
    }
  }

  private vertical(): boolean {
    return this.dock !== PenBarDock.Bottom;
  }

  private tools(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.model.penSlots.length; i++) {
      out.push(i);
    }
    out.push(TOOL_ERASER);
    out.push(TOOL_LASSO);
    return out;
  }

  private slot(tool: number): PenSlot | undefined {
    return tool >= 0 && tool < this.model.penSlots.length ? this.model.penSlots[tool] : undefined;
  }

  private spec(tool: number): PenSpec {
    const s: PenSlot | undefined = this.slot(tool);
    return penSpec(s === undefined ? BrushKind.Fountain : s.kind);
  }

  private level(tool: number): number {
    const s: PenSlot | undefined = this.slot(tool);
    return s === undefined ? 1 : widthToLevel(s.width, this.spec(tool));
  }

  private toolName(tool: number): string {
    if (tool === TOOL_ERASER) {
      return '橡皮';
    }
    if (tool === TOOL_LASSO) {
      return '套索';
    }
    return this.spec(tool).name;
  }

  /** 当前笔：拿着笔就是它，拿着橡皮 / 套索 / 选择时是上一支笔 */
  private currentPen(): number {
    if (this.model.penTool < this.model.penSlots.length) {
      return this.model.penTool;
    }
    return this.lastPen < this.model.penSlots.length ? this.lastPen : 0;
  }

  private holdingPen(): boolean {
    return this.model.penTool < this.model.penSlots.length;
  }

  /** 当前色 + 最近 5 色（去重；槽里还没有最近色时用该组预设） */
  private colorRow(tool: number): string[] {
    const s: PenSlot | undefined = this.slot(tool);
    if (s === undefined) {
      return [];
    }
    const src: string[] = s.recent.length > 0 ? s.recent : defaultRecent(this.spec(tool).group);
    const out: string[] = [s.color];
    for (const c of src) {
      if (out.indexOf(c) < 0 && out.length < 6) {
        out.push(c);
      }
    }
    return out;
  }

  private pick(tool: number): void {
    if (tool < this.model.penSlots.length) {
      this.lastPen = tool;
    }
    this.actions?.selectTool(tool);
  }

  /** 粗细 / 颜色：先确保拿着当前笔，再改 */
  private ensurePen(): number {
    const p: number = this.currentPen();
    if (!this.holdingPen()) {
      this.pick(p);
    }
    return p;
  }

  private setLevel(lv: number): void {
    const p: number = this.ensurePen();
    this.actions?.setSlotWidth(p, levelToWidth(lv, this.spec(p)));
  }

  private setColor(c: string): void {
    this.ensurePen();
    this.actions?.selectColor(c);
  }

  /** 吸管：关掉面板后调起系统取色器（全局，可取屏幕任意位置的颜色） */
  private pickColor(): void {
    this.panelFor = -1;
    if (!canIUse('SystemCapability.Stylus.ColorPicker')) {
      this.actions?.showToast('这台设备不支持取色器');
      return;
    }
    try {
      imageFeaturePicker.pickForResult().then((info: imageFeaturePicker.PickedColorInfo) => {
        const c: string = `#${hex2(info.color.red)}${hex2(info.color.green)}${hex2(info.color.blue)}`;
        this.setColor(c);
      }).catch((e: BusinessError) => {
        Log.w(`取色器失败 ${e.code} ${e.message}`);
      });
    } catch (e) {
      Log.w(`取色器调用失败 ${(e as BusinessError).message}`);
    }
  }

  /** 松手位置 → 停靠：靠左 30% 停左侧，靠右 30% 停右侧，中间偏下停底部，中间偏上不变 */
  private snap(x: number, y: number): void {
    const w: number = this.model.widthVp > 0 ? this.model.widthVp : 1000;
    const h: number = this.model.heightVp > 0 ? this.model.heightVp : 700;
    let next: number = this.dock;
    if (x < w * 0.3) {
      next = PenBarDock.Left;
    } else if (x > w * 0.7) {
      next = PenBarDock.Right;
    } else if (y > h * 0.5) {
      next = PenBarDock.Bottom;
    }
    this.dragX = 0;
    this.dragY = 0;
    if (next !== this.dock) {
      this.panelFor = -1;
      this.dock = next;
    }
  }

  private panelPlacement(): Placement {
    if (this.dock === PenBarDock.Left) {
      return Placement.Right;
    }
    if (this.dock === PenBarDock.Right) {
      return Placement.Left;
    }
    return Placement.Top;
  }

  /** 选中的笔朝画布内抬起一点（Pen Kit 同款） */
  private lift(tool: number): TranslateOptions {
    if (this.model.penTool !== tool) {
      return { x: 0, y: 0 };
    }
    if (this.dock === PenBarDock.Left) {
      return { x: 5, y: 0 };
    }
    if (this.dock === PenBarDock.Right) {
      return { x: -5, y: 0 };
    }
    return { x: 0, y: -5 };
  }

  @Builder
  colorDot(c: string, selected: boolean, dotSize: number, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
    }
    .width(dotSize)
    .height(dotSize)
    .backgroundColor(c)
    .border({ width: selected ? 3 : (c === '#FFFFFF' ? 1 : 0), color: selected ? '#FFFFFF' : Colors.lineSubtle })
    .outline({ width: selected ? 1.5 : 0, color: c === '#FFFFFF' ? Colors.lineSubtle : c, radius: dotSize / 2 + 2 })
    .accessibilityText(`颜色 ${c}`)
    .onClick(onTap)
  }

  @Builder
  sliderHeader(label: string, value: string) {
    Row() {
      Text(label).fontSize(14).fontColor(Colors.textPrimary)
      Blank()
      Text(value).fontSize(14).fontColor(Colors.textSecondary)
    }
    .width('100%')
  }

  /** 笔参数面板（布局对照华为笔记） */
  @Builder
  penPanel(tool: number) {
    Column({ space: 12 }) {
      Row({ space: 10 }) {
        SymbolGlyph(kindSymbol(this.slot(tool)?.kind))
          .fontSize(28)
          .fontColor([this.slot(tool)?.color ?? Colors.textPrimary])
        Text(this.spec(tool).name)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
      }
      .width('100%')
      Divider().color(Colors.lineSubtle)
      // 粗细：与 Pen Kit 笔宽同一刻度，按笔型校准到同样的显示粗细（PenCatalog.ets）
      this.sliderHeader('粗细', `${this.level(tool)}`)
      Slider({
        value: this.level(tool),
        min: this.spec(tool).levelMin,
        max: this.spec(tool).levelMax,
        step: 1
      })
        .width('100%')
        .selectedColor(Colors.accent)
        .onChange((v: number) => this.actions?.setSlotWidth(tool, levelToWidth(v, this.spec(tool))))
      if (this.spec(tool).pressure) {
        Row() {
          Text('压感').fontSize(14).fontColor(Colors.textPrimary)
          Blank()
          Toggle({ type: ToggleType.Switch, isOn: this.slot(tool)?.pressure ?? true })
            .selectedColor(Colors.accent)
            .onChange((on: boolean) => this.actions?.setSlotPressure(tool, on))
        }
        .width('100%')
      }
      // 不透明度：轨道是“透明 → 当前色”的渐变（华为笔记同款）
      this.sliderHeader('不透明度', `${Math.round((this.slot(tool)?.opacity ?? 1) * 100)}%`)
      Slider({
        value: Math.round((this.slot(tool)?.opacity ?? 1) * 100),
        min: 10,
        max: 100,
        step: 1
      })
        .width('100%')
        .trackThickness(16)
        .blockSize({ width: 22, height: 22 })
        .trackColor(new LinearGradient([
          { color: `#1A${(this.slot(tool)?.color ?? '#000000').substring(1)}`, offset: 0 },
          { color: this.slot(tool)?.color ?? '#000000', offset: 1 }
        ]))
        .selectedColor(Color.Transparent)
        .blockColor('#FFFFFF')
        .onChange((v: number) => this.actions?.setSlotOpacity(tool, v / 100))
      // 颜色：吸管 · 更多颜色 · 当前色 · 最近色
      Row({ space: 10 }) {
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.eyedropper')).fontSize(20).fontColor([Colors.textPrimary])
        }
        .width(32)
        .height(32)
        .backgroundColor(Color.Transparent)
        .accessibilityText('吸管')
        .onClick(() => this.pickColor())
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.paintpalette'))
            .fontSize(20)
            .fontColor([this.paletteOpen ? Colors.accent : Colors.textPrimary])
        }
        .width(32)
        .height(32)
        .backgroundColor(this.paletteOpen ? Colors.accentSoft : Color.Transparent)
        .accessibilityText('更多颜色')
        .onClick(() => {
          this.paletteOpen = !this.paletteOpen;
        })
        ForEach(this.colorRow(tool), (c: string, i: number) => {
          this.colorDot(c, i === 0, 26, () => this.actions?.selectColor(c))
        }, (c: string, i: number) => `${i}-${c}`)
      }
      .width('100%')
      if (this.paletteOpen) {
        Grid() {
          ForEach(PALETTE, (c: string) => {
            GridItem() {
              this.colorDot(c, c === this.slot(tool)?.color, 28, () => this.actions?.selectColor(c))
            }
          }, (c: string) => c)
        }
        .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr')
        .rowsGap(10)
        .columnsGap(10)
        .width('100%')
        .height(4 * 28 + 3 * 10)
      }
    }
    .width(300)
    .padding(20)
  }

  @Builder
  penButton(tool: number) {
    Column({ space: 3 }) {
      SymbolGlyph(toolSymbol(tool, this.slot(tool)?.kind))
        .fontSize(26)
        .fontColor([this.model.penTool === tool ? Colors.accent : Colors.textPrimary])
      // 笔下的小色条 = 这支笔的墨色（橡皮 / 套索留空位，保持对齐）
      Row()
        .width(18)
        .height(3)
        .borderRadius(1.5)
        .backgroundColor(this.slot(tool)?.color ?? Color.Transparent)
        .opacity(this.slot(tool)?.opacity ?? 1)
    }
    .width(this.vertical() ? 48 : 50)
    .height(this.vertical() ? 44 : 54)
    .justifyContent(FlexAlign.Center)
    .borderRadius(14)
    .backgroundColor(this.model.penTool === tool ? Colors.accentSoft : Color.Transparent)
    .translate(this.lift(tool))
    .animation({ duration: 150, curve: Curve.EaseOut })
    .accessibilityText(this.toolName(tool))
    .onClick(() => {
      if (this.model.penTool === tool && this.slot(tool) !== undefined) {
        this.panelFor = tool;  // 再点一次已选中的笔 = 打开参数面板（华为笔记同款）
      } else {
        this.pick(tool);
      }
    })
    .gesture(LongPressGesture({ duration: 400 }).onAction(() => {
      if (this.slot(tool) !== undefined) {
        this.pick(tool);
        this.panelFor = tool;
      }
    }))
    .bindPopup(this.panelFor === tool, {
      builder: this.penPanel(tool),
      placement: this.panelPlacement(),
      radius: 24,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.panelFor = -1;
          this.paletteOpen = false;
        }
      }
    })
  }

  @Builder
  widthDot(lv: number, i: number) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      // 圆点大小按档位顺序（细 / 中 / 粗），不按真实宽度：书写笔几档的真实宽度差太小，看不出区别
      Circle()
        .width(5 + i * 4)
        .height(5 + i * 4)
        .fill(this.holdingPen() && this.level(this.currentPen()) === lv ? Colors.accent : Colors.textPrimary)
    }
    .width(34)
    .height(34)
    .backgroundColor(this.holdingPen() && this.level(this.currentPen()) === lv ? Colors.accentSoft : Color.Transparent)
    .accessibilityText(`粗细 ${lv}`)
    .onClick(() => this.setLevel(lv))
  }

  /** 常用粗细三档 + 当前色 / 最近色（横排时一行，竖排时一列） */
  @Builder
  quickWidths() {
    ForEach(quickLevels(this.spec(this.currentPen()).group), (lv: number, i: number) => {
      this.widthDot(lv, i)
    }, (lv: number, i: number) => `${i}-${lv}`)
  }

  @Builder
  quickColors() {
    ForEach(this.colorRow(this.currentPen()).slice(0, 5), (c: string, i: number) => {
      Stack() {
        this.colorDot(c, this.holdingPen() && i === 0, 24, () => this.setColor(c))
      }
      .width(34)
      .height(34)
    }, (c: string, i: number) => `${i}-${c}`)
  }

  @Builder
  foldButton() {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(this.dock === PenBarDock.Left ? $r('sys.symbol.chevron_left') :
        (this.dock === PenBarDock.Right ? $r('sys.symbol.chevron_right') : $r('sys.symbol.chevron_down')))
        .fontSize(18)
        .fontColor([Colors.textSecondary])
    }
    .width(34)
    .height(34)
    .backgroundColor(Color.Transparent)
    .accessibilityText('收起笔栏')
    .onClick(() => {
      this.panelFor = -1;
      this.folded = true;
    })
  }

  /** 拖动把手：小横条（整条笔栏的空白处也能拖） */
  @Builder
  grip() {
    Row()
      .width(24)
      .height(4)
      .borderRadius(2)
      .backgroundColor(Colors.lineSubtle)
  }

  @Builder
  sep() {
    if (this.vertical()) {
      Divider().width(24).color(Colors.lineSubtle).margin({ top: 2, bottom: 2 })
    } else {
      Divider().vertical(true).height(22).color(Colors.lineSubtle).margin({ left: 2, right: 2 })
    }
  }

  @Builder
  toolsColumn() {
    Column({ space: 2 }) {
      ForEach(this.tools(), (t: number) => {
        this.penButton(t)
      }, (t: number) => t.toString())
    }
  }

  @Builder
  controlsColumn() {
    Column({ space: 2 }) {
      this.quickWidths()
      this.sep()
      this.quickColors()
      this.sep()
      this.foldButton()
    }
  }

  @Builder
  barContent() {
    if (this.vertical()) {
      Column({ space: 6 }) {
        this.grip()
        Row({ space: 4 }) {
          // 笔靠屏幕边，粗细 / 颜色靠画布内侧
          if (this.dock === PenBarDock.Left) {
            this.toolsColumn()
            this.controlsColumn()
          } else {
            this.controlsColumn()
            this.toolsColumn()
          }
        }
        .alignItems(VerticalAlign.Top)
      }
      .padding({ left: 6, right: 6, top: 8, bottom: 8 })
    } else {
      Column({ space: 2 }) {
        this.grip()
        Row({ space: 4 }) {
          this.quickWidths()
          this.sep()
          this.quickColors()
          this.sep()
          this.foldButton()
        }
        .height(38)
        .alignItems(VerticalAlign.Center)
        Row({ space: 2 }) {
          ForEach(this.tools(), (t: number) => {
            this.penButton(t)
          }, (t: number) => t.toString())
        }
        .height(60)
        .alignItems(VerticalAlign.Bottom)
      }
      .padding({ left: 12, right: 12, top: 6, bottom: 2 })
    }
  }

  build() {
    Stack() {
      if (this.folded) {
        // 收起：一个圆钮，显示当前工具
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph(toolSymbol(this.model.penTool, this.slot(this.model.penTool)?.kind))
            .fontSize(24)
            .fontColor([this.model.penTool < this.model.penSlots.length || this.model.penTool === TOOL_ERASER ||
              this.model.penTool === TOOL_LASSO ? Colors.accent : Colors.textPrimary])
        }
        .width(52)
        .height(52)
        .backgroundColor(Colors.bgContent)
        .accessibilityText('展开笔栏')
        .onClick(() => {
          this.folded = false;
        })
      } else {
        this.barContent()
      }
    }
    .borderRadius(this.folded ? 26 : 24)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
    .translate({ x: this.dragX, y: this.dragY })
    .gesture(PanGesture({ distance: 8 })
      .onActionStart((e: GestureEvent) => {
        const f: FingerInfo | undefined = e.fingerList.length > 0 ? e.fingerList[0] : undefined;
        this.dragStartX = f !== undefined ? f.globalX : 0;
        this.dragStartY = f !== undefined ? f.globalY : 0;
        this.panelFor = -1;
      })
      .onActionUpdate((e: GestureEvent) => {
        this.dragX = e.offsetX;
        this.dragY = e.offsetY;
      })
      .onActionEnd((e: GestureEvent) => {
        this.snap(this.dragStartX + e.offsetX, this.dragStartY + e.offsetY);
      })
      .onActionCancel(() => {
        this.dragX = 0;
        this.dragY = 0;
      }))
  }
}
