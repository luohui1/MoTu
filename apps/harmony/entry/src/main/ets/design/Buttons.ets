/*
 * 按钮（组件规范 4：主 = accent 渐变 + 白字，圆角 sm；次 = 玻璃填充 + 描边；文本按钮；图标按钮）。
 * 样式对照 设计/style-guide.html 第 4 节 .btn / .ib。
 * 依据：
 *   clickEffect（按下缩放 0.97）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-click-effect
 *   responseRegion（扩大触控热区到 44）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-touch-target
 */
import { Colors, Radius } from './Tokens';
import { LucideIcon } from './LucideIcon';

export enum ButtonKind {
  Primary = 0,
  Secondary = 1,
  Text = 2
}

export enum ButtonSize {
  Normal = 0,
  Large = 1
}

@Component
export struct MButton {
  @Prop label: string = '';
  @Prop kind: ButtonKind = ButtonKind.Primary;
  @Prop size: ButtonSize = ButtonSize.Normal;
  /** 可选前置图标（Lucide 名） */
  @Prop icon: string = '';
  @Prop enabled: boolean = true;
  onTap: () => void = () => {
  };

  private height(): number {
    return this.size === ButtonSize.Large ? 44 : 34;
  }

  private radius(): number {
    return this.size === ButtonSize.Large ? Radius.md : Radius.sm;
  }

  private textColor(): ResourceColor {
    switch (this.kind) {
      case ButtonKind.Primary:
        return Colors.onAccent;
      case ButtonKind.Text:
        return Colors.accent;
      default:
        return Colors.textPrimary;
    }
  }

  @Builder
  inner() {
    Row({ space: 6 }) {
      if (this.icon.length > 0) {
        LucideIcon({ name: this.icon, size: 18, color: this.textColor() })
      }
      Text(this.label)
        .fontSize(this.size === ButtonSize.Large ? 15 : 13)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.textColor())
        .maxLines(1)
    }
    .height(this.height())
    .padding({ left: this.size === ButtonSize.Large ? 20 : 14, right: this.size === ButtonSize.Large ? 20 : 14 })
    .justifyContent(FlexAlign.Center)
  }

  build() {
    if (this.kind === ButtonKind.Primary) {
      Row() {
        this.inner()
      }
      .borderRadius(this.radius())
      .linearGradient({ angle: 135, colors: [[Colors.accent, 0], [Colors.accent2, 1]] })
      .shadow({ radius: 7, color: Colors.accentGlow, offsetX: 0, offsetY: 4 })
      .opacity(this.enabled ? 1 : 0.5)
      .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.97 })
      .enabled(this.enabled)
      .onClick(() => this.onTap())
    } else if (this.kind === ButtonKind.Secondary) {
      Row() {
        this.inner()
      }
      .borderRadius(this.radius())
      .backgroundColor(Colors.glassFillStrong)
      .backgroundEffect({ radius: 12, saturation: 1.4 })
      .border({ width: 1, color: Colors.glassStrokeIn, radius: this.radius() })
      .outline({ width: 0.5, color: Colors.glassStrokeOut, radius: this.radius() })
      .shadow({ radius: 4, color: Colors.shadowGlass, offsetX: 0, offsetY: 2 })
      .opacity(this.enabled ? 1 : 0.5)
      .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.97 })
      .enabled(this.enabled)
      .onClick(() => this.onTap())
    } else {
      Row() {
        this.inner()
      }
      .borderRadius(this.radius())
      .opacity(this.enabled ? 1 : 0.5)
      .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.97 })
      .enabled(this.enabled)
      .onClick(() => this.onTap())
    }
  }
}

/**
 * 图标按钮（style-guide .ib：32×32、圆角 9、图标 20；选中 accent.soft 底 + accent 色）。
 * touch = true 时把热区扩到 44×44（设计规范 2.4 触控热区）。
 */
@Component
export struct IconButton {
  @Prop icon: string = 'ellipsis';
  @Prop selected: boolean = false;
  @Prop visualSize: number = 32;
  @Prop iconSize: number = 20;
  @Prop touch: boolean = true;
  /** 次级按钮外观（玻璃底 + 描边），用于独立摆放的"⋯"之类 */
  @Prop glassy: boolean = false;
  @Prop enabled: boolean = true;
  onTap: () => void = () => {
  };

  private hitInset(): number {
    const hit: number = this.touch ? 44 : 28;
    return Math.max(0, (hit - this.visualSize) / 2);
  }

  private borderOpts(): BorderOptions {
    if (this.glassy) {
      const b: BorderOptions = { width: 1, color: Colors.glassStrokeIn, radius: 9 };
      return b;
    }
    const none: BorderOptions = { width: 0, radius: 9 };
    return none;
  }

  build() {
    Stack() {
      LucideIcon({
        name: this.icon,
        size: this.iconSize,
        color: this.selected ? Colors.accent : Colors.textSecondary
      })
    }
    .width(this.visualSize)
    .height(this.visualSize)
    .borderRadius(9)
    .backgroundColor(this.selected ? Colors.accentSoft : (this.glassy ? Colors.glassFillStrong : Color.Transparent))
    .border(this.borderOpts())
    .responseRegion({
      x: -this.hitInset(),
      y: -this.hitInset(),
      width: this.visualSize + this.hitInset() * 2,
      height: this.visualSize + this.hitInset() * 2
    })
    .opacity(this.enabled ? 1 : 0.4)
    .enabled(this.enabled)
    .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.94 })
    .onClick(() => this.onTap())
  }
}
