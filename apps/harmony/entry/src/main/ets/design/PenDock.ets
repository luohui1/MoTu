/*
 * 笔刷盘 PenDock（设计规范 4 组件表 PenDock 行，2026-11 修订）：
 *   横向胶囊；工具按钮一律线性图标（钢笔 / 圆珠笔 / 铅笔 / 荧光笔 / 橡皮 / 套索），不画拟物笔身；
 *   每个按钮 40×40，图标 22，图标下方 3px 色条表示当前墨色；选中态 accent.soft 圆角底 + accent 图标，
 *   选中底块用 springMotion 滑动；右侧 5 个颜色点 + 粗细入口；长按工具弹出 L3 配置面板（粗细、压感、颜色）。
 * 图标来自 素材/图标（pen-tool / pen / pencil / highlighter / eraser / lasso-dashed）。
 * 依据：curves.springMotion https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-curve
 *       Slider https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-slider
 */
import { curves } from '@kit.ArkUI';
import { GlassPanel } from './GlassPanel';
import { MotuIcon } from './MotuIcon';
import { Colors, GlassLevel, Motion, Radius } from './Tokens';

/** 笔刷种类（与命令协议 set_brush 的 brush 对应：fountain → pen） */
export enum BrushKind {
  Fountain = 'fountain',
  Ballpoint = 'ballpoint',
  Pencil = 'pencil',
  Highlighter = 'highlighter',
  /** 马克笔：等宽、半透明（Pen Kit PenType.MARKER）；引擎按 ballpoint + 颜色透明度画 */
  Marker = 'marker',
  Eraser = 'eraser',
  Lasso = 'lasso'
}

export class PenSlot {
  kind: BrushKind;
  /** 墨水色（#RRGGBB，直接下发引擎；不随深浅色变化） */
  color: string;
  /** 基础宽度（vp） */
  width: number;
  /** 压感（钢笔 / 铅笔） */
  pressure: boolean;
  /** 不透明度 0.1–1（华为笔记面板的“不透明度”） */
  opacity: number;
  /** 最近用过的 5 个颜色（面板颜色行“当前色 + 最近色”，不含当前色时由面板补齐），空数组 = 用默认预设 */
  recent: string[];

  constructor(kind: BrushKind, color: string, width: number, pressure: boolean = true, opacity: number = 1,
    recent: string[] = []) {
    this.kind = kind;
    this.color = color;
    this.width = width;
    this.pressure = pressure;
    this.opacity = opacity;
    this.recent = recent;
  }
}

/** 复制一个笔刷槽（改字段后整体替换数组元素，才会触发界面刷新；不用类方法：@Prop 深拷贝后方法不一定还在） */
export function cloneSlot(old: PenSlot): PenSlot {
  return new PenSlot(old.kind, old.color, old.width, old.pressure, old.opacity, old.recent.slice());
}

/**
 * 默认 4 个笔刷：钢笔黑、圆珠笔蓝、铅笔灰、荧光笔黄。
 * 钢笔 / 圆珠笔宽度 = Pen Kit 默认笔宽 4 档按 PenCatalog 校准后的引擎宽度（钢笔 4 × 2.0 vp、圆珠笔 4 × 1.15 vp），
 * 与手写页同档位画出来一样粗；铅笔、荧光笔待真机校准后再改（这里不 import PenCatalog，避免循环引用）。
 */
export function defaultPenSlots(): PenSlot[] {
  return [
    new PenSlot(BrushKind.Fountain, '#2C2F36', 8.0),
    new PenSlot(BrushKind.Ballpoint, '#3B82F6', 4.6, false),
    new PenSlot(BrushKind.Pencil, '#5B6474', 1.8),
    new PenSlot(BrushKind.Highlighter, '#EAC54F', 14, false)
  ];
}

/** 颜色点：墨黑 + 设计规范语义色里的 4 个常用墨水色 */
export const INK_COLORS: string[] = ['#2C2F36', '#3B82F6', '#F0586A', '#2DB47C', '#EAC54F'];
/** 配置面板里的完整色板（语义色 8 个 + 墨黑） */
export const INK_PALETTE: string[] = ['#2C2F36', '#F0586A', '#F59E0B', '#EAC54F', '#2DB47C', '#14B8A6', '#3B82F6',
  '#8B5CF6', '#EC4899'];

/** 工具索引：0–3 笔刷，4 橡皮，5 套索 */
export const TOOL_ERASER: number = 4;
export const TOOL_LASSO: number = 5;
/** 浏览：笔 / 鼠标点选、拖动节点，不写字（导图默认） */
export const TOOL_HAND: number = 6;
/** 导图"选择"：笔 / 鼠标点选、拖卡片、空白处框选，不写字 */
export const TOOL_SELECT: number = 7;
const TOOL_COUNT: number = 6;
const BTN: number = 40;
const GAP: number = 6;

export function toolIcon(kind: BrushKind): string {
  switch (kind) {
    case BrushKind.Fountain:
      return 'pen-tool';
    case BrushKind.Ballpoint:
      return 'pen';
    case BrushKind.Pencil:
      return 'pencil';
    case BrushKind.Highlighter:
    case BrushKind.Marker:
      return 'highlighter';
    case BrushKind.Eraser:
      return 'eraser';
    default:
      return 'lasso-dashed';
  }
}

export function toolLabel(kind: BrushKind): string {
  switch (kind) {
    case BrushKind.Fountain:
      return '钢笔';
    case BrushKind.Ballpoint:
      return '圆珠笔';
    case BrushKind.Pencil:
      return '铅笔';
    case BrushKind.Highlighter:
      return '荧光笔';
    case BrushKind.Marker:
      return '马克笔';
    case BrushKind.Eraser:
      return '橡皮';
    default:
      return '套索';
  }
}

/** 选中底块的弹簧（response 0.32s，阻尼比 0.72：快速到位、轻微回弹） */
function slideCurve(): ICurve {
  return curves.springMotion(0.32, 0.72);
}

@Component
export struct PenDock {
  @Prop slots: PenSlot[] = defaultPenSlots();
  @Prop selectedTool: number = 0;
  @Prop selectedColor: string = '#2C2F36';
  @Prop isPc: boolean = false;
  @State private configOpen: boolean = false;
  @State private configSlot: number = 0;
  onSelectTool: (tool: number) => void = (tool: number) => {
  };
  onSelectColor: (color: string) => void = (color: string) => {
  };
  onWidthChange: (slot: number, width: number) => void = (slot: number, width: number) => {
  };
  onPressureChange: (slot: number, on: boolean) => void = (slot: number, on: boolean) => {
  };

  private kindAt(i: number): BrushKind {
    if (i === TOOL_ERASER) {
      return BrushKind.Eraser;
    }
    if (i === TOOL_LASSO) {
      return BrushKind.Lasso;
    }
    const s: PenSlot | undefined = this.slots[i];
    return s === undefined ? BrushKind.Fountain : s.kind;
  }

  private inkAt(i: number): string {
    if (i >= this.slots.length) {
      return '';
    }
    return this.slots[i].color;
  }

  private widthAt(i: number): number {
    const idx: number = Math.max(0, Math.min(i, this.slots.length - 1));
    return this.slots.length === 0 ? 2 : this.slots[idx].width;
  }

  private pressureAt(i: number): boolean {
    return i < this.slots.length ? this.slots[i].pressure : true;
  }

  private toolIndices(): number[] {
    const out: number[] = [];
    for (let i = 0; i < TOOL_COUNT; i++) {
      out.push(i);
    }
    return out;
  }

  private openConfig(i: number): void {
    if (i >= this.slots.length) {
      return;
    }
    this.configSlot = i;
    this.getUIContext().animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.configOpen = true;
    });
  }

  private closeConfig(): void {
    this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.configOpen = false;
    });
  }

  private dotSize(): number {
    return Math.min(16, 4 + this.widthAt(this.selectedTool) * 1.6);
  }

  @Builder
  toolButton(i: number) {
    Column({ space: 3 }) {
      MotuIcon({
        name: toolIcon(this.kindAt(i)),
        iconSize: 22,
        color: this.selectedTool === i ? Colors.accent : Colors.textSecondary
      })
      // 3px 色条：当前墨色（橡皮 / 套索没有）
      Column()
        .width(16)
        .height(3)
        .borderRadius(1.5)
        .backgroundColor(this.inkAt(i).length > 0 ? this.inkAt(i) : Color.Transparent)
    }
    .width(BTN)
    .height(BTN)
    .justifyContent(FlexAlign.Center)
    .onClick(() => {
      if (this.selectedTool === i && i < this.slots.length) {
        this.openConfig(i);  // 再点一次已选中的笔刷 = 打开配置
      } else {
        this.onSelectTool(i);
      }
    })
    .gesture(LongPressGesture({ duration: 450 }).onAction(() => this.openConfig(i)))
  }

  @Builder
  configPanel() {
    GlassPanel({ level: GlassLevel.L3, radius: Radius.lg, contentAlign: Alignment.TopStart }) {
      Column({ space: 12 }) {
        Row() {
          MotuIcon({ name: toolIcon(this.kindAt(this.configSlot)), iconSize: 20, color: Colors.accent })
          Text(`${toolLabel(this.kindAt(this.configSlot))} · 设置`)
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.textPrimary)
            .margin({ left: 8 })
          Blank()
          Text('完成')
            .fontSize(14)
            .fontColor(Colors.accent)
            .onClick(() => this.closeConfig())
        }
        .width('100%')
        Row({ space: 10 }) {
          Text('粗细').fontSize(13).fontColor(Colors.textSecondary).width(40)
          Slider({
            value: this.widthAt(this.configSlot),
            min: this.kindAt(this.configSlot) === BrushKind.Highlighter ? 6 : 0.6,
            max: this.kindAt(this.configSlot) === BrushKind.Highlighter ? 28 : 8,
            step: 0.2
          })
            .layoutWeight(1)
            .selectedColor(Colors.accent)
            .onChange((v: number) => this.onWidthChange(this.configSlot, v))
          Text(this.widthAt(this.configSlot).toFixed(1))
            .fontSize(12)
            .fontColor(Colors.textTertiary)
            .width(32)
        }
        .width('100%')
        if (this.kindAt(this.configSlot) === BrushKind.Fountain || this.kindAt(this.configSlot) === BrushKind.Pencil) {
          Row() {
            Text('压感').fontSize(13).fontColor(Colors.textSecondary)
            Blank()
            Toggle({ type: ToggleType.Switch, isOn: this.pressureAt(this.configSlot) })
              .selectedColor(Colors.accent)
              .onChange((on: boolean) => this.onPressureChange(this.configSlot, on))
          }
          .width('100%')
        }
        Row({ space: 8 }) {
          ForEach(INK_PALETTE, (c: string) => {
            Stack() {
              Circle().width(18).height(18).fill(c)
            }
            .width(26)
            .height(26)
            .borderRadius(13)
            .border({ width: 2, color: c === this.inkAt(this.configSlot) ? Colors.accent : Color.Transparent, radius: 13 })
            .onClick(() => this.onSelectColor(c))
          }, (c: string) => c)
        }
      }
      .padding(16)
      .width(300)
      .alignItems(HorizontalAlign.Start)
    }
  }

  build() {
    Column({ space: 10 }) {
      if (this.configOpen) {
        Column() {
          this.configPanel()
        }
        .transition(TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
          .combine(TransitionEffect.translate({ y: 8 })))
      }
      GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, isPc: this.isPc }) {
        Row({ space: 10 }) {
          Stack({ alignContent: Alignment.TopStart }) {
            // 选中底块：springMotion 滑到选中的按钮下面
            Column()
              .width(BTN)
              .height(BTN)
              .borderRadius(12)
              .backgroundColor(Colors.accentSoft)
              .translate({ x: this.selectedTool * (BTN + GAP) })
              .animation({ curve: slideCurve() })
            Row({ space: GAP }) {
              ForEach(this.toolIndices(), (i: number) => {
                this.toolButton(i)
              }, (i: number) => `${i}-${this.kindAt(i)}-${this.inkAt(i)}-${this.selectedTool === i}`)
            }
          }
          Column()
            .width(1)
            .height(24)
            .backgroundColor(Colors.lineSubtle)
          Row({ space: 6 }) {
            ForEach(INK_COLORS, (c: string) => {
              Stack() {
                Circle().width(16).height(16).fill(c)
              }
              .width(24)
              .height(24)
              .borderRadius(12)
              .border({ width: 2, color: c === this.selectedColor ? Colors.accent : Color.Transparent, radius: 12 })
              .onClick(() => this.onSelectColor(c))
            }, (c: string) => c)
          }
          // 粗细入口：圆点大小示意当前笔宽
          Stack() {
            Circle()
              .width(this.dotSize())
              .height(this.dotSize())
              .fill(Colors.textSecondary)
          }
          .width(32)
          .height(32)
          .borderRadius(10)
          .border({ width: 1, color: Colors.lineSubtle, radius: 10 })
          .onClick(() => this.openConfig(Math.min(this.selectedTool, this.slots.length - 1)))
        }
        .height(56)
        .padding({ left: 8, right: 12 })
        .alignItems(VerticalAlign.Center)
      }
    }
    .alignItems(HorizontalAlign.Center)
  }
}
