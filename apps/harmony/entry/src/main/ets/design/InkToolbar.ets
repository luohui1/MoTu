/*
 * 手写工具栏（导图 / 画布页）：形式对齐 Pen Kit 手写套件自带的工具栏——底部居中白色圆角浮层，
 * 上一行撤销 / 重做 · 颜色 · 适应全图，下一行几支笔 + 套索 + 橡皮，选中的笔抬高，长按笔调粗细。
 * 为什么不直接用 Pen Kit 的：它的工具栏长在 HandwriteComponent 里面，不能单独拿出来驱动我们的画布
 * （导图和笔迹要在同一张画布上当元素），所以用系统 Button + SymbolGlyph + Slider + bindPopup 组合。
 * 依据：
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 *   bindPopup https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-popup
 */
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASSO } from './PenDock';
import { Colors } from './Tokens';

/** 7 个常用色（与 Pen Kit 工具栏的颜色数一致） */
const COLORS: string[] = ['#2C2F36', '#F0586A', '#F59E0B', '#EAC54F', '#2DB47C', '#3B82F6', '#8B5CF6'];

class ToolItem {
  tool: number;
  label: string;

  constructor(tool: number, label: string) {
    this.tool = tool;
    this.label = label;
  }
}

/** 笔刷槽 0–3（钢笔 / 圆珠笔 / 铅笔 / 荧光笔）+ 套索 + 橡皮 */
const TOOLS: ToolItem[] = [new ToolItem(0, '钢笔'), new ToolItem(1, '圆珠笔'), new ToolItem(2, '铅笔'),
  new ToolItem(3, '荧光笔'), new ToolItem(TOOL_LASSO, '套索'), new ToolItem(TOOL_ERASER, '橡皮')];

function toolSymbol(tool: number, kind: BrushKind | undefined): Resource {
  if (tool === TOOL_LASSO) {
    return $r('sys.symbol.circle_dashed');
  }
  if (tool === TOOL_ERASER) {
    return $r('sys.symbol.eraser_line');
  }
  switch (kind) {
    case BrushKind.Ballpoint:
      return $r('sys.symbol.ballpointpen_tip');
    case BrushKind.Pencil:
      return $r('sys.symbol.pencil_tip');
    case BrushKind.Highlighter:
      return $r('sys.symbol.highlighter_tip');
    default:
      return $r('sys.symbol.pen_tip');
  }
}

@Component
export struct InkToolbar {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  onFit: () => void = () => {
  };
  @State private widthFor: number = -1;

  private slot(tool: number): PenSlot | undefined {
    return tool < this.model.penSlots.length ? this.model.penSlots[tool] : undefined;
  }

  @Builder
  roundIcon(icon: Resource, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([Colors.textPrimary])
    }
    .width(40)
    .height(40)
    .backgroundColor('#F2F3F5')
    .onClick(onTap)
  }

  @Builder
  widthPanel(tool: number) {
    Column({ space: 8 }) {
      Text(`${this.slot(tool)?.width.toFixed(1) ?? ''} 粗细`)
        .fontSize(13)
        .fontColor(Colors.textSecondary)
      Slider({ value: this.slot(tool)?.width ?? 2, min: 0.8, max: 12, step: 0.2, style: SliderStyle.InSet })
        .width(220)
        .selectedColor(Colors.accent)
        .onChange((v: number) => this.actions?.setSlotWidth(tool, v))
    }
    .padding(16)
  }

  @Builder
  penButton(item: ToolItem) {
    Column({ space: 4 }) {
      SymbolGlyph(toolSymbol(item.tool, this.slot(item.tool)?.kind))
        .fontSize(30)
        .fontColor([this.model.penTool === item.tool ? Colors.accent : Colors.textPrimary])
      if (this.slot(item.tool) !== undefined) {
        Row()
          .width(20)
          .height(4)
          .borderRadius(2)
          .backgroundColor(this.slot(item.tool)?.color ?? '#2C2F36')
      } else {
        Row()
          .width(20)
          .height(4)
      }
    }
    .width(56)
    .height(64)
    .justifyContent(FlexAlign.Center)
    .borderRadius(16)
    .backgroundColor(this.model.penTool === item.tool ? Colors.accentSoft : Color.Transparent)
    .translate({ y: this.model.penTool === item.tool ? -6 : 0 })
    .animation({ duration: 150, curve: Curve.EaseOut })
    .onClick(() => this.actions?.selectTool(item.tool))
    .gesture(LongPressGesture({ duration: 400 }).onAction(() => {
      if (this.slot(item.tool) !== undefined) {
        this.widthFor = item.tool;
      }
    }))
    .bindPopup(this.widthFor === item.tool, {
      builder: this.widthPanel(item.tool),
      placement: Placement.Top,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.widthFor = -1;
        }
      }
    })
  }

  build() {
    Column({ space: 6 }) {
      Row({ space: 10 }) {
        this.roundIcon($r('sys.symbol.undo'), () => this.actions?.undo())
        this.roundIcon($r('sys.symbol.redo'), () => this.actions?.redo())
        Divider().vertical(true).height(24).color(Colors.lineSubtle)
        ForEach(COLORS, (c: string) => {
          Button({ type: ButtonType.Circle, stateEffect: true }) {
          }
          .width(28)
          .height(28)
          .backgroundColor(c)
          .border({ width: this.model.penColor === c ? 3 : 0, color: '#FFFFFF' })
          .outline({ width: this.model.penColor === c ? 1.5 : 0, color: c, radius: 16 })
          .onClick(() => this.actions?.selectColor(c))
        }, (c: string) => c)
        Divider().vertical(true).height(24).color(Colors.lineSubtle)
        this.roundIcon($r('sys.symbol.fullscreen'), () => this.onFit())
      }
      .height(48)
      .alignItems(VerticalAlign.Center)

      Row({ space: 10 }) {
        ForEach(TOOLS, (item: ToolItem) => {
          this.penButton(item)
        }, (item: ToolItem) => item.label)
      }
      .height(72)
      .alignItems(VerticalAlign.Bottom)
    }
    .padding({ left: 18, right: 18, top: 8, bottom: 4 })
    .borderRadius(28)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
  }
}
