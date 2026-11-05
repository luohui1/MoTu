/*
 * 笔栏（导图 / 画布页，自研画布）：笔刷单独一条，和顶部工具栏分开（用户 2026-11-05：“笔刷手写要单独最好，
 * 就和原生的那个一样，可以放在侧边”；“笔刷单独放右边，别和它放一起，具体属性比如粗细啥的可以折叠”）。
 * 形式对齐 Pen Kit 手写套件自带的工具栏：白色圆角浮层，选中的笔朝画布内抬起。
 *   - 停靠：默认右侧竖排；按住笔栏空白处拖到哪边松手就吸附过去（左侧竖排 / 右侧竖排 / 底部横排）；
 *     收起后只剩一个圆钮（显示当前笔），点一下展开。停靠位置、收起、属性展开状态用 PersistentStorage 记住。
 *   - 笔：8 支笔（PenSlot 0–7，按钮上画一小段该笔的笔迹 BrushPreview）+ 橡皮 + 套索。
 *   - 属性（粗细 · 压感 · 不透明度 · 颜色 · 吸管）不弹窗口，在笔栏里折叠 / 展开：点“属性”或再点一次选中的笔，
 *     笔栏朝画布内伸出一栏（右侧停靠往左伸，左侧往右伸，底部往上伸）。属性作用于当前笔；
 *     拿着橡皮 / 套索时改属性 = 拿起上一支笔再改。
 * 位置由挂载方按 penBarEdges / penBarShift 摆（自身不包透明整屏层：透明包裹会让点笔栏的触摸同时落到下面的画布上）。
 * 书写时笔栏不变灰、不变淡：只在点笔 / 拖动 / 展开属性时变化。
 * 为什么不直接用 Pen Kit 的：它的工具栏长在 HandwriteComponent 里面，不能单独拿出来驱动我们的画布
 * （导图和笔迹要在同一张画布上当元素），所以用系统 Button + SymbolGlyph + Slider + Toggle + Grid + PanGesture 组合。
 * 吸管取色用 Pen Kit 的系统取色器 imageFeaturePicker.pickForResult（与华为笔记同一个）。
 * 依据：
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 *   Slider（trackColor 支持 LinearGradient，API 12）https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-slider
 *   PanGesture https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pangesture
 *   PersistentStorage https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-state-management
 *   imageFeaturePicker（@hms.officeservice.imageFeaturePicker.d.ts，5.0.0(12)）
 */
import { imageFeaturePicker } from '@kit.Penkit';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASSO } from './PenDock';
import { BrushPreview } from './BrushPreview';
import {
  DRAW_COLORS, DRAW_HIGHLIGHT_COLORS, levelToWidth, PALETTE, PenGroup, penSpec, PenSpec, quickLevels, widthToLevel
} from './PenCatalog';
import { Colors } from './Tokens';
import { Log } from '../common/Log';

/** 笔栏停在哪 */
export enum PenBarDock {
  Bottom = 0,
  Left = 1,
  Right = 2
}

/** PersistentStorage 键：入口页（pages/Index.ets）启动时 persistProps，挂载方和笔栏用 @StorageLink 读写（装饰器里写的是同样的字面量，改键要一起改） */
export const PEN_BAR_DOCK: string = 'motu.penBar.dock';
export const PEN_BAR_FOLDED: string = 'motu.penBar.folded';
export const PEN_BAR_PROPS: string = 'motu.penBar.props';
/** 默认停右侧（用户要求） */
export const PEN_BAR_DEFAULT_DOCK: number = PenBarDock.Right;

/** 离画布边缘的距离 */
const EDGE: number = 12;
/** 侧边停靠时属性栏宽度 */
const PROPS_W: number = 232;
/** 底部停靠时属性栏宽度 */
const PROPS_WIDE_W: number = 600;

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
  @StorageLink('motu.penBar.props') propsOpen: boolean = false;
  @State private paletteOpen: boolean = false;
  /** 拖动中笔栏跟手的位移（松手吸附后归零） */
  @State private dragX: number = 0;
  @State private dragY: number = 0;
  /** 拿着橡皮 / 套索时，属性改的是这支笔 */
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

  private curColor(): string {
    return this.slot(this.currentPen())?.color ?? '#2C2F36';
  }

  /** 当前笔的色板（书写笔 / 荧光笔两套，各 8 色）；当前色不在色板里时放最前面，好看出选的是哪个 */
  private penColors(): string[] {
    const sp: PenSpec = this.spec(this.currentPen());
    const list: string[] = sp.group === PenGroup.Highlight ? DRAW_HIGHLIGHT_COLORS : DRAW_COLORS;
    const cur: string = this.curColor().toUpperCase();
    for (const c of list) {
      if (c.toUpperCase() === cur) {
        return list;
      }
    }
    return [this.curColor()].concat(list.slice(0, list.length - 1));
  }

  private pick(tool: number): void {
    if (tool < this.model.penSlots.length) {
      this.lastPen = tool;
    }
    this.actions?.selectTool(tool);
  }

  /** 改属性前：确保拿着当前笔 */
  private ensurePen(): number {
    const p: number = this.currentPen();
    if (!this.holdingPen()) {
      this.pick(p);
    }
    return p;
  }

  private setLevel(lv: number): void {
    const p: number = this.ensurePen();
    const sp: PenSpec = this.spec(p);
    const v: number = Math.min(sp.levelMax, Math.max(sp.levelMin, lv));
    this.actions?.setSlotWidth(p, levelToWidth(v, sp));
  }

  private setColor(c: string): void {
    this.ensurePen();
    this.actions?.selectColor(c);
  }

  /** 吸管：调起系统取色器（全局，可取屏幕任意位置的颜色） */
  private pickColor(): void {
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
    this.dock = next;
  }

  /** 选中的笔朝画布内抬起一点（Pen Kit 同款） */
  private lift(tool: number): TranslateOptions {
    if (this.model.penTool !== tool) {
      return { x: 0, y: 0 };
    }
    if (this.dock === PenBarDock.Left) {
      return { x: 4, y: 0 };
    }
    if (this.dock === PenBarDock.Right) {
      return { x: -4, y: 0 };
    }
    return { x: 0, y: -4 };
  }

  /** “属性”开关上的箭头：指向属性栏会伸出去 / 收回来的方向 */
  private propsChevron(): Resource {
    if (this.dock === PenBarDock.Right) {
      return this.propsOpen ? $r('sys.symbol.chevron_right') : $r('sys.symbol.chevron_left');
    }
    if (this.dock === PenBarDock.Left) {
      return this.propsOpen ? $r('sys.symbol.chevron_left') : $r('sys.symbol.chevron_right');
    }
    return this.propsOpen ? $r('sys.symbol.chevron_down') : $r('sys.symbol.chevron_up');
  }

  private toggleProps(): void {
    this.paletteOpen = false;
    this.propsOpen = !this.propsOpen;
  }

  // ---------------- 小部件 ----------------

  /** 颜色圆点：选中时外面一圈同色描边（与顶部工具栏 Swatch 同款） */
  @Builder
  colorDot(c: string, picked: boolean, dot: number) {
    Stack() {
      Circle()
        .width(dot + 8)
        .height(dot + 8)
        .fillOpacity(0)
        .stroke(c)
        .strokeWidth(2)
        .opacity(picked ? 1 : 0)
      Circle()
        .width(dot)
        .height(dot)
        .fill(c)
        .stroke(Colors.lineSubtle)
        .strokeWidth(1)
    }
    .width(dot + 10)
    .height(dot + 10)
    .accessibilityText(`颜色 ${c}`)
    .onClick(() => this.setColor(c))
  }

  @Builder
  sliderHeader(label: string, value: string) {
    Row() {
      Text(label).fontSize(13).fontColor(Colors.textPrimary)
      Blank()
      Text(value).fontSize(13).fontColor(Colors.textSecondary)
    }
    .width('100%')
  }

  @Builder
  roundIcon(icon: Resource, label: string, active: boolean, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(18)
        .fontColor([active ? Colors.accent : Colors.textPrimary])
    }
    .width(32)
    .height(32)
    .backgroundColor(active ? Colors.accentSoft : Color.Transparent)
    .accessibilityText(label)
    .onClick(onTap)
  }

  @Builder
  widthDot(lv: number, i: number) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      // 圆点大小按档位顺序（细 / 中 / 粗），不按真实宽度：书写笔几档的真实宽度差太小，看不出区别
      Circle()
        .width(5 + i * 4)
        .height(5 + i * 4)
        .fill(this.level(this.currentPen()) === lv ? Colors.accent : Colors.textPrimary)
    }
    .width(32)
    .height(32)
    .backgroundColor(this.level(this.currentPen()) === lv ? Colors.accentSoft : '#F2F3F5')
    .accessibilityText(`粗细 ${lv}`)
    .onClick(() => this.setLevel(lv))
  }

  // ---------------- 属性栏（折叠 / 展开） ----------------

  @Builder
  widthBlock() {
    this.sliderHeader('粗细', `${this.level(this.currentPen())}`)
    Row({ space: 6 }) {
      ForEach(quickLevels(this.spec(this.currentPen()).group), (lv: number, i: number) => {
        this.widthDot(lv, i)
      }, (lv: number, i: number) => `${i}-${lv}`)
      Slider({
        value: this.level(this.currentPen()),
        min: this.spec(this.currentPen()).levelMin,
        max: this.spec(this.currentPen()).levelMax,
        step: 1
      })
        .layoutWeight(1)
        .selectedColor(Colors.accent)
        .onChange((v: number) => this.setLevel(v))
    }
    .width('100%')
  }

  @Builder
  pressureBlock() {
    if (this.spec(this.currentPen()).pressure) {
      Row() {
        Text('压感').fontSize(13).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.slot(this.currentPen())?.pressure ?? true })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => {
            const p: number = this.ensurePen();
            this.actions?.setSlotPressure(p, on);
          })
      }
      .width('100%')
    }
  }

  @Builder
  opacityBlock() {
    // 不透明度：轨道是“透明 → 当前色”的渐变（华为笔记同款）
    this.sliderHeader('不透明度', `${Math.round((this.slot(this.currentPen())?.opacity ?? 1) * 100)}%`)
    Slider({
      value: Math.round((this.slot(this.currentPen())?.opacity ?? 1) * 100),
      min: 10,
      max: 100,
      step: 1
    })
      .width('100%')
      .trackThickness(14)
      .blockSize({ width: 20, height: 20 })
      .trackColor(new LinearGradient([
        { color: `#1A${this.curColor().substring(1)}`, offset: 0 },
        { color: this.curColor(), offset: 1 }
      ]))
      .selectedColor(Color.Transparent)
      .blockColor('#FFFFFF')
      .onChange((v: number) => {
        const p: number = this.ensurePen();
        this.actions?.setSlotOpacity(p, v / 100);
      })
  }

  /** 颜色：一套 8 色（两行）+ 吸管 / 更多颜色 */
  @Builder
  colorBlock(cols: number) {
    Grid() {
      ForEach(this.penColors(), (c: string) => {
        GridItem() {
          this.colorDot(c, this.curColor().toUpperCase() === c.toUpperCase(), 20)
        }
      }, (c: string) => c)
    }
    .columnsTemplate(cols === 8 ? '1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr' : '1fr 1fr 1fr 1fr')
    .rowsGap(2)
    .width('100%')
    .height(cols === 8 ? 30 : 62)
    Row({ space: 6 }) {
      this.roundIcon($r('sys.symbol.eyedropper'), '吸管', false, () => this.pickColor())
      this.roundIcon($r('sys.symbol.paintpalette'), '更多颜色', this.paletteOpen, () => {
        this.paletteOpen = !this.paletteOpen;
      })
    }
    .width('100%')
    if (this.paletteOpen) {
      Grid() {
        ForEach(PALETTE, (c: string) => {
          GridItem() {
            this.colorDot(c, this.curColor().toUpperCase() === c.toUpperCase(), 18)
          }
        }, (c: string) => c)
      }
      .columnsTemplate(cols === 8 ? '1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr' : '1fr 1fr 1fr 1fr 1fr 1fr')
      .rowsGap(2)
      .width('100%')
      .height(cols === 8 ? 3 * 30 : 4 * 30)
    }
  }

  /** 属性栏：侧边停靠时一列（宽 PROPS_W），底部停靠时两列并排（宽 PROPS_WIDE_W） */
  @Builder
  propsPanel() {
    if (this.vertical()) {
      Scroll() {
        Column({ space: 10 }) {
          Row({ space: 8 }) {
            Text(this.spec(this.currentPen()).name)
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textPrimary)
            if (!this.holdingPen()) {
              Text('（改了就拿起它）')
                .fontSize(11)
                .fontColor(Colors.textTertiary)
            }
          }
          .width('100%')
          this.widthBlock()
          this.pressureBlock()
          this.opacityBlock()
          Divider().color(Colors.lineSubtle)
          this.colorBlock(4)
        }
        .width(PROPS_W)
        .padding({ left: 14, right: 14, top: 12, bottom: 12 })
      }
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .constraintSize({ maxHeight: Math.max(240, this.model.heightVp - 220) })
    } else {
      Row({ space: 16 }) {
        Column({ space: 8 }) {
          this.widthBlock()
          this.pressureBlock()
          this.opacityBlock()
        }
        .layoutWeight(1)
        Column({ space: 6 }) {
          this.colorBlock(8)
        }
        .layoutWeight(1)
      }
      .width(PROPS_WIDE_W)
      .alignItems(VerticalAlign.Top)
      .padding({ left: 14, right: 14, top: 12, bottom: 4 })
    }
  }

  // ---------------- 笔与开关 ----------------

  @Builder
  penButton(tool: number) {
    Column() {
      if (this.slot(tool) !== undefined) {
        // 一小段该笔的笔迹（颜色、粗细变化一眼看出是哪种笔）
        BrushPreview({
          kind: this.slot(tool)?.kind ?? BrushKind.Fountain,
          ink: this.slot(tool)?.color ?? '#2C2F36',
          inkAlpha: this.slot(tool)?.opacity ?? 1,
          pressureOn: this.slot(tool)?.pressure ?? true
        })
      } else {
        SymbolGlyph(tool === TOOL_ERASER ? $r('sys.symbol.eraser_line') : $r('sys.symbol.circle_dashed'))
          .fontSize(22)
          .fontColor([this.model.penTool === tool ? Colors.accent : Colors.textPrimary])
      }
    }
    .width(54)
    .height(this.vertical() ? 36 : 44)
    .justifyContent(FlexAlign.Center)
    .borderRadius(12)
    .backgroundColor(this.model.penTool === tool ? Colors.accentSoft : Color.Transparent)
    .translate(this.lift(tool))
    .animation({ duration: 150, curve: Curve.EaseOut })
    .accessibilityText(this.toolName(tool))
    .onClick(() => {
      if (this.model.penTool === tool && this.slot(tool) !== undefined) {
        this.toggleProps();  // 再点一次已选中的笔 = 展开 / 收起属性（华为笔记同款入口，不弹窗）
      } else {
        this.pick(tool);
      }
    })
    .gesture(LongPressGesture({ duration: 400 }).onAction(() => {
      if (this.slot(tool) !== undefined) {
        this.pick(tool);
        this.paletteOpen = false;
        this.propsOpen = true;
      }
    }))
  }

  /** “属性”开关：当前色圆点 + 箭头 */
  @Builder
  propsToggle() {
    Column({ space: 2 }) {
      Row({ space: 3 }) {
        SymbolGlyph($r('sys.symbol.slider_horizontal_2'))
          .fontSize(16)
          .fontColor([this.propsOpen ? Colors.accent : Colors.textPrimary])
        Circle()
          .width(10)
          .height(10)
          .fill(this.curColor())
          .stroke(Colors.lineSubtle)
          .strokeWidth(1)
      }
      SymbolGlyph(this.propsChevron())
        .fontSize(11)
        .fontColor([Colors.textSecondary])
    }
    .width(54)
    .height(40)
    .justifyContent(FlexAlign.Center)
    .borderRadius(12)
    .backgroundColor(this.propsOpen ? Colors.accentSoft : Color.Transparent)
    .accessibilityText(this.propsOpen ? '收起属性' : '展开属性')
    .onClick(() => this.toggleProps())
  }

  @Builder
  foldButton() {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph($r('sys.symbol.arrow_down_right_and_arrow_up_left'))
        .fontSize(16)
        .fontColor([Colors.textSecondary])
    }
    .width(32)
    .height(32)
    .backgroundColor(Color.Transparent)
    .accessibilityText('收起笔栏')
    .onClick(() => {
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
      Divider().width(28).color(Colors.lineSubtle).margin({ top: 2, bottom: 2 })
    } else {
      Divider().vertical(true).height(24).color(Colors.lineSubtle).margin({ left: 2, right: 2 })
    }
  }

  @Builder
  toolItems() {
    ForEach(this.tools(), (t: number) => {
      this.penButton(t)
    }, (t: number) => t.toString())
    this.sep()
    this.propsToggle()
    this.foldButton()
  }

  @Builder
  barContent() {
    if (this.vertical()) {
      Row() {
        // 属性栏朝画布内伸出：右侧停靠在左边，左侧停靠在右边
        if (this.propsOpen && this.dock === PenBarDock.Right) {
          this.propsPanel()
        }
        Column({ space: 2 }) {
          this.grip()
          this.toolItems()
        }
        .padding({ left: 4, right: 4, top: 8, bottom: 6 })
        if (this.propsOpen && this.dock === PenBarDock.Left) {
          this.propsPanel()
        }
      }
      .alignItems(VerticalAlign.Center)
    } else {
      Column({ space: 2 }) {
        if (this.propsOpen) {
          this.propsPanel()
          Divider().color(Colors.lineSubtle).margin({ left: 12, right: 12 })
        }
        this.grip()
        Row({ space: 2 }) {
          this.toolItems()
        }
        .height(56)
        .alignItems(VerticalAlign.Center)
      }
      .alignItems(HorizontalAlign.Center)
      .padding({ left: 10, right: 10, top: 6, bottom: 2 })
    }
  }

  build() {
    Stack() {
      if (this.folded) {
        // 收起：一个圆钮，显示当前工具
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          if (this.slot(this.model.penTool) !== undefined) {
            BrushPreview({
              kind: this.slot(this.model.penTool)?.kind ?? BrushKind.Fountain,
              ink: this.slot(this.model.penTool)?.color ?? '#2C2F36',
              inkAlpha: this.slot(this.model.penTool)?.opacity ?? 1,
              pressureOn: this.slot(this.model.penTool)?.pressure ?? true
            })
              .scale({ x: 0.8, y: 0.8 })
          } else {
            SymbolGlyph(this.model.penTool === TOOL_ERASER ? $r('sys.symbol.eraser_line') :
              (this.model.penTool === TOOL_LASSO ? $r('sys.symbol.circle_dashed') : $r('sys.symbol.pen_tip')))
              .fontSize(22)
              .fontColor([Colors.textPrimary])
          }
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
    .borderRadius(this.folded ? 26 : 22)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
    .clip(true)
    .translate({ x: this.dragX, y: this.dragY })
    .gesture(PanGesture({ distance: 8 })
      .onActionStart((e: GestureEvent) => {
        const f: FingerInfo | undefined = e.fingerList.length > 0 ? e.fingerList[0] : undefined;
        this.dragStartX = f !== undefined ? f.globalX : 0;
        this.dragStartY = f !== undefined ? f.globalY : 0;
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
