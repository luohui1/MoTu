/*
 * 左右 / 上下分栏，分隔条可拖动，松手吸附 0 / 30 / 50 / 70 / 100%（设计规范 3.1）。
 * 分隔条外观对照 style-guide .divider：1px line.subtle + 中间 7×48 玻璃把手。
 * 拖动中显示百分比胶囊；松手按 Motion.base（spring(1,80,14)）动画吸附。
 *
 * 注意：两个 @BuilderParam 不能都用尾随闭包，调用方请写成
 *   SplitPane({ first: (): void => { this.docPane() }, second: (): void => { this.mapPane() } })
 * （用箭头函数包一层，保证 builder 里的 this 仍指向调用方）。
 * 依据：@BuilderParam https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-builderparam
 */
import { Colors, Motion } from '../design/Tokens';
import { SPLIT_SNAPS } from '../model/AppModel';

@Component
export struct SplitPane {
  @Prop ratio: number = 0.5;
  /** true = 上下分栏（竖屏） */
  @Prop vertical: boolean = false;
  @Prop touch: boolean = true;
  @State private dragRatio: number = -1;
  @State private total: number = 0;
  private startRatio: number = 0.5;
  @BuilderParam first: () => void = this.empty;
  @BuilderParam second: () => void = this.empty;
  onRatioChange: (ratio: number) => void = (ratio: number) => {
  };

  @Builder
  empty() {
  }

  private current(): number {
    return this.dragRatio >= 0 ? this.dragRatio : this.ratio;
  }

  private firstSize(): number {
    return Math.round(this.total * this.current());
  }

  private snap(r: number): number {
    let best: number = SPLIT_SNAPS[0];
    let dist: number = 2;
    for (const s of SPLIT_SNAPS) {
      const d: number = Math.abs(s - r);
      if (d < dist) {
        dist = d;
        best = s;
      }
    }
    return best;
  }

  /** 把手热区：触控 24vp，指针 12vp */
  private handleHit(): number {
    return this.touch ? 24 : 12;
  }

  private handlePos(): Position {
    const p: Position = this.vertical ? { x: 0, y: this.firstSize() - this.handleHit() / 2 } :
      { x: this.firstSize() - this.handleHit() / 2, y: 0 };
    return p;
  }

  private labelOffset(): Position {
    const p: Position = this.vertical ? { x: 44, y: 0 } : { x: 0, y: -40 };
    return p;
  }

  @Builder
  handle() {
    Stack() {
      // 分隔线
      Column()
        .width(this.vertical ? '100%' : 1)
        .height(this.vertical ? 1 : '100%')
        .backgroundColor(Colors.lineSubtle)
      // 玻璃把手
      Column()
        .width(this.vertical ? 48 : 7)
        .height(this.vertical ? 7 : 48)
        .borderRadius(4)
        .backgroundColor(Colors.glassFillStrong)
        .outline({ width: 0.5, color: Colors.glassStrokeOut, radius: 4 })
        .shadow({ radius: 4, color: Colors.shadowGlass, offsetX: 0, offsetY: 1 })
      if (this.dragRatio >= 0) {
        Text(`${Math.round(this.snap(this.dragRatio) * 100)}%`)
          .fontSize(11)
          .fontColor(Colors.textSecondary)
          .padding({ left: 8, right: 8, top: 2, bottom: 2 })
          .borderRadius(999)
          .backgroundColor(Colors.glassFillStrong)
          .offset(this.labelOffset())
      }
    }
    .width(this.vertical ? '100%' : this.handleHit())
    .height(this.vertical ? this.handleHit() : '100%')
    .position(this.handlePos())
    .hitTestBehavior(HitTestMode.Block)
    .gesture(
      PanGesture({ direction: this.vertical ? PanDirection.Vertical : PanDirection.Horizontal, distance: 2 })
        .onActionStart(() => {
          this.startRatio = this.ratio;
          this.dragRatio = this.ratio;
        })
        .onActionUpdate((event: GestureEvent) => {
          if (this.total <= 0) {
            return;
          }
          const delta: number = (this.vertical ? event.offsetY : event.offsetX) / this.total;
          this.dragRatio = Math.min(1, Math.max(0, this.startRatio + delta));
        })
        .onActionEnd(() => {
          const snapped: number = this.snap(this.dragRatio);
          this.getUIContext().animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
            this.onRatioChange(snapped);
            this.dragRatio = -1;
          });
        })
        .onActionCancel(() => {
          this.dragRatio = -1;
        })
    )
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      if (this.vertical) {
        Column() {
          Column() {
            this.first()
          }
          .width('100%')
          .height(this.firstSize())
          .clip(true)
          Column() {
            this.second()
          }
          .width('100%')
          .layoutWeight(1)
          .clip(true)
        }
        .width('100%')
        .height('100%')
      } else {
        Row() {
          Column() {
            this.first()
          }
          .width(this.firstSize())
          .height('100%')
          .clip(true)
          Column() {
            this.second()
          }
          .layoutWeight(1)
          .height('100%')
          .clip(true)
        }
        .width('100%')
        .height('100%')
      }
      this.handle()
    }
    .width('100%')
    .height('100%')
    .onAreaChange((oldArea: Area, newArea: Area) => {
      this.total = this.vertical ? Number(newArea.height) : Number(newArea.width);
    })
  }
}
