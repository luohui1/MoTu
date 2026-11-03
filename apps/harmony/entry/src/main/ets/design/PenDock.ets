/*
 * 笔刷盘 PenDock（组件规范 4：横向胶囊：5 个笔刷槽（可长按配置）+ 橡皮 + 套索 + 颜色点；
 * 当前笔刷"抬起"8px 并放大）。
 * 对照 style-guide .pen：胶囊高 60、内边距 10/18/8、槽间距 14；笔身 14×40、圆角 7/7/4/4、底部 6px 色头；
 * 选中 translateY(-8) scale(1.08)；荧光笔笔身宽 18；颜色点 14px，选中外圈 accent。
 * 抬起动画用 curves.springMotion（Motion.lift）。
 * 依据：
 *   curves.springMotion：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-curve
 *   LongPressGesture：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-longpressgesture
 */
import { GlassPanel } from './GlassPanel';
import { MotuIcon } from './MotuIcon';
import { Colors, GlassLevel, Motion, Radius } from './Tokens';

/** 笔刷种类（与命令协议 tool.set 的 brush 字段一致） */
export enum BrushKind {
  Fountain = 'fountain',
  Ballpoint = 'ballpoint',
  Pencil = 'pencil',
  Highlighter = 'highlighter',
  Eraser = 'eraser',
  Lasso = 'lasso'
}

export class PenSlot {
  kind: BrushKind;
  /** 墨水色（#RRGGBB，直接下发引擎；不随深浅色变化） */
  color: string;
  /** 基础宽度（vp） */
  width: number;

  constructor(kind: BrushKind, color: string, width: number) {
    this.kind = kind;
    this.color = color;
    this.width = width;
  }
}

/** 默认 5 个笔刷槽：钢笔黑、圆珠笔蓝、铅笔、荧光笔黄、钢笔红 */
export function defaultPenSlots(): PenSlot[] {
  return [
    new PenSlot(BrushKind.Fountain, '#2C2F36', 2.2),
    new PenSlot(BrushKind.Ballpoint, '#3B82F6', 1.6),
    new PenSlot(BrushKind.Pencil, '#B07C3A', 1.8),
    new PenSlot(BrushKind.Highlighter, '#EAC54F', 14),
    new PenSlot(BrushKind.Fountain, '#F0586A', 2.2)
  ];
}

/** 颜色点（设计规范语义色里挑 5 个常用墨水色） */
export const INK_COLORS: string[] = ['#2C2F36', '#3B82F6', '#F0586A', '#2DB47C', '#EAC54F'];

/** 工具索引：0–4 笔刷槽，5 橡皮，6 套索 */
export const TOOL_ERASER: number = 5;
export const TOOL_LASSO: number = 6;

@Component
export struct PenDock {
  @Prop slots: PenSlot[] = defaultPenSlots();
  @Prop selectedTool: number = 0;
  @Prop selectedColor: string = '#2C2F36';
  /** 书写中自动淡出（设计原则 4：笔尖落下时工具栏可自动淡出） */
  @Prop writing: boolean = false;
  @Prop isPc: boolean = false;
  onSelectTool: (tool: number) => void = (tool: number) => {
  };
  onSelectColor: (color: string) => void = (color: string) => {
  };
  /** 长按笔刷槽：打开笔刷配置（粗细、种类、颜色） */
  onConfigureSlot: (slot: number) => void = (slot: number) => {
  };

  build() {
    Stack() {
      GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, isPc: this.isPc }) {
        Row({ space: 14 }) {
          // 5 个笔刷槽
          ForEach(this.slots, (slot: PenSlot, index: number) => {
            Stack() {
              PenBody({ kind: slot.kind, tip: slot.color, selected: this.selectedTool === index })
            }
            .height(44)
            .align(Alignment.Bottom)
            .responseRegion({ x: -6, y: -4, width: '140%', height: '110%' })
            .onClick(() => this.onSelectTool(index))
            .gesture(LongPressGesture({ duration: 500 }).onAction(() => this.onConfigureSlot(index)))
          }, (slot: PenSlot, index: number) => index.toString() + slot.kind + slot.color)

          // 橡皮（笔身浅色，色头 Rose）
          Stack() {
            PenBody({ kind: BrushKind.Eraser, tip: $r('app.color.rose'), selected: this.selectedTool === TOOL_ERASER })
          }
          .height(44)
          .align(Alignment.Bottom)
          .onClick(() => this.onSelectTool(TOOL_ERASER))

          // 套索
          Stack() {
            MotuIcon({
              name: 'lasso-dashed',
              iconSize: 22,
              color: this.selectedTool === TOOL_LASSO ? Colors.accent : Colors.textSecondary
            })
          }
          .width(36)
          .height(36)
          .borderRadius(10)
          .backgroundColor(this.selectedTool === TOOL_LASSO ? Colors.accentSoft : Color.Transparent)
          .onClick(() => this.onSelectTool(TOOL_LASSO))

          // 颜色点
          Row({ space: 6 }) {
            ForEach(INK_COLORS, (c: string) => {
              Stack() {
                Circle()
                  .width(14)
                  .height(14)
                  .fill(c)
                  .stroke('#14000000')
                  .strokeWidth(1)
              }
              .width(22)
              .height(22)
              .borderRadius(11)
              .border({ width: 2, color: c === this.selectedColor ? Colors.accent : Color.Transparent, radius: 11 })
              .onClick(() => this.onSelectColor(c))
            }, (c: string) => c)
          }
          .margin({ left: 6 })
          .alignSelf(ItemAlign.Center)
        }
        .height(60)
        .padding({ top: 10, bottom: 8, left: 18, right: 18 })
        .alignItems(VerticalAlign.Bottom)
      }
    }
    .opacity(this.writing ? 0.35 : 1)
    .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
  }
}

/**
 * 一支"笔"：笔身渐变 + 底部色头；选中抬起 8vp 并放大 1.08。
 * 用 @Component + @Prop 而不是 @Builder：@Builder 按值传参时状态变化不会刷新（官方 @Builder 文档"按值传递"一节）。
 */
@Component
struct PenBody {
  @Prop kind: BrushKind = BrushKind.Fountain;
  @Prop tip: ResourceColor = '#2C2F36';
  @Prop selected: boolean = false;

  private bodyTop(): ResourceColor {
    switch (this.kind) {
      case BrushKind.Ballpoint:
        return $r('app.color.pen_ball_top');
      case BrushKind.Pencil:
        return $r('app.color.pen_pencil_top');
      case BrushKind.Highlighter:
        return $r('app.color.lemon');
      case BrushKind.Eraser:
        return $r('app.color.pen_eraser_top');
      default:
        return $r('app.color.pen_ink_top');
    }
  }

  private bodyBottom(): ResourceColor {
    switch (this.kind) {
      case BrushKind.Ballpoint:
        return $r('app.color.pen_ball_bottom');
      case BrushKind.Pencil:
        return $r('app.color.pen_pencil_bottom');
      case BrushKind.Highlighter:
        return $r('app.color.pen_hl_bottom');
      case BrushKind.Eraser:
        return $r('app.color.pen_eraser_bottom');
      default:
        return $r('app.color.pen_ink_bottom');
    }
  }

  private bodyWidth(): number {
    return this.kind === BrushKind.Highlighter ? 18 : 14;
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width(this.bodyWidth())
        .height(40)
        .borderRadius({ topLeft: 7, topRight: 7, bottomLeft: 4, bottomRight: 4 })
        .linearGradient({ angle: 180, colors: [[this.bodyTop(), 0], [this.bodyBottom(), 1]] })
      Column()
        .width(this.bodyWidth() - 6)
        .height(6)
        .borderRadius(3)
        .backgroundColor(this.tip)
        .offset({ y: 4 })
    }
    .width(this.bodyWidth())
    .height(40)
    .translate({ y: this.selected ? -8 : 0 })
    .scale({ x: this.selected ? 1.08 : 1, y: this.selected ? 1.08 : 1, centerY: '100%' })
    .animation({ curve: Motion.lift() })
  }
}
