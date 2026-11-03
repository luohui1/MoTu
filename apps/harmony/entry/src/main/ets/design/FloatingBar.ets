/*
 * 浮动工具栏 FloatingBar（组件规范 4：pill 形，图标 24，间距 8；可拖动吸附四边；书写时自动 0.35 透明）。
 * 对照 style-guide .fbar：高 48（平板）/ 40（PC），左右内边距 10，L2 玻璃。
 *
 * 拖动吸附：PanGesture 跟手平移；松手后按"离哪条边最近"吸附（需要父容器尺寸 boundsWidth / boundsHeight）；
 * 吸附到左右边时改为竖排。
 * 依据：
 *   PanGesture：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pangesture
 *   animateTo：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-explicit-animation
 */
import { GlassPanel } from './GlassPanel';
import { Dims, GlassLevel, Motion, Radius } from './Tokens';

export enum BarEdge {
  Top = 0,
  Bottom = 1,
  Left = 2,
  Right = 3
}

@Component
export struct FloatingBar {
  @Prop isPc: boolean = false;
  /** 书写中：整体 0.35 透明（设计规范 4） */
  @Prop writing: boolean = false;
  @Prop draggableBar: boolean = false;
  /** 父容器尺寸（vp），用于吸附计算；为 0 时只能平移不吸附 */
  @Prop boundsWidth: number = 0;
  @Prop boundsHeight: number = 0;
  @State private edge: BarEdge = BarEdge.Top;
  @State private dragX: number = 0;
  @State private dragY: number = 0;
  private startX: number = 0;
  private startY: number = 0;
  private selfX: number = 0;
  private selfY: number = 0;
  private selfW: number = 0;
  private selfH: number = 0;
  @BuilderParam content: () => void = this.emptyContent;
  onEdgeChange: (edge: BarEdge) => void = (edge: BarEdge) => {
  };

  @Builder
  emptyContent() {
  }

  private vertical(): boolean {
    return this.edge === BarEdge.Left || this.edge === BarEdge.Right;
  }

  private barThickness(): number {
    return this.isPc ? Dims.floatingBarPc : Dims.floatingBarTablet;
  }

  private snap(): void {
    if (this.boundsWidth <= 0 || this.boundsHeight <= 0) {
      return;
    }
    const cx: number = this.selfX + this.dragX + this.selfW / 2;
    const cy: number = this.selfY + this.dragY + this.selfH / 2;
    const dTop: number = cy;
    const dBottom: number = this.boundsHeight - cy;
    const dLeft: number = cx;
    const dRight: number = this.boundsWidth - cx;
    let best: BarEdge = BarEdge.Top;
    let min: number = dTop;
    if (dBottom < min) {
      min = dBottom;
      best = BarEdge.Bottom;
    }
    if (dLeft < min) {
      min = dLeft;
      best = BarEdge.Left;
    }
    if (dRight < min) {
      best = BarEdge.Right;
    }
    this.getUIContext().animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.edge = best;
      this.dragX = 0;
      this.dragY = 0;
    });
    this.onEdgeChange(best);
  }

  @Builder
  bar() {
    GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, isPc: this.isPc }) {
      if (this.vertical()) {
        Column({ space: 8 }) {
          this.content()
        }
        .width(this.barThickness())
        .padding({ top: 10, bottom: 10 })
        .alignItems(HorizontalAlign.Center)
      } else {
        Row({ space: 8 }) {
          this.content()
        }
        .height(this.barThickness())
        .padding({ left: 10, right: 10 })
        .alignItems(VerticalAlign.Center)
      }
    }
  }

  build() {
    // 外包一层 Stack 承载透明度 / 平移 / 手势（不直接加在自定义组件上）
    Stack() {
      this.bar()
    }
    .opacity(this.writing ? 0.35 : 1)
    .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
    .translate({ x: this.dragX, y: this.dragY })
    .onAreaChange((oldArea: Area, newArea: Area) => {
      this.selfX = Number(newArea.position.x) - this.dragX;
      this.selfY = Number(newArea.position.y) - this.dragY;
      this.selfW = Number(newArea.width);
      this.selfH = Number(newArea.height);
    })
    .gesture(
      PanGesture({ distance: 6 })
        .onActionStart(() => {
          this.startX = this.dragX;
          this.startY = this.dragY;
        })
        .onActionUpdate((event: GestureEvent) => {
          if (!this.draggableBar) {
            return;
          }
          this.dragX = this.startX + event.offsetX;
          this.dragY = this.startY + event.offsetY;
        })
        .onActionEnd(() => {
          if (this.draggableBar) {
            this.snap();
          }
        })
    )
  }
}
