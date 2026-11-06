/*
 * 按钮只有三种（07 打磨清单 R3，2026-11-06）：
 *   主按钮 = 实色 accent + 白字，圆角 8，高 40；次按钮 = accent 10% 底 + accent 字，同尺寸；
 *   图标圆钮 RoundIconBtn = SymbolGlyph，44vp 热区，无底色，按下 accentSoft。
 *   （原来主按钮是渐变 + 光晕、次按钮是玻璃填充 + 描边：玻璃 / 流光风格已被用户否决，统一去掉。）
 *   ButtonKind.Text 只为旧调用保留，外观同次按钮的字、无底。
 * 样式对照 设计/style-guide.html 第 4 节 .btn / .ib。
 * 依据：
 *   clickEffect（按下缩放 0.97）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-click-effect
 *   responseRegion（扩大触控热区到 44）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-touch-target
 */
import { Colors, Motion, Radius } from './Tokens';
import { MotuIcon } from './MotuIcon';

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
  @Prop btnSize: ButtonSize = ButtonSize.Normal;
  /** 可选前置图标（Lucide 名） */
  @Prop icon: string = '';
  @Prop isEnabled: boolean = true;
  @State private pressed: boolean = false;
  onTap: () => void = () => {
  };

  private onPress(e: TouchEvent): void {
    if (e.type === TouchType.Down) {
      this.pressed = true;
    } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
      this.pressed = false;
    }
  }

  private btnHeight(): number {
    return 40;
  }

  private btnRadius(): number {
    return 8;
  }

  private textColor(): ResourceColor {
    return this.kind === ButtonKind.Primary ? Colors.onAccent : Colors.accent;
  }

  @Builder
  inner() {
    Row({ space: 6 }) {
      if (this.icon.length > 0) {
        MotuIcon({ name: this.icon, iconSize: 18, color: this.textColor() })
      }
      Text(this.label)
        .fontSize(this.btnSize === ButtonSize.Large ? 16 : 14)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.textColor())
        .maxLines(1)
    }
    .height(this.btnHeight())
    .padding({ left: this.btnSize === ButtonSize.Large ? 20 : 14, right: this.btnSize === ButtonSize.Large ? 20 : 14 })
    .justifyContent(FlexAlign.Center)
  }

  build() {
    if (this.kind === ButtonKind.Primary) {
      Row() {
        this.inner()
      }
      .borderRadius(this.btnRadius())
      .backgroundColor(Colors.accent)
      .opacity(this.isEnabled ? (this.pressed ? 0.85 : 1) : 0.4)
      .scale({ x: this.pressed ? 0.97 : 1, y: this.pressed ? 0.97 : 1 })
      .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
      .onTouch((e: TouchEvent) => this.onPress(e))
      .enabled(this.isEnabled)
      .onClick(() => this.onTap())
    } else if (this.kind === ButtonKind.Secondary) {
      Row() {
        this.inner()
      }
      .borderRadius(this.btnRadius())
      .backgroundColor(Colors.accentSoft)
      .opacity(this.isEnabled ? (this.pressed ? 0.85 : 1) : 0.4)
      .scale({ x: this.pressed ? 0.97 : 1, y: this.pressed ? 0.97 : 1 })
      .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
      .onTouch((e: TouchEvent) => this.onPress(e))
      .enabled(this.isEnabled)
      .onClick(() => this.onTap())
    } else {
      Row() {
        this.inner()
      }
      .borderRadius(this.btnRadius())
      .backgroundColor(this.pressed ? Colors.accentSoft : Color.Transparent)
      .opacity(this.isEnabled ? 1 : 0.4)
      .scale({ x: this.pressed ? 0.97 : 1, y: this.pressed ? 0.97 : 1 })
      .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
      .onTouch((e: TouchEvent) => this.onPress(e))
      .enabled(this.isEnabled)
      .onClick(() => this.onTap())
    }
  }
}

@Builder
function noRoundMenu() {
}

/**
 * 图标圆钮（07 R3）：系统 SymbolGlyph，44vp 热区（可见圆 36），无底色，按下 / 选中 accentSoft 底。
 * 列表排序 / 多选 / 新建文件夹 / “全部”这类入口都用它；menu 非空时点开 bindMenu（排序）。
 */
@Component
export struct RoundIconBtn {
  @Prop label: string = '';
  @Prop active: boolean = false;
  @Prop isEnabled: boolean = true;
  icon: Resource = $r('sys.symbol.more');
  @State private pressed: boolean = false;
  onTap: () => void = () => {
  };

  /** 有菜单（排序）时点开菜单，不走 onTap */
  @Prop hasMenu: boolean = false;
  @BuilderParam menu: () => void = noRoundMenu;

  private onPress(e: TouchEvent): void {
    if (e.type === TouchType.Down) {
      this.pressed = true;
    } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
      this.pressed = false;
    }
  }

  @Builder
  glyph() {
    SymbolGlyph(this.icon)
      .fontSize(20)
      .fontColor([this.active ? Colors.accent : Colors.textSecondary])
  }

  build() {
    if (this.hasMenu) {
      Stack() {
        this.glyph()
      }
      .width(36)
      .height(36)
      .borderRadius(18)
      .backgroundColor(this.active || this.pressed ? Colors.accentSoft : Color.Transparent)
      .responseRegion({ x: -4, y: -4, width: 44, height: 44 })
      .opacity(this.isEnabled ? 1 : 0.4)
      .enabled(this.isEnabled)
      .accessibilityText(this.label)
      .onTouch((e: TouchEvent) => this.onPress(e))
      .bindMenu(this.menu)
    } else {
      Stack() {
        this.glyph()
      }
      .width(36)
      .height(36)
      .borderRadius(18)
      .backgroundColor(this.active || this.pressed ? Colors.accentSoft : Color.Transparent)
      .responseRegion({ x: -4, y: -4, width: 44, height: 44 })
      .opacity(this.isEnabled ? 1 : 0.4)
      .enabled(this.isEnabled)
      .accessibilityText(this.label)
      .onTouch((e: TouchEvent) => this.onPress(e))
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
  @Prop isEnabled: boolean = true;
  @State private pressed: boolean = false;
  @State private hovered: boolean = false;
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
      MotuIcon({
        name: this.icon,
        iconSize: this.iconSize,
        color: this.selected ? Colors.accent : Colors.textSecondary
      })
    }
    .width(this.visualSize)
    .height(this.visualSize)
    .borderRadius(9)
    .backgroundColor(this.selected ? Colors.accentSoft :
      (this.glassy ? Colors.glassFillStrong : (this.hovered || this.pressed ? Colors.accentSoft : Color.Transparent)))
    .border(this.borderOpts())
    .responseRegion({
      x: -this.hitInset(),
      y: -this.hitInset(),
      width: this.visualSize + this.hitInset() * 2,
      height: this.visualSize + this.hitInset() * 2
    })
    .opacity(this.isEnabled ? 1 : 0.4)
    .enabled(this.isEnabled)
    .scale({ x: this.pressed ? 0.94 : 1, y: this.pressed ? 0.94 : 1 })
    .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
    .onTouch((e: TouchEvent) => {
      if (e.type === TouchType.Down) {
        this.pressed = true;
      } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
        this.pressed = false;
      }
    })
    .onHover((on: boolean) => {
      this.hovered = on;
    })
    .onClick(() => this.onTap())
  }
}
