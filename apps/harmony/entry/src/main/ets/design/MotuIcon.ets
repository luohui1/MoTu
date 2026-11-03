/*
 * MotuIcon：界面图标。唯一来源是仓库 素材/图标/（Lucide 精选 + 自绘工具图标），
 * 由 tools/sync-assets.cjs 复制成 resources/base/media/ic_<id>.svg 并生成 IconData.ets。
 *
 * 默认渲染：Image(SVG) + fillColor 着色（素材约定"鸿蒙直接作为 media 使用"）。
 * 回退渲染：ICON_RENDERER = 'path' 时用 Shape + Path 按 IconData.ICON_PATHS 描边绘制。
 *   原因：官方文档说明 fillColor"替换 SVG 中所有可绘制元素的填充颜色"（API 21 起 supportSvg2=true 时则对 fill="none" 不生效），
 *   Lucide 是描边图标（fill="none" + stroke），真机上若出现"图标被填实"或"颜色不变"，切到 'path' 即可。（未核实，需真机确认）
 *   Path.commands 的单位是 px，而 viewPort 的数值按 vp 解释（真机实测：写 '24px' 也按 24vp 处理，图标只有一半大），
 *   所以 viewPort 设为 px2vp(24)，让"24 个物理像素的路径"正好铺满 iconSize。
 *
 * 依据：
 *   Image.fillColor：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-image
 *   Shape.viewPort：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-drawing-components-shape
 *   Path.commands：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-drawing-components-path
 * 注意：自定义组件成员不能与通用属性同名（size / width / enabled …），所以尺寸叫 iconSize。
 */
import { Colors } from './Tokens';
import { ICON_PATHS, iconMedia } from './IconData';

export type IconRenderer = 'image' | 'path';

/**
 * 图标渲染方式（见文件头说明）。真机（MatePad，API 26 系统）实测 Image + fillColor 会把 Lucide 描边图标填实成黑块，
 * 所以默认用 Path 描边渲染。
 */
export const ICON_RENDERER: IconRenderer = 'path';

@Component
export struct MotuIcon {
  @Prop name: string = 'ellipsis';
  @Prop iconSize: number = 20;
  @Prop color: ResourceColor = Colors.textSecondary;
  /** 仅 Path 回退时使用：24 网格下的描边宽度 */
  @Prop strokeWidth: number = 1.5;

  /** 24px 网格换算成 vp（viewPort 按 vp 解释） */
  private gridVp(): number {
    return this.getUIContext().px2vp(24);
  }

  private paths(): string[] {
    const p: string[] | undefined = ICON_PATHS[this.name];
    return p === undefined ? [] : p;
  }

  build() {
    if (ICON_RENDERER === 'image') {
      Image(iconMedia(this.name))
        .width(this.iconSize)
        .height(this.iconSize)
        .objectFit(ImageFit.Contain)
        .fillColor(this.color)
        .draggable(false)
        .hitTestBehavior(HitTestMode.Transparent)
    } else {
      Shape() {
        ForEach(this.paths(), (d: string) => {
          Path()
            .width('24px')
            .height('24px')
            .commands(d)
        }, (d: string, index: number) => index.toString() + ':' + d)
      }
      .viewPort({ x: 0, y: 0, width: this.gridVp(), height: this.gridVp() })
      .width(this.iconSize)
      .height(this.iconSize)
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
