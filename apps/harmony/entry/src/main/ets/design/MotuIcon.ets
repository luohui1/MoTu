/*
 * MotuIcon：界面图标。优先系统 SymbolGlyph（见 symbolOf 映射）；Symbol 库没有的才用仓库 素材/图标/（Lucide 精选 + 自绘工具图标），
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

/**
 * Lucide 图标名 → 系统 Symbol 图标（HarmonyOS Symbol，名称取自 SDK ets-loader/sysResource.js；$r 只接受字面量，逐个写）。
 * 有对应的一律用 SymbolGlyph（系统字形，随系统字重 / 深浅色，真机清晰）；没有的才回退到 素材/图标 的 Lucide 路径。
 * 导图（network）用“两点曲线相连”的 point_bottomleft_forward_to_point_topright_scurvepath：原来的 rectangle_3_group
 * 在卡片上看着像数字“80”（字形对照用 SDK previewer/fonts/HMSymbolVF.ttf 渲染比较过）。
 */
function symbolOf(name: string): Resource | undefined {
  switch (name) {
    case 'plus':
      return $r('sys.symbol.plus');
    case 'minus':
      return $r('sys.symbol.minus');
    case 'search':
      return $r('sys.symbol.magnifyingglass');
    case 'ellipsis':
      return $r('sys.symbol.more');
    case 'undo-2':
      return $r('sys.symbol.undo');
    case 'redo-2':
      return $r('sys.symbol.redo');
    case 'rotate-ccw':
      return $r('sys.symbol.arrow_counterclockwise');
    case 'chevron-left':
      return $r('sys.symbol.chevron_left');
    case 'chevron-right':
      return $r('sys.symbol.chevron_right');
    case 'chevron-up':
      return $r('sys.symbol.chevron_up');
    case 'chevron-down':
      return $r('sys.symbol.chevron_down');
    case 'check':
      return $r('sys.symbol.checkmark');
    case 'x':
      return $r('sys.symbol.xmark');
    case 'trash':
      return $r('sys.symbol.trash');
    case 'settings':
      return $r('sys.symbol.gearshape');
    case 'menu':
      return $r('sys.symbol.list_bullet');
    case 'list':
      return $r('sys.symbol.list_bullet');
    case 'book-open':
      return $r('sys.symbol.book_pages');
    case 'library':
      return $r('sys.symbol.book_pages');
    case 'calendar':
      return $r('sys.symbol.calendar');
    case 'calendar-days':
      return $r('sys.symbol.calendar');
    case 'network':
      return $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath');
    case 'notebook-pen':
      return $r('sys.symbol.square_and_pencil');
    case 'file-text':
      return $r('sys.symbol.doc_text');
    case 'file':
      return $r('sys.symbol.doc_plaintext');
    case 'folder':
      return $r('sys.symbol.folder');
    case 'folder-plus':
      return $r('sys.symbol.folder_badge_plus');
    case 'shapes':
      return $r('sys.symbol.paintbrush');
    case 'brush':
      return $r('sys.symbol.paintbrush');
    case 'pen-tool':
      return $r('sys.symbol.pen_tip');
    case 'pen':
      return $r('sys.symbol.ballpointpen_tip');
    case 'pencil':
      return $r('sys.symbol.pencil_tip');
    case 'highlighter':
      return $r('sys.symbol.highlighter_tip');
    case 'eraser':
      return $r('sys.symbol.eraser_line');
    case 'lasso':
      return $r('sys.symbol.circle_dashed');
    case 'lasso-dashed':
      return $r('sys.symbol.circle_dashed');
    case 'lasso-select':
      return $r('sys.symbol.circle_dashed');
    case 'hand':
      return $r('sys.symbol.hand');
    case 'type':
      return $r('sys.symbol.text_and_t');
    case 'image':
      return $r('sys.symbol.picture');
    case 'camera':
      return $r('sys.symbol.camera');
    case 'mic':
      return $r('sys.symbol.mic');
    case 'link':
      return $r('sys.symbol.link');
    case 'share':
      return $r('sys.symbol.share');
    case 'star':
      return $r('sys.symbol.star');
    case 'eye':
      return $r('sys.symbol.eye');
    case 'lock':
      return $r('sys.symbol.lock');
    case 'clock':
      return $r('sys.symbol.clock');
    case 'sparkles':
      return $r('sys.symbol.wand_and_stars');
    case 'wand-sparkles':
      return $r('sys.symbol.wand_and_stars');
    case 'target':
      return $r('sys.symbol.scope');
    case 'focus':
      return $r('sys.symbol.circle_viewfinder');
    case 'maximize':
      return $r('sys.symbol.fullscreen');
    case 'layers':
      return $r('sys.symbol.square_grid_2x2');
    case 'layout-grid':
      return $r('sys.symbol.square_grid_2x2');
    case 'fold-vertical':
      return $r('sys.symbol.chevron_up_circle');
    case 'copy':
      return $r('sys.symbol.rectangle_on_rectangle');
    default:
      return undefined;
  }
}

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

  private symbol(): Resource | undefined {
    return symbolOf(this.name);
  }

  build() {
    if (this.symbol() !== undefined) {
      SymbolGlyph(this.symbol())
        .fontSize(this.iconSize)
        .fontColor([this.color])
        .hitTestBehavior(HitTestMode.Transparent)
    } else if (ICON_RENDERER === 'image') {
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
