/*
 * LucideIcon：线性图标（设计规范 2.5：1.5px 描边、24 网格；原型阶段用 Lucide，ISC）。
 *
 * 主路径：Shape + Path 按路径表绘制，可任意着色（选中态 accent、深浅色自动切换）。
 *   - Path.commands 的单位是 px，所以 viewPort 也用 px（'24px'），两者同一坐标系，再由 Shape 缩放到 size（vp）。
 * 回退路径：ICON_USE_IMAGE = true 时用 Image($r('app.media.ic_*'))，颜色固定为 text.secondary。
 *   （不用 Image.fillColor：官方说明它会替换 SVG 所有元素的 fill，描边图标会被填实）
 *
 * 依据：
 *   Shape.viewPort：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-drawing-components-shape
 *   Path.commands（单位 px）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-drawing-components-path
 *   Image.fillColor：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-image
 * 未核实：viewPort 以 px 字符串传入时的缩放是否与预期一致（真机看图标是否居中、粗细是否 1.5/24）。
 */
import { Colors } from './Tokens';
import { LUCIDE_PATHS, lucideMedia } from './LucideData';

/** 图标出问题时改成 true 走 Image 回退 */
export const ICON_USE_IMAGE: boolean = false;

@Component
export struct LucideIcon {
  @Prop name: string = 'ellipsis';
  @Prop size: number = 20;
  @Prop color: ResourceColor = Colors.textSecondary;
  /** 24 网格下的描边宽度 */
  @Prop strokeWidth: number = 1.5;

  private paths(): string[] {
    const p: string[] | undefined = LUCIDE_PATHS[this.name];
    return p === undefined ? [] : p;
  }

  build() {
    if (ICON_USE_IMAGE) {
      Image(lucideMedia(this.name))
        .width(this.size)
        .height(this.size)
        .objectFit(ImageFit.Contain)
        .draggable(false)
    } else {
      Shape() {
        ForEach(this.paths(), (d: string) => {
          Path()
            .width('24px')
            .height('24px')
            .commands(d)
        }, (d: string, index: number) => index.toString() + ':' + d)
      }
      .viewPort({ x: 0, y: 0, width: '24px', height: '24px' })
      .width(this.size)
      .height(this.size)
      .fill(Color.Transparent)
      .fillOpacity(0)
      .stroke(this.color)
      .strokeWidth(`${this.strokeWidth}px`)
      .strokeLineCap(LineCapStyle.Round)
      .strokeLineJoin(LineJoinStyle.Round)
      .antiAlias(true)
      .hitTestBehavior(HitTestMode.Transparent)
    }
  }
}
