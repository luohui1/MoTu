/*
 * 笔栏（导图 / 画布页，自研画布）：笔刷单独一条，和顶部工具栏分开（用户 2026-11-05：“笔刷手写要单独最好，
 * 就和原生的那个一样，可以放在侧边”；“笔刷单独放右边，别和它放一起，具体属性比如粗细啥的可以折叠”；
 * “笔刷没有笔的样子，就是需要那个笔的样子”；“你自己设计笔就行，不用完全照抄”）。
 *   - 笔：墨图自己画的笔身（PenBody：白色笔杆 + 墨色色环 + 各自的笔尖），8 支笔 + 橡皮 + 套索；
 *     笔从笔栏边缘伸出来，选中的笔伸得更多（右侧停靠时笔尖朝左，左侧朝右，底部朝上）。
 *   - 停靠：默认右侧竖排；按住笔栏空白处拖到哪边松手就吸附过去（左侧竖排 / 右侧竖排 / 底部横排）；
 *     收起后只剩一个圆钮（露出当前笔的笔尖），点一下展开。停靠位置、收起、属性展开状态用 PersistentStorage 记住。
 *   - 橡皮（用户 2026-11-05：“橡皮擦做成方块，支持精准的擦、圈起来擦、整块擦”）：方形橡皮；属性栏里切
 *     精准擦（方块擦头，只擦掉擦头下面那一段）/ 圈擦（画一圈，圈里的擦掉）/ 整笔擦（碰到哪笔删哪笔），可调擦头大小。
 *   - 属性（粗细 · 压感 · 不透明度 · 颜色 · 吸管 / 更多颜色）不弹窗口，在笔栏里折叠 / 展开：点“属性”或再点一次选中的笔，
 *     笔栏朝画布内伸出一栏。属性作用于当前笔；拿着橡皮 / 套索时改属性 = 拿起上一支笔再改。
 *     不透明度轨道 = 棋盘格底 + “透明 → 当前色”渐变（一眼看出透明程度）。
 * 位置由挂载方按 penBarEdges / penBarShift 摆（自身不包透明整屏层：透明包裹会让点笔栏的触摸同时落到下面的画布上）。
 * 书写时笔栏不变灰、不变淡：只在点笔 / 拖动 / 展开属性时变化。
 * 为什么不直接用 Pen Kit 的：它的工具栏长在 HandwriteComponent 里面，不能单独拿出来驱动我们的画布
 * （导图和笔迹要在同一张画布上当元素），所以用系统 Canvas + Slider + Toggle + Grid + PanGesture 组合。
 * 吸管取色用 Pen Kit 的系统取色器 imageFeaturePicker.pickForResult（与华为笔记同一个）。
 * 依据：
 *   Canvas https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-components-canvas-canvas
 *   Slider https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-slider
 *   sweepGradient / linearGradient https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-gradient-color
 *   PanGesture https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pangesture
 *   PersistentStorage https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-state-management
 *   imageFeaturePicker（@hms.officeservice.imageFeaturePicker.d.ts，5.0.0(12)）
 */
import { imageFeaturePicker, stylusInteraction } from '@kit.Penkit';
import { LengthMetrics, SegmentButton, SegmentButtonOptions } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASER, TOOL_LASSO } from './PenDock';
import { PEN_ERASER, PEN_LASER, PEN_LASSO, PenBody, PenDir } from './PenBody';
import { levelToWidth, PALETTE, PEN_PALETTE, penSpec, PenSpec, widthToLevel } from './PenCatalog';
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
/**
 * 默认停底部居中（07 打磨清单 2.3：与 Pen Kit 手写页套件栏、华为笔记一致，两页默认位置一样）；可拖到左右吸附，
 * 用户拖过的位置记在 PersistentStorage 里，不受默认值影响（2026-11-05 用户要过放右边，那台平板上已记成右侧）
 */
export const PEN_BAR_DEFAULT_DOCK: number = PenBarDock.Bottom;
/** 收藏笔（JSON 数组，元素见 PenFav）与收藏栏是否显示（第二轮 A6，照华为笔记 + Noteshelf） */
export const PEN_FAVS: string = 'motu.penBar.favs';
export const PEN_FAVS_SHOWN: string = 'motu.penBar.favsShown';
/** 最多收藏几支（笔栏竖排时高度有限） */
const FAVS_MAX: number = 5;
/**
 * 笔身动作（第二轮 A7，Pen Kit stylusInteraction，5.1.1(19) 起）：双击笔身 / 捏一下笔身做什么。
 * 取值 'eraser'（笔 ↔ 橡皮）/ 'prev'（换回上一支笔）/ 'props'（展开 / 收起属性）/ 'none'。
 * 双击读设置页（organize/SettingsPage“双击笔身”，model.penDoubleTap）；捏一下设置页还没有，读 AppStorage 键，默认换回上一支笔。
 */
export const STYLUS_SQUEEZE: string = 'motu.stylus.squeeze';
const STYLUS_SQUEEZE_DEFAULT: string = 'prev';

/** 一支收藏笔：笔型 + 颜色 + 粗细 + 不透明度 + 压感，点一下整套换上 */
interface PenFav {
  kind: string;
  color: string;
  width: number;
  opacity: number;
  pressure: boolean;
}

/** 离画布边缘的距离 */
const EDGE: number = 12;
/** 属性面板宽度（气泡，三种停靠同一布局） */
const PROPS_W: number = 280;
/** 窄于这个宽度（竖屏）时，横排笔栏只放当前色、不排 9 个色点 */
const STRIP_MIN_W: number = 960;
/** 竖排时一支笔占的格子（长 × 宽）；横排时反过来 */
const SLOT_LONG: number = 66;
const SLOT_SHORT: number = 40;
/** 没选中的笔缩回去多少（选中的笔伸出来） */
const TUCK: number = 15;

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

/** 橡皮模式，顺序与属性栏 SegmentButton 一致 */
const ERASE_MODES: string[] = ['point', 'lasso', 'stroke'];
const ERASE_HINTS: string[] = ['方块擦头，只擦掉划过的那一段', '画一圈，圈里的笔迹擦掉', '碰到哪笔，整笔擦掉'];

const ALL_KINDS: BrushKind[] = [BrushKind.Fountain, BrushKind.Ballpoint, BrushKind.Pencil, BrushKind.Highlighter,
  BrushKind.Marker, BrushKind.Fineliner, BrushKind.Brush, BrushKind.Calligraphy];

/** 存盘的笔型名 → 枚举（认不出按钢笔） */
function kindOf(s: string): BrushKind {
  for (const k of ALL_KINDS) {
    if (k.toString() === s) {
      return k;
    }
  }
  return BrushKind.Fountain;
}

function hex2(v: number): string {
  const s: string = Math.round(Math.min(255, Math.max(0, v))).toString(16).toUpperCase();
  return s.length < 2 ? '0' + s : s;
}

/** #RRGGBB → rgba(...)，渐变两端用 */
function rgbaOf(hex: string, a: number): string {
  const h: string = hex.replace('#', '');
  if (h.length < 6) {
    return `rgba(44,47,54,${a})`;
  }
  const t: string = h.length === 8 ? h.substring(2) : h;
  return `rgba(${parseInt(t.substring(0, 2), 16)},${parseInt(t.substring(2, 4), 16)},${parseInt(t.substring(4, 6), 16)},${a})`;
}

/** 颜色圆点（组件而不是 @Builder：选中状态要随 @Prop 刷新） */
@Component
struct InkDot {
  @Prop hex: string = '#2C2F36';
  @Prop picked: boolean = false;
  @Prop dot: number = 22;
  onPick: (c: string) => void = () => {
  };

  build() {
    Stack() {
      Circle()
        .width(this.dot + 9)
        .height(this.dot + 9)
        .fillOpacity(0)
        .stroke(this.hex)
        .strokeWidth(2)
        .opacity(this.picked ? 1 : 0)
      Circle()
        .width(this.dot)
        .height(this.dot)
        .fill(this.hex)
        .stroke('rgba(0,0,0,0.08)')
        .strokeWidth(1)
    }
    .width(this.dot + 12)
    .height(this.dot + 12)
    .accessibilityText(`颜色 ${this.hex}`)
    .onClick(() => this.onPick(this.hex))
  }
}

/** 不透明度滑条：棋盘格底 + “透明 → 当前色”渐变 + 透明轨道的 Slider */
@Component
struct OpacityTrack {
  @Prop hex: string = '#2C2F36';
  @Prop value: number = 100;
  onPick: (v: number) => void = () => {
  };
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private g: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private trackW: number = 0;

  private paint(): void {
    const g: CanvasRenderingContext2D = this.g;
    const h: number = 16;
    g.clearRect(0, 0, this.trackW, h);
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, this.trackW, h);
    g.fillStyle = '#E2E5E9';
    const s: number = 4;
    for (let y = 0; y < h; y += s) {
      for (let x = ((y / s) % 2) * s; x < this.trackW; x += s * 2) {
        g.fillRect(x, y, s, s);
      }
    }
  }

  build() {
    Stack() {
      Stack() {
        Canvas(this.g)
          .width('100%')
          .height(16)
          .onReady(() => this.paint())
          .onAreaChange((o: Area, n: Area) => {
            this.trackW = Number(n.width);
            this.paint();
          })
        Row()
          .width('100%')
          .height(16)
          .linearGradient({ angle: 90, colors: [[rgbaOf(this.hex, 0), 0], [rgbaOf(this.hex, 1), 1]] })
      }
      .width('100%')
      .height(16)
      .borderRadius(8)
      .clip(true)
      .padding(0)
      .margin({ left: 2, right: 2 })
      Slider({ value: this.value, min: 10, max: 100, step: 1 })
        .width('100%')
        .trackThickness(16)
        .trackColor(Color.Transparent)
        .selectedColor(Color.Transparent)
        .blockColor('#FFFFFF')
        .blockSize({ width: 22, height: 22 })
        .blockBorderColor('rgba(0,0,0,0.12)')
        .blockBorderWidth(1)
        .onChange((v: number) => this.onPick(v))
    }
    .width('100%')
    .height(30)
  }
}

/** 收藏栏里的一支笔：浅底圆 + 按粗细缩放的墨点 + 右下角笔型首字（组件：选中状态随 @Prop 刷新） */
@Component
struct FavDot {
  @Prop hex: string = '#2C2F36';
  @Prop alpha: number = 1;
  @Prop dot: number = 8;
  @Prop badge: string = '';
  @Prop picked: boolean = false;

  build() {
    Stack() {
      Circle()
        .width(30)
        .height(30)
        .fill(this.picked ? Colors.accentSoft : '#F2F3F5')
        .stroke(this.picked ? Colors.accent : 'rgba(0,0,0,0.06)')
        .strokeWidth(this.picked ? 1.5 : 1)
      Circle()
        .width(this.dot)
        .height(this.dot)
        .fill(this.hex)
        .fillOpacity(this.alpha)
      Text(this.badge)
        .fontSize(8)
        .fontColor(Colors.textSecondary)
        .width(13)
        .height(13)
        .textAlign(TextAlign.Center)
        .borderRadius(6.5)
        .backgroundColor(Colors.bgContent)
        .position({ x: 21, y: 21 })
    }
    .width(36)
    .height(36)
  }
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
  @StorageLink('motu.penBar.favs') favsJson: string = '[]';
  @StorageLink('motu.penBar.favsShown') favsShown: boolean = true;
  @State private paletteOpen: boolean = false;
  /** 拖动中笔栏跟手的位移（松手吸附后归零） */
  @State private dragX: number = 0;
  @State private dragY: number = 0;
  /** 拿着橡皮 / 套索时，属性改的是这支笔 */
  @State private lastPen: number = 0;
  /** 橡皮模式（SegmentButton 选中项：0 精准擦 / 1 圈擦 / 2 整笔擦） */
  @State @Watch('onEraseSeg') private eraseIdx: number[] = [0];
  @State private eraseOptions: SegmentButtonOptions = SegmentButtonOptions.tab({
    buttons: [{ text: '精准擦' }, { text: '圈擦' }, { text: '整笔擦' }]
  });
  /** 套索形状（SegmentButton 选中项：0 自由 / 1 矩形） */
  @State @Watch('onLassoSeg') private lassoIdx: number[] = [0];
  @State private lassoOptions: SegmentButtonOptions = SegmentButtonOptions.tab({
    buttons: [{ text: '自由套索' }, { text: '矩形套索' }]
  });
  private dragStartX: number = 0;
  private dragStartY: number = 0;
  /** 属性气泡被“点外面”收起的时刻（防止同一次点击又把它打开） */
  private propsClosedAt: number = 0;
  /** 换笔前拿着的那支（捏一下笔身“换回上一支笔”用） */
  private prevPen: number = -1;
  private stylusOn: boolean = false;
  private onDoubleTap = (): void => {
    this.stylusAction(this.model.penDoubleTap);
  };
  private onSqueeze = (): void => {
    this.stylusAction(AppStorage.get<string>(STYLUS_SQUEEZE) ?? STYLUS_SQUEEZE_DEFAULT);
  };

  aboutToAppear(): void {
    if (this.model.penTool < this.model.penSlots.length) {
      this.lastPen = this.model.penTool;
    }
    this.eraseIdx = [Math.max(0, ERASE_MODES.indexOf(this.model.eraserMode))];
    this.lassoIdx = [this.model.lassoMode === 'rect' ? 1 : 0];
    this.propsOpen = false;  // 属性是气泡，进页面时不自动弹
    // 笔身双击 / 捏一下：笔栏在场（导图页书写时）才接，离开就退订
    if (canIUse('SystemCapability.Stylus.StylusService')) {
      try {
        stylusInteraction.on('doubleTap', this.onDoubleTap);
        stylusInteraction.on('squeeze', this.onSqueeze);
        this.stylusOn = true;
      } catch (e) {
        Log.w(`笔身动作订阅失败 ${(e as BusinessError).code} ${(e as BusinessError).message}`);
      }
    }
  }

  aboutToDisappear(): void {
    if (!this.stylusOn) {
      return;
    }
    try {
      stylusInteraction.off('doubleTap', this.onDoubleTap);
      stylusInteraction.off('squeeze', this.onSqueeze);
    } catch (e) {
      Log.w(`笔身动作退订失败 ${(e as BusinessError).message}`);
    }
    this.stylusOn = false;
  }

  /** 笔身动作：笔 ↔ 橡皮 / 换回上一支笔 / 属性开合 */
  private stylusAction(action: string): void {
    if (action === 'eraser') {
      this.pick(this.holdingEraser() ? this.currentPen() : TOOL_ERASER);
    } else if (action === 'prev' || action === 'lastPen') {
      if (this.prevPen >= 0 && this.prevPen < this.model.penSlots.length && this.prevPen !== this.currentPen()) {
        this.pick(this.prevPen);
      } else if (!this.holdingPen()) {
        this.pick(this.currentPen());  // 拿着橡皮 / 套索：回到当前笔
      }
    } else if (action === 'props') {
      this.toggleProps();
    }
  }

  onEraseSeg(): void {
    const i: number = this.eraseIdx.length > 0 ? this.eraseIdx[0] : 0;
    const mode: string = ERASE_MODES[Math.min(ERASE_MODES.length - 1, Math.max(0, i))];
    // 只在用户切了模式时下发（aboutToAppear 里同步初值也会触发 @Watch，不能因此把工具切成橡皮）
    if (mode !== this.model.eraserMode) {
      this.actions?.setEraser(mode, this.model.eraserSize);
    }
  }

  onLassoSeg(): void {
    const mode: string = (this.lassoIdx.length > 0 ? this.lassoIdx[0] : 0) === 1 ? 'rect' : 'free';
    // 同 onEraseSeg：只在用户切了形状时下发
    if (mode !== this.model.lassoMode) {
      this.actions?.setLassoMode(mode);
    }
  }

  private holdingEraser(): boolean {
    return this.model.penTool === TOOL_ERASER;
  }

  private vertical(): boolean {
    return this.dock !== PenBarDock.Bottom;
  }

  /** 笔栏上的笔（笔槽顺序 = 钢笔 圆珠笔 铅笔 荧光笔 马克笔 毛笔，见 PenDock.defaultPenSlots） */
  private penTools(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.model.penSlots.length; i++) {
      out.push(i);
    }
    return out;
  }

  /** 横排且够宽时笔栏里排 9 个色点（竖排、竖屏只放当前色，点它看全部颜色） */
  private showStrip(): boolean {
    return !this.vertical() && (this.model.widthVp <= 0 || this.model.widthVp >= STRIP_MIN_W);
  }

  /** 属性气泡朝画布内弹：底部停靠往上，右侧停靠往左，左侧停靠往右 */
  private propsPlacement(): Placement {
    if (this.dock === PenBarDock.Right) {
      return Placement.Left;
    }
    if (this.dock === PenBarDock.Left) {
      return Placement.Right;
    }
    return Placement.Top;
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
    if (tool === TOOL_LASER) {
      return '激光笔';
    }
    return this.spec(tool).name;
  }

  /** 笔身组件认的名字 */
  private bodyKind(tool: number): string {
    if (tool === TOOL_ERASER) {
      return PEN_ERASER;
    }
    if (tool === TOOL_LASSO) {
      return PEN_LASSO;
    }
    if (tool === TOOL_LASER) {
      return PEN_LASER;
    }
    return (this.slot(tool)?.kind ?? BrushKind.Fountain).toString();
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

  private curOpacity(): number {
    return Math.round((this.slot(this.currentPen())?.opacity ?? 1) * 100);
  }

  /** 属性面板的颜色：统一 9 色（R4）；当前色不在里面（吸管 / 更多颜色挑的）时放最前面，好看出选的是哪个 */
  private penColors(): string[] {
    const cur: string = this.curColor().toUpperCase();
    for (const c of PEN_PALETTE) {
      if (c.toUpperCase() === cur) {
        return PEN_PALETTE;
      }
    }
    return [this.curColor()].concat(PEN_PALETTE);
  }

  private isPicked(c: string): boolean {
    return this.curColor().toUpperCase() === c.toUpperCase();
  }

  private pick(tool: number): void {
    if (tool < this.model.penSlots.length) {
      const cur: number = this.currentPen();
      if (tool !== cur) {
        this.prevPen = cur;
      }
      this.lastPen = tool;
    }
    this.actions?.selectTool(tool);
  }

  // ---------------- 收藏笔 ----------------

  private favs(): PenFav[] {
    try {
      const v: PenFav[] = JSON.parse(this.favsJson) as PenFav[];
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }

  private favIs(f: PenFav, s: PenSlot | undefined): boolean {
    return s !== undefined && f.kind === s.kind.toString() && f.color.toUpperCase() === s.color.toUpperCase() &&
      Math.abs(f.width - s.width) < 0.01 && Math.abs(f.opacity - s.opacity) < 0.01 && f.pressure === s.pressure;
  }

  /** 拿着的笔正好是某支收藏笔（属性栏的星标点亮、收藏栏那一格高亮） */
  private favPicked(f: PenFav): boolean {
    return this.holdingPen() && this.favIs(f, this.slot(this.model.penTool));
  }

  private starred(): boolean {
    const s: PenSlot | undefined = this.slot(this.currentPen());
    return this.favs().some((f: PenFav) => this.favIs(f, s));
  }

  /** 星标：当前笔已收藏就移出，否则收进最前面（满了挤掉最旧的），并打开收藏栏 */
  private toggleFav(): void {
    const s: PenSlot | undefined = this.slot(this.currentPen());
    if (s === undefined) {
      return;
    }
    const list: PenFav[] = this.favs();
    const kept: PenFav[] = list.filter((f: PenFav) => !this.favIs(f, s));
    if (kept.length < list.length) {
      this.favsJson = JSON.stringify(kept);
      this.actions?.showToast('已移出收藏');
      return;
    }
    const f: PenFav = {
      kind: s.kind.toString(), color: s.color, width: s.width, opacity: s.opacity, pressure: s.pressure
    };
    this.favsJson = JSON.stringify([f].concat(kept).slice(0, FAVS_MAX));
    this.favsShown = true;
  }

  /** 点收藏笔：优先换到同笔型的笔槽，没有就把当前笔换成这个笔型；颜色、粗细、不透明度、压感整套换上 */
  private applyFav(f: PenFav): void {
    let slot: number = -1;
    for (let i = 0; i < this.model.penSlots.length; i++) {
      if (this.model.penSlots[i].kind.toString() === f.kind) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      slot = this.currentPen();
      this.actions?.setSlotKind(slot, kindOf(f.kind));
    }
    this.pick(slot);
    this.actions?.selectColor(f.color);
    this.actions?.setSlotWidth(slot, f.width);
    this.actions?.setSlotOpacity(slot, f.opacity);
    this.actions?.setSlotPressure(slot, f.pressure);
  }

  private removeFav(f: PenFav): void {
    this.favsJson = JSON.stringify(this.favs().filter((g: PenFav) => !(g.kind === f.kind &&
      g.color.toUpperCase() === f.color.toUpperCase() && Math.abs(g.width - f.width) < 0.01 &&
      Math.abs(g.opacity - f.opacity) < 0.01 && g.pressure === f.pressure)));
    this.actions?.showToast('已移出收藏');
  }

  /** 收藏栏墨点直径：按粗细缩放（5–18） */
  private favDot(f: PenFav): number {
    return Math.min(18, Math.max(5, 4 + f.width * 1.4));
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

  private penDir(): number {
    if (this.dock === PenBarDock.Left) {
      return PenDir.Right;
    }
    if (this.dock === PenBarDock.Right) {
      return PenDir.Left;
    }
    return PenDir.Up;
  }

  /** 笔在格子里的位移：选中的笔伸出来，没选中的缩回去 TUCK */
  private penShift(tool: number): TranslateOptions {
    const out: number = this.model.penTool === tool ? 1 : TUCK;
    if (this.dock === PenBarDock.Left) {
      return { x: -out, y: 0 };
    }
    if (this.dock === PenBarDock.Right) {
      return { x: out, y: 0 };
    }
    return { x: 0, y: out };
  }

  private slotAlign(): Alignment {
    if (this.dock === PenBarDock.Left) {
      return Alignment.End;
    }
    if (this.dock === PenBarDock.Right) {
      return Alignment.Start;
    }
    return Alignment.Top;
  }

  private toggleProps(): void {
    // 气泡开着时点已选中的笔：按下那一刻气泡已被“点外面”收起，这次点击不要再把它打开
    if (!this.propsOpen && Date.now() - this.propsClosedAt < 400) {
      return;
    }
    this.paletteOpen = false;
    this.propsOpen = !this.propsOpen;
  }

  // ---------------- 属性面板（气泡：再点已选中的笔弹出，点外面收起） ----------------

  @Builder
  header(label: string, value: string) {
    Row() {
      Text(label).fontSize(14).fontColor(Colors.textPrimary)
      Blank()
      Text(value).fontSize(14).fontColor(Colors.textSecondary)
    }
    .width('100%')
  }

  @Builder
  widthBlock() {
    Column({ space: 4 }) {
      this.header('粗细', `${this.level(this.currentPen())}`)
      Slider({
        value: this.level(this.currentPen()),
        min: this.spec(this.currentPen()).levelMin,
        max: this.spec(this.currentPen()).levelMax,
        step: 1
      })
        .width('100%')
        .trackThickness(4)
        .selectedColor(Colors.accent)
        .blockColor('#FFFFFF')
        .blockSize({ width: 22, height: 22 })
        .blockBorderColor('rgba(0,0,0,0.12)')
        .blockBorderWidth(1)
        .onChange((v: number) => this.setLevel(v))
    }
    .width('100%')
  }

  @Builder
  pressureBlock() {
    if (this.spec(this.currentPen()).pressure) {
      Row() {
        Text('压感').fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.slot(this.currentPen())?.pressure ?? true })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => {
            const p: number = this.ensurePen();
            this.actions?.setSlotPressure(p, on);
          })
      }
      .width('100%')
      .height(32)
      // 压感灵敏度（照华为笔记 0–100%，所有有压感的笔共用一个；50 = 默认手感）
      if (this.slot(this.currentPen())?.pressure ?? true) {
        Column({ space: 4 }) {
          this.header('压感灵敏度', `${this.model.pressureSens}%`)
          Slider({ value: this.model.pressureSens, min: 0, max: 100, step: 5 })
            .width('100%')
            .trackThickness(4)
            .selectedColor(Colors.accent)
            .blockColor('#FFFFFF')
            .blockSize({ width: 22, height: 22 })
            .blockBorderColor('rgba(0,0,0,0.12)')
            .blockBorderWidth(1)
            .onChange((v: number, mode: SliderChangeMode) => {
              if (mode === SliderChangeMode.End || mode === SliderChangeMode.Click) {
                this.actions?.setPressureSens(v);
              }
            })
        }
        .width('100%')
      }
    }
  }

  /** 荧光笔专属：置于笔迹下方（荧光不盖住字） */
  @Builder
  highlighterBlock() {
    if (this.slot(this.currentPen())?.kind === BrushKind.Highlighter) {
      Row() {
        Text('置于笔迹下方').fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.model.hlBelow })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => this.actions?.setHlBelow(on))
      }
      .width('100%')
      .height(32)
      Row() {
        Text('直线绘制').fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.model.hlStraight })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => this.actions?.setHlStraight(on))
      }
      .width('100%')
      .height(32)
    }
  }

  @Builder
  opacityBlock() {
    Column({ space: 4 }) {
      this.header('不透明度', `${this.curOpacity()}%`)
      OpacityTrack({
        hex: this.curColor(), value: this.curOpacity(), onPick: (v: number) => {
          const p: number = this.ensurePen();
          this.actions?.setSlotOpacity(p, v / 100);
        }
      })
    }
    .width('100%')
  }

  /** 颜色：标题行右边放吸管 / 色轮（更多颜色），下面一套 8 色 */
  @Builder
  colorBlock(cols: number) {
    Column({ space: 4 }) {
      Row({ space: 6 }) {
        Text('颜色').fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.eyedropper')).fontSize(17).fontColor([Colors.textPrimary])
        }
        .width(30)
        .height(30)
        .backgroundColor('#F2F3F5')
        .accessibilityText('吸管')
        .onClick(() => this.pickColor())
        // 色轮：更多颜色
        Stack() {
          Row()
            .width(22)
            .height(22)
            .borderRadius(11)
            .sweepGradient({
              center: [11, 11],
              start: 0,
              end: 360,
              colors: [['#FF4D4F', 0], ['#FFC53D', 0.17], ['#73D13D', 0.33], ['#36CFC9', 0.5], ['#4096FF', 0.67],
                ['#B37FEB', 0.83], ['#FF4D4F', 1]]
            })
          Circle()
            .width(this.paletteOpen ? 10 : 0)
            .height(this.paletteOpen ? 10 : 0)
            .fill('#FFFFFF')
        }
        .width(30)
        .height(30)
        .accessibilityText(this.paletteOpen ? '收起更多颜色' : '更多颜色')
        .onClick(() => {
          this.paletteOpen = !this.paletteOpen;
        })
      }
      .width('100%')
      Grid() {
        ForEach(this.penColors(), (c: string) => {
          GridItem() {
            InkDot({ hex: c, picked: this.isPicked(c), dot: 22, onPick: (v: string) => this.setColor(v) })
          }
        }, (c: string) => c)
      }
      .columnsTemplate('1fr '.repeat(cols).trim())
      .width('100%')
      .height(Math.ceil(this.penColors().length / cols) * 36)
      if (this.paletteOpen) {
        Grid() {
          ForEach(PALETTE, (c: string) => {
            GridItem() {
              InkDot({ hex: c, picked: this.isPicked(c), dot: 18, onPick: (v: string) => this.setColor(v) })
            }
          }, (c: string) => c)
        }
        .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr')
        .width('100%')
        .height(4 * 30)
      }
    }
    .width('100%')
  }

  @Builder
  propsTitle() {
    Row({ space: 8 }) {
      Text(this.spec(this.currentPen()).name)
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
      if (!this.holdingPen()) {
        Text('改了就换回这支笔')
          .fontSize(11)
          .fontColor(Colors.textTertiary)
      }
      Blank()
      // 收藏：把这支笔连同颜色、粗细、不透明度收进笔栏的收藏栏（再点一下移出）
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph(this.starred() ? $r('sys.symbol.star_fill') : $r('sys.symbol.star'))
          .fontSize(18)
          .fontColor([this.starred() ? '#F5A623' : Colors.textSecondary])
      }
      .width(30)
      .height(30)
      .backgroundColor(Color.Transparent)
      .accessibilityText(this.starred() ? '移出收藏' : '收藏这支笔')
      .onClick(() => this.toggleFav())
    }
    .width('100%')
  }

  /** 收藏栏显示开关（有收藏时才出现） */
  @Builder
  favsSwitch() {
    if (this.favs().length > 0) {
      Row() {
        Text(`笔栏显示收藏（${this.favs().length}）`).fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.favsShown })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => {
            this.favsShown = on;
          })
      }
      .width('100%')
      .height(32)
    }
  }

  /** 橡皮属性：模式 + 擦头大小（圈擦不用大小） */
  @Builder
  eraserPanel() {
    Column({ space: 14 }) {
      Text('橡皮')
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .width('100%')
      Divider().color(Colors.lineSubtle)
      SegmentButton({ options: this.eraseOptions, selectedIndexes: $eraseIdx })
      Text(ERASE_HINTS[Math.max(0, ERASE_MODES.indexOf(this.model.eraserMode))])
        .fontSize(12)
        .fontColor(Colors.textTertiary)
        .width('100%')
      Row() {
        Text('仅擦荧光笔').fontSize(14).fontColor(Colors.textPrimary)
        Blank()
        Toggle({ type: ToggleType.Switch, isOn: this.model.eraserHlOnly })
          .selectedColor(Colors.accent)
          .onChange((on: boolean) => this.actions?.setEraserHlOnly(on))
      }
      .width('100%')
      .height(32)
      if (this.model.eraserMode !== 'lasso') {
        Column({ space: 6 }) {
          this.header('大小', `${this.model.eraserSize}`)
          Row({ space: 12 }) {
            Slider({ value: this.model.eraserSize, min: 8, max: 80, step: 2 })
              .layoutWeight(1)
              .trackThickness(4)
              .selectedColor(Colors.accent)
              .blockColor('#FFFFFF')
              .blockSize({ width: 22, height: 22 })
              .blockBorderColor('rgba(0,0,0,0.12)')
              .blockBorderWidth(1)
              .onChange((v: number) => this.actions?.setEraser(this.model.eraserMode, v))
            // 擦头预览：真实大小的方块（最大 44 显示）
            Stack() {
              Row()
                .width(Math.min(44, this.model.eraserSize))
                .height(Math.min(44, this.model.eraserSize))
                .borderRadius(3)
                .border({ width: 1.2, color: this.model.eraserMode === 'stroke' ? '#F0586A' : '#8A94A6' })
                .backgroundColor('#FFFFFF')
            }
            .width(48)
            .height(48)
          }
          .width('100%')
        }
        .width('100%')
      }
    }
    .width(PROPS_W)
    .padding({ left: 18, right: 14, top: 16, bottom: 14 })
  }

  /** 套索面板里的一个操作钮：图标 + 字 */
  @Builder
  lassoBtn(icon: Resource, label: string, op: string, factor: number) {
    Column({ space: 2 }) {
      SymbolGlyph(icon).fontSize(18).fontColor([Colors.textPrimary])
      Text(label).fontSize(10).fontColor(Colors.textSecondary)
    }
    .width(52)
    .height(46)
    .justifyContent(FlexAlign.Center)
    .borderRadius(10)
    .backgroundColor('#F2F3F5')
    .accessibilityText(label)
    .onClick(() => this.runLasso(op, '', factor))
  }

  /** 套索选中后的操作下发引擎；没选中时提示先圈 */
  private runLasso(op: string, color: string, factor: number): void {
    const r: string = this.actions?.lassoOp(op, color, factor) ?? '';
    if (r.indexOf('没有选中') >= 0) {
      this.actions?.showToast('先用套索圈住笔迹');
    } else if (r.indexOf('附近没有卡片') >= 0) {
      this.actions?.showToast('附近没有卡片');
    } else if (op === 'attach' && r.indexOf('"ok":true') >= 0) {
      this.actions?.showToast('已收进最近的卡片，之后跟着卡片移动');
    }
  }

  /** 套索属性：形状（自由 / 矩形）+ 圈选后的操作（照华为笔记套索菜单） */
  @Builder
  lassoPanel() {
    Column({ space: 12 }) {
      Text('套索')
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .width('100%')
      Divider().color(Colors.lineSubtle)
      SegmentButton({ options: this.lassoOptions, selectedIndexes: $lassoIdx })
      Text('圈住笔迹后：').fontSize(12).fontColor(Colors.textTertiary).width('100%')
      Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(8), cross: LengthMetrics.vp(8) } }) {
        this.lassoBtn($r('sys.symbol.plus_square_on_square'), '复制', 'copy', 1)
        this.lassoBtn($r('sys.symbol.trash'), '删除', 'delete', 1)
        this.lassoBtn($r('sys.symbol.minus_magnifyingglass'), '缩小', 'scale', 0.8)
        this.lassoBtn($r('sys.symbol.plus_magnifyingglass'), '放大', 'scale', 1.25)
        this.lassoBtn($r('sys.symbol.minus'), '变细', 'width', 0.75)
        this.lassoBtn($r('sys.symbol.plus'), '变粗', 'width', 1.33)
        this.lassoBtn($r('sys.symbol.square_and_arrow_down'), '收进卡片', 'attach', 1)
      }
      .width('100%')
      Text('改颜色').fontSize(14).fontColor(Colors.textPrimary).width('100%')
      Grid() {
        ForEach(PEN_PALETTE, (c: string) => {
          GridItem() {
            InkDot({ hex: c, picked: false, dot: 20, onPick: (v: string) => this.runLasso('color', v, 1) })
          }
        }, (c: string) => c)
      }
      .columnsTemplate('1fr 1fr 1fr 1fr 1fr')
      .width('100%')
      .height(68)
    }
    .width(PROPS_W)
    .padding({ left: 18, right: 14, top: 16, bottom: 14 })
  }

  /**
   * 属性面板（三种停靠同一布局，07 打磨清单 2.3）：笔名 → 粗细 → 压感 → 不透明度 → 颜色；
   * 拿着橡皮时是橡皮属性，拿着套索时是套索操作。放在气泡里（bindPopup），点外面自动收起
   */
  @Builder
  propsPanel() {
    if (this.holdingEraser()) {
      this.eraserPanel()
    } else if (this.model.penTool === TOOL_LASSO) {
      this.lassoPanel()
    } else {
      Scroll() {
        Column({ space: 14 }) {
          this.propsTitle()
          Divider().color(Colors.lineSubtle)
          this.widthBlock()
          this.pressureBlock()
          this.highlighterBlock()
          this.opacityBlock()
          Divider().color(Colors.lineSubtle)
          this.colorBlock(5)
          this.favsSwitch()
        }
        .width(PROPS_W)
        .padding({ left: 18, right: 14, top: 16, bottom: 14 })
      }
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .constraintSize({ maxHeight: Math.max(240, this.model.heightVp - 200) })
    }
  }

  // ---------------- 笔与开关 ----------------

  @Builder
  penButton(tool: number) {
    Stack({ alignContent: this.slotAlign() }) {
      PenBody({
        kind: this.bodyKind(tool),
        ink: this.slot(tool)?.color ?? '#2C2F36',
        inkAlpha: this.slot(tool)?.opacity ?? 1,
        dir: this.penDir()
      })
        .translate(this.penShift(tool))
        .animation({ duration: 180, curve: Curve.EaseOut })
    }
    .width(this.vertical() ? SLOT_LONG : SLOT_SHORT + 6)
    .height(this.vertical() ? SLOT_SHORT : SLOT_LONG)
    .clip(true)
    .accessibilityText(this.toolName(tool))
    .onClick(() => {
      if (this.model.penTool === tool && (this.slot(tool) !== undefined || tool === TOOL_ERASER || tool === TOOL_LASSO)) {
        this.toggleProps();  // 再点一次已选中的笔 / 橡皮 / 套索 = 弹出 / 收起属性气泡
      } else {
        this.pick(tool);
      }
    })
    .gesture(LongPressGesture({ duration: 400 }).onAction(() => {
      if (this.slot(tool) !== undefined || tool === TOOL_ERASER || tool === TOOL_LASSO) {
        this.pick(tool);
        this.paletteOpen = false;
        this.propsOpen = true;
      }
    }))
  }

  /** 图标圆钮（07 R3 / R5：SymbolGlyph 线性图标、40vp、无底色，按下有系统按压态） */
  @Builder
  iconBtn(icon: Resource, label: string, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon).fontSize(20).fontColor([Colors.textPrimary])
    }
    .width(40)
    .height(40)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(onTap)
  }

  /** 撤销 / 重做：放在笔栏最前（与 Pen Kit 套件栏一致） */
  @Builder
  undoRedo() {
    this.iconBtn($r('sys.symbol.undo'), '撤销', () => this.actions?.undo())
    this.iconBtn($r('sys.symbol.redo'), '重做', () => this.actions?.redo())
  }

  /** 当前色（大一号，点它展开属性看全部颜色）+ 横排够宽时 9 个色点（R4） */
  @Builder
  colorStrip() {
    Stack() {
      Circle()
        .width(26)
        .height(26)
        .fill(this.curColor())
        .fillOpacity(this.curOpacity() / 100)
        .stroke('rgba(0,0,0,0.12)')
        .strokeWidth(1)
    }
    .width(40)
    .height(40)
    .accessibilityText('当前颜色，点开看全部颜色')
    .onClick(() => {
      this.ensurePen();
      this.paletteOpen = false;
      this.propsOpen = true;
    })
    if (this.showStrip()) {
      ForEach(PEN_PALETTE, (c: string) => {
        InkDot({ hex: c, picked: this.isPicked(c), dot: 16, onPick: (v: string) => this.setColor(v) })
      }, (c: string) => c)
    }
  }

  @Builder
  foldButton() {
    this.iconBtn($r('sys.symbol.arrow_down_right_and_arrow_up_left'), '收起笔栏', () => {
      this.propsOpen = false;
      this.folded = true;
    })
  }

  /** 拖动把手：小横条（整条笔栏的空白处也能拖） */
  @Builder
  grip() {
    Row()
      .width(this.vertical() ? 22 : 4)
      .height(this.vertical() ? 4 : 22)
      .borderRadius(2)
      .backgroundColor(Colors.lineSubtle)
  }

  @Builder
  sep() {
    if (this.vertical()) {
      Divider().width(30).color(Colors.lineSubtle).margin({ top: 4, bottom: 4 })
    } else {
      Divider().vertical(true).height(28).color(Colors.lineSubtle).margin({ left: 4, right: 4 })
    }
  }

  @Builder
  pens() {
    ForEach(this.penTools(), (t: number) => {
      this.penButton(t)
    }, (t: number) => t.toString())
  }

  /** 收藏栏：点一下整套换上，长按移出 */
  @Builder
  favBar() {
    if (this.favsShown && this.favs().length > 0) {
      this.sep()
      ForEach(this.favs(), (f: PenFav) => {
        FavDot({
          hex: f.color,
          alpha: f.opacity,
          dot: this.favDot(f),
          badge: penSpec(kindOf(f.kind)).name.substring(0, 1),
          picked: this.favPicked(f)
        })
          .accessibilityText(`收藏：${penSpec(kindOf(f.kind)).name}`)
          .onClick(() => this.applyFav(f))
          .gesture(LongPressGesture({ duration: 500 }).onAction(() => this.removeFav(f)))
      }, (f: PenFav) => `${f.kind}|${f.color}|${f.width}|${f.opacity}|${f.pressure}`)
    }
  }

  /**
   * 笔栏内容（07 打磨清单 2.3，导图页与手写页同一顺序）：
   * 撤销 重做 | 当前色 + 9 色 | 钢笔 圆珠笔 铅笔 荧光笔 马克笔 毛笔 | 橡皮 套索 激光笔 |（收藏）| 收起。
   * 属性面板不在栏里，再点已选中的笔弹气泡（见 build 的 bindPopup）
   */
  @Builder
  barContent() {
    if (this.vertical()) {
      Column() {
        this.grip()
        this.undoRedo()
        this.sep()
        this.colorStrip()
        this.sep()
        Column() {
          this.pens()
        }
        this.sep()
        this.penButton(TOOL_ERASER)
        this.penButton(TOOL_LASSO)
        this.penButton(TOOL_LASER)
        this.favBar()
        this.sep()
        this.foldButton()
      }
      .alignItems(HorizontalAlign.Center)
      .padding({ top: 10, bottom: 8 })
    } else {
      Row() {
        this.grip()
        Row() {
          this.undoRedo()
        }
        .margin({ left: 6 })
        this.sep()
        this.colorStrip()
        this.sep()
        Row() {
          this.pens()
        }
        this.sep()
        this.penButton(TOOL_ERASER)
        this.penButton(TOOL_LASSO)
        this.penButton(TOOL_LASER)
        this.favBar()
        this.sep()
        this.foldButton()
      }
      .alignItems(VerticalAlign.Center)
      .padding({ left: 12, right: 8 })
    }
  }

  build() {
    Stack() {
      if (this.folded) {
        // 收起：一个圆钮，露出当前笔的笔尖
        Stack({ alignContent: Alignment.Top }) {
          PenBody({
            kind: this.bodyKind(this.model.penTool < this.model.penSlots.length || this.model.penTool === TOOL_ERASER ||
              this.model.penTool === TOOL_LASSO ? this.model.penTool : this.currentPen()),
            ink: this.curColor(),
            inkAlpha: 1,
            dir: PenDir.Up
          })
            .translate({ y: 6 })
        }
        .width(54)
        .height(54)
        .borderRadius(27)
        .clip(true)
        .accessibilityText('展开笔栏')
        .onClick(() => {
          this.folded = false;
        })
      } else {
        this.barContent()
      }
    }
    .borderRadius(this.folded ? 27 : 24)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
    .clip(true)
    // 属性面板：气泡朝画布内弹出，点外面自动收起（07 打磨清单 2.3）
    .bindPopup(this.propsOpen && !this.folded, {
      builder: this.propsPanel,
      placement: this.propsPlacement(),
      enableArrow: false,
      autoCancel: true,
      radius: 20,
      popupColor: Colors.bgContent,
      backgroundBlurStyle: BlurStyle.NONE,
      shadow: ShadowStyle.OUTER_FLOATING_SM,
      targetSpace: 8,
      onStateChange: (e) => {
        if (!e.isVisible && this.propsOpen) {
          this.propsOpen = false;
          this.paletteOpen = false;
          this.propsClosedAt = Date.now();
        }
      }
    })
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
