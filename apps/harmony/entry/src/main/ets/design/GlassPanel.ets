/*
 * GlassPanel：液态玻璃面板（设计规范 2.2 配方，组件规范 4 "level 1/2/3；支持降级"）。
 *
 * 配方 → ArkUI 映射：
 *   背景模糊 24px + 饱和度 1.4 + 填充 glass.fill → backgroundEffect({ radius, saturation, color })
 *   内描边 1px（顶部与左侧更亮）               → border({ width: 1, color: EdgeColors })
 *   外描边 0.5px                                → outline({ width: 0.5 })
 *   左上 135° 高光，覆盖约 40%                   → linearGradient({ angle: 135, colors: [[高光, 0], [透明, 0.4]] })
 *   投影                                        → shadow()（ArkUI 只支持单层，取主层）
 *
 * 降级：
 *   - degrade = true（L1 在滚动 / 书写时）→ 去掉模糊，改半透明纯色（glass.fill.strong）；
 *   - 全局开关 AppStorage[glassBlurEnabled] = false（低端机）→ 去掉模糊，填充提高到 0.92（glass.fill.solid）。
 *
 * 依据：
 *   backgroundEffect / BackgroundEffectOptions（API 11+）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-background
 *   outline（API 11+）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-outline
 *   linearGradient：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-gradient-color
 * 未核实：linearGradient 与 backgroundEffect 的叠放顺序（预期渐变在模糊蒙版之上）；真机对照 style-guide 调参。
 */
import { Colors, GlassLevel, GlassSpec, GlassSwitch, Radius } from './Tokens';

@Component
export struct GlassPanel {
  @Prop level: GlassLevel = GlassLevel.L2;
  @Prop radius: number = Radius.lg;
  /** 局部降级（滚动 / 书写时） */
  @Prop degrade: boolean = false;
  /** PC 端 L2 模糊 20（平板 24） */
  @Prop isPc: boolean = false;
  /** 是否撑满父容器（侧栏、顶部条等由父容器决定尺寸时用） */
  @Prop fillParent: boolean = false;
  /** 是否画投影（贴边的 L1 面板可关掉） */
  @Prop hasShadow: boolean = true;
  @Prop contentAlign: Alignment = Alignment.Center;
  @StorageProp(GlassSwitch.KEY_BLUR) blurEnabled: boolean = true;
  @BuilderParam content: () => void = this.emptyContent;

  @Builder
  emptyContent() {
  }

  private useBlur(): boolean {
    return this.blurEnabled && !this.degrade;
  }

  private effect(): BackgroundEffectOptions {
    if (this.useBlur()) {
      const on: BackgroundEffectOptions = {
        radius: GlassSpec.blur(this.level, this.isPc),
        saturation: GlassSpec.saturation,
        color: GlassSpec.fill(this.level)
      };
      return on;
    }
    const off: BackgroundEffectOptions = { radius: 0 };
    return off;
  }

  private solidFill(): ResourceColor {
    if (this.useBlur()) {
      return Color.Transparent;
    }
    return this.blurEnabled ? Colors.glassFillStrong : Colors.glassFillSolid;
  }

  private edgeColors(): EdgeColors {
    const c: EdgeColors = {
      top: Colors.glassStrokeIn,
      left: Colors.glassStrokeIn,
      right: Colors.glassStrokeInDim,
      bottom: Colors.glassStrokeInDim
    };
    return c;
  }

  private noShadow(): ShadowOptions {
    const s: ShadowOptions = { radius: 0, color: Color.Transparent };
    return s;
  }

  /** 组件内 @Styles 可以访问 this（官方：组件内 @Styles 可通过 this 访问常量与状态变量） */
  @Styles
  glass() {
    .borderRadius(this.radius)
    .backgroundEffect(this.effect())
    .backgroundColor(this.solidFill())
    .linearGradient({
      angle: 135,
      colors: [[Colors.glassHighlight, 0], [Colors.glassHighlightEnd, 0.4]]
    })
    .border({ width: 1, color: this.edgeColors(), radius: this.radius })
    .outline({ width: 0.5, color: Colors.glassStrokeOut, radius: this.radius })
    .shadow(this.hasShadow ? GlassSpec.shadow(this.level) : this.noShadow())
  }

  build() {
    if (this.fillParent) {
      Stack({ alignContent: this.contentAlign }) {
        this.content()
      }
      .width('100%')
      .height('100%')
      .glass()
    } else {
      Stack({ alignContent: this.contentAlign }) {
        this.content()
      }
      .glass()
    }
  }
}
