/*
 * 分段控件 Segmented（组件规范 4：玻璃槽 + 白色滑块（投影 0 1px 3px），滑块弹簧移动）。
 * 对照 style-guide .seg：槽内边距 3、槽圆角 12、项内边距 6×14、滑块圆角 9、字号 13。
 * 滑块位置靠 onAreaChange 记录每项的 x / 宽度，translate + curves.springMotion(0.35, 0.8) 移动。
 * 依据：
 *   onAreaChange：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-component-area-change-event
 *   属性动画 animation：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-animatorproperty
 */
import { curves } from '@kit.ArkUI';
import { Colors } from './Tokens';

@Component
export struct SegmentedControl {
  @Prop items: string[] = [];
  @Prop selected: number = 0;
  /** 紧凑（PC 顶部条） */
  @Prop compact: boolean = false;
  @State private itemX: number[] = [];
  @State private itemW: number[] = [];
  onChange: (index: number) => void = (index: number) => {
  };

  private sliderX(): number {
    const x: number | undefined = this.itemX[this.selected];
    return x === undefined ? 0 : x;
  }

  private sliderW(): number {
    const w: number | undefined = this.itemW[this.selected];
    return w === undefined ? 0 : w;
  }

  private itemHeight(): number {
    return this.compact ? 26 : 30;
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // 白色滑块
      Column()
        .width(this.sliderW())
        .height(this.itemHeight())
        .borderRadius(9)
        .backgroundColor(Colors.bgContent)
        .shadow({ radius: 3, color: Colors.shadowSlider, offsetX: 0, offsetY: 1 })
        .translate({ x: this.sliderX() })
        .animation({ curve: curves.springMotion(0.35, 0.8) })
      Row() {
        ForEach(this.items, (label: string, index: number) => {
          Text(label)
            .fontSize(this.compact ? 12 : 13)
            .fontWeight(index === this.selected ? FontWeight.Medium : FontWeight.Normal)
            .fontColor(index === this.selected ? Colors.textPrimary : Colors.textSecondary)
            .height(this.itemHeight())
            .padding({ left: this.compact ? 12 : 14, right: this.compact ? 12 : 14 })
            .maxLines(1)
            .onAreaChange((oldArea: Area, newArea: Area) => {
              this.itemX[index] = Number(newArea.position.x);
              this.itemW[index] = Number(newArea.width);
            })
            .onClick(() => {
              if (index !== this.selected) {
                this.onChange(index);
              }
            })
        }, (label: string, index: number) => index.toString() + label)
      }
    }
    .padding(3)
    .borderRadius(12)
    .backgroundColor(Colors.glassFill)
    .backgroundEffect({ radius: 12, saturation: 1.4 })
    .border({ width: 1, color: Colors.glassStrokeIn, radius: 12 })
    .outline({ width: 0.5, color: Colors.glassStrokeOut, radius: 12 })
  }
}
