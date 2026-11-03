/*
 * 手写工具栏（导图 / 画布页，自研画布）：形式对齐 Pen Kit 手写套件自带的工具栏（底部居中白色圆角浮层），
 * 笔参数面板对齐同机华为笔记（2026-11-03 真机记录，手写方案.md 第 6 节）：
 *   上排：撤销 / 重做 · 常用粗细三档 · 当前色 + 最近色 · 适应全图；
 *   下排：笔刷槽（书写笔 / 铅笔 / 荧光笔组）+ 套索 + 橡皮，选中的笔抬高；
 *   再点一次已选中的笔（或长按）弹出笔参数面板：笔名 → 同组笔身切换 → 粗细 → 压感 → 不透明度 → 吸管 / 更多颜色 / 当前色 / 最近色。
 * 为什么不直接用 Pen Kit 的：它的工具栏长在 HandwriteComponent 里面，不能单独拿出来驱动我们的画布
 * （导图和笔迹要在同一张画布上当元素），所以用系统 Button + SymbolGlyph + Slider + Toggle + Grid + bindPopup 组合。
 * 吸管取色用 Pen Kit 的系统取色器 imageFeaturePicker.pickForResult（与华为笔记同一个）。
 * 依据：
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 *   Slider（trackColor 支持 LinearGradient，API 12）https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-slider
 *   bindPopup https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-popup
 *   imageFeaturePicker（@hms.officeservice.imageFeaturePicker.d.ts，5.0.0(12)）
 */
import { imageFeaturePicker } from '@kit.Penkit';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { BrushKind, PenSlot, TOOL_ERASER, TOOL_LASSO } from './PenDock';
import {
  defaultRecent, groupKinds, groupName, levelToWidth, PALETTE, penSpec, PenSpec, quickLevels, widthToLevel
} from './PenCatalog';
import { Colors } from './Tokens';
import { Log } from '../common/Log';

class ToolItem {
  tool: number;
  label: string;

  constructor(tool: number, label: string) {
    this.tool = tool;
    this.label = label;
  }
}

/** 笔刷槽 0–3 + 套索 + 橡皮 */
const TOOLS: ToolItem[] = [new ToolItem(0, '笔1'), new ToolItem(1, '笔2'), new ToolItem(2, '笔3'),
  new ToolItem(3, '笔4'), new ToolItem(TOOL_LASSO, '套索'), new ToolItem(TOOL_ERASER, '橡皮')];

function kindSymbol(kind: BrushKind | undefined): Resource {
  switch (kind) {
    case BrushKind.Ballpoint:
      return $r('sys.symbol.ballpointpen_tip');
    case BrushKind.Pencil:
      return $r('sys.symbol.pencil_tip');
    case BrushKind.Highlighter:
      return $r('sys.symbol.highlighter_tip');
    case BrushKind.Marker:
      return $r('sys.symbol.marker_tip');
    default:
      return $r('sys.symbol.pen_tip');
  }
}

function toolSymbol(tool: number, kind: BrushKind | undefined): Resource {
  if (tool === TOOL_LASSO) {
    return $r('sys.symbol.circle_dashed');
  }
  if (tool === TOOL_ERASER) {
    return $r('sys.symbol.eraser_line');
  }
  return kindSymbol(kind);
}

function hex2(v: number): string {
  const s: string = Math.round(Math.min(255, Math.max(0, v))).toString(16).toUpperCase();
  return s.length < 2 ? '0' + s : s;
}

@Component
export struct InkToolbar {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  onFit: () => void = () => {
  };
  /** 打开参数面板的笔刷槽（-1 = 没打开） */
  @State private panelFor: number = -1;
  @State private paletteOpen: boolean = false;

  private slot(tool: number): PenSlot | undefined {
    return tool < this.model.penSlots.length ? this.model.penSlots[tool] : undefined;
  }

  private spec(tool: number): PenSpec {
    const s: PenSlot | undefined = this.slot(tool);
    return penSpec(s === undefined ? BrushKind.Fountain : s.kind);
  }

  private level(tool: number): number {
    const s: PenSlot | undefined = this.slot(tool);
    return s === undefined ? 1 : widthToLevel(s.width, this.spec(tool));
  }

  /** 当前色 + 最近 5 色（去重；槽里还没有最近色时用该组预设） */
  private colorRow(tool: number): string[] {
    const s: PenSlot | undefined = this.slot(tool);
    if (s === undefined) {
      return [];
    }
    const src: string[] = s.recent.length > 0 ? s.recent : defaultRecent(this.spec(tool).group);
    const out: string[] = [s.color];
    for (const c of src) {
      if (out.indexOf(c) < 0 && out.length < 6) {
        out.push(c);
      }
    }
    return out;
  }

  private currentPen(): number {
    return this.model.penTool < this.model.penSlots.length ? this.model.penTool : 0;
  }

  /** 吸管：关掉面板后调起系统取色器（全局，可取屏幕任意位置的颜色） */
  private pickColor(): void {
    this.panelFor = -1;
    if (!canIUse('SystemCapability.Stylus.ColorPicker')) {
      this.actions?.showToast('这台设备不支持取色器');
      return;
    }
    try {
      imageFeaturePicker.pickForResult().then((info: imageFeaturePicker.PickedColorInfo) => {
        const c: string = `#${hex2(info.color.red)}${hex2(info.color.green)}${hex2(info.color.blue)}`;
        this.actions?.selectColor(c);
      }).catch((e: BusinessError) => {
        Log.w(`取色器失败 ${e.code} ${e.message}`);
      });
    } catch (e) {
      Log.w(`取色器调用失败 ${(e as BusinessError).message}`);
    }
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
  colorDot(c: string, selected: boolean, size: number, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
    }
    .width(size)
    .height(size)
    .backgroundColor(c)
    .border({ width: selected ? 3 : (c === '#FFFFFF' ? 1 : 0), color: selected ? '#FFFFFF' : Colors.lineSubtle })
    .outline({ width: selected ? 1.5 : 0, color: c === '#FFFFFF' ? Colors.lineSubtle : c, radius: size / 2 + 2 })
    .onClick(onTap)
  }

  @Builder
  sliderHeader(label: string, value: string) {
    Row() {
      Text(label).fontSize(14).fontColor(Colors.textPrimary)
      Blank()
      Text(value).fontSize(14).fontColor(Colors.textSecondary)
    }
    .width('100%')
  }

  /** 笔参数面板（布局对照华为笔记） */
  @Builder
  penPanel(tool: number) {
    Column({ space: 12 }) {
      Text(this.spec(tool).name)
        .fontSize(16)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .width('100%')
      Divider().color(Colors.lineSubtle)
      // 同组笔身
      if (groupKinds(this.spec(tool).group).length > 1) {
        Row({ space: 12 }) {
          ForEach(groupKinds(this.spec(tool).group), (k: BrushKind) => {
            Column({ space: 4 }) {
              SymbolGlyph(kindSymbol(k))
                .fontSize(32)
                .fontColor([this.slot(tool)?.kind === k ? Colors.accent : Colors.textPrimary])
              Text(penSpec(k).name)
                .fontSize(12)
                .fontColor(this.slot(tool)?.kind === k ? Colors.accent : Colors.textSecondary)
            }
            .layoutWeight(1)
            .padding({ top: 8, bottom: 8 })
            .borderRadius(12)
            .backgroundColor(this.slot(tool)?.kind === k ? Colors.accentSoft : Color.Transparent)
            .onClick(() => this.actions?.setSlotKind(tool, k))
          }, (k: BrushKind) => k.toString())
        }
        .width('100%')
      } else {
        Row() {
          Column({ space: 4 }) {
            SymbolGlyph(kindSymbol(this.slot(tool)?.kind))
              .fontSize(32)
              .fontColor([Colors.accent])
            Text(groupName(this.spec(tool).group)).fontSize(12).fontColor(Colors.accent)
          }
          .padding({ top: 8, bottom: 8, left: 16, right: 16 })
          .borderRadius(12)
          .backgroundColor(Colors.accentSoft)
        }
        .width('100%')
        .justifyContent(FlexAlign.Center)
      }
      // 粗细：与 Pen Kit 笔宽同一刻度，按笔型校准到同样的显示粗细（PenCatalog.ets）
      this.sliderHeader('粗细', `${this.level(tool)}`)
      Slider({
        value: this.level(tool),
        min: this.spec(tool).levelMin,
        max: this.spec(tool).levelMax,
        step: 1
      })
        .width('100%')
        .selectedColor(Colors.accent)
        .onChange((v: number) => this.actions?.setSlotWidth(tool, levelToWidth(v, this.spec(tool))))
      if (this.spec(tool).pressure) {
        Row() {
          Text('压感').fontSize(14).fontColor(Colors.textPrimary)
          Blank()
          Toggle({ type: ToggleType.Switch, isOn: this.slot(tool)?.pressure ?? true })
            .selectedColor(Colors.accent)
            .onChange((on: boolean) => this.actions?.setSlotPressure(tool, on))
        }
        .width('100%')
      }
      // 不透明度：轨道是“透明 → 当前色”的渐变（华为笔记同款）
      this.sliderHeader('不透明度', `${Math.round((this.slot(tool)?.opacity ?? 1) * 100)}%`)
      Slider({
        value: Math.round((this.slot(tool)?.opacity ?? 1) * 100),
        min: 10,
        max: 100,
        step: 1
      })
        .width('100%')
        .trackThickness(16)
        .blockSize({ width: 22, height: 22 })
        .trackColor(new LinearGradient([
          { color: `#1A${(this.slot(tool)?.color ?? '#000000').substring(1)}`, offset: 0 },
          { color: this.slot(tool)?.color ?? '#000000', offset: 1 }
        ]))
        .selectedColor(Color.Transparent)
        .blockColor('#FFFFFF')
        .onChange((v: number) => this.actions?.setSlotOpacity(tool, v / 100))
      // 颜色：吸管 · 更多颜色 · 当前色 · 最近色
      Row({ space: 10 }) {
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.eyedropper')).fontSize(20).fontColor([Colors.textPrimary])
        }
        .width(32)
        .height(32)
        .backgroundColor(Color.Transparent)
        .onClick(() => this.pickColor())
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.paintpalette'))
            .fontSize(20)
            .fontColor([this.paletteOpen ? Colors.accent : Colors.textPrimary])
        }
        .width(32)
        .height(32)
        .backgroundColor(this.paletteOpen ? Colors.accentSoft : Color.Transparent)
        .onClick(() => {
          this.paletteOpen = !this.paletteOpen;
        })
        ForEach(this.colorRow(tool), (c: string, i: number) => {
          this.colorDot(c, i === 0, 26, () => this.actions?.selectColor(c))
        }, (c: string, i: number) => `${i}-${c}`)
      }
      .width('100%')
      if (this.paletteOpen) {
        Grid() {
          ForEach(PALETTE, (c: string) => {
            GridItem() {
              this.colorDot(c, c === this.slot(tool)?.color, 28, () => this.actions?.selectColor(c))
            }
          }, (c: string) => c)
        }
        .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr')
        .rowsGap(10)
        .columnsGap(10)
        .width('100%')
        .height(4 * 28 + 3 * 10)
      }
    }
    .width(320)
    .padding(20)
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
          .opacity(this.slot(item.tool)?.opacity ?? 1)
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
    .onClick(() => {
      if (this.model.penTool === item.tool && this.slot(item.tool) !== undefined) {
        this.panelFor = item.tool;  // 再点一次已选中的笔 = 打开参数面板（华为笔记同款）
      } else {
        this.actions?.selectTool(item.tool);
      }
    })
    .gesture(LongPressGesture({ duration: 400 }).onAction(() => {
      if (this.slot(item.tool) !== undefined) {
        this.actions?.selectTool(item.tool);
        this.panelFor = item.tool;
      }
    }))
    .bindPopup(this.panelFor === item.tool, {
      builder: this.penPanel(item.tool),
      placement: Placement.Top,
      radius: 24,
      onStateChange: (e) => {
        if (!e.isVisible) {
          this.panelFor = -1;
          this.paletteOpen = false;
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
        // 常用粗细（当前笔所在组的三档）
        ForEach(quickLevels(this.spec(this.currentPen()).group), (lv: number, i: number) => {
          Button({ type: ButtonType.Circle, stateEffect: true }) {
            // 圆点大小按档位顺序（细 / 中 / 粗），不按真实宽度：书写笔几档的真实宽度差太小，看不出区别
            Circle()
              .width(6 + i * 5)
              .height(6 + i * 5)
              .fill(this.level(this.currentPen()) === lv ? Colors.accent : Colors.textPrimary)
          }
          .width(40)
          .height(40)
          .backgroundColor(this.level(this.currentPen()) === lv ? Colors.accentSoft : '#F2F3F5')
          .onClick(() => this.actions?.setSlotWidth(this.currentPen(), levelToWidth(lv, this.spec(this.currentPen()))))
        }, (lv: number, i: number) => `${i}-${lv}`)
        Divider().vertical(true).height(24).color(Colors.lineSubtle)
        // 当前色 + 最近色
        ForEach(this.colorRow(this.currentPen()).slice(0, 5), (c: string, i: number) => {
          this.colorDot(c, i === 0, 28, () => this.actions?.selectColor(c))
        }, (c: string, i: number) => `${i}-${c}`)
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
