/*
 * 设计 Token（文档/02-设计规范.md 2.1–2.6 节 的 ArkTS 落地）。
 * - 颜色：全部走资源引用（resources/base|dark/element/color.json），深浅色由系统自动切换；
 *   深色底不用纯黑（bg.canvas #121418 级，调研"界面美化要点"）；
 * - 尺寸 / 字阶 / 动效：常量；字阶分平板与 PC 两档（设计规范 2.3）；界面常用三层 20 / 16 / 13（TypeScale.ui）。
 * - 玻璃：浮层直接用系统 backgroundBlurStyle(BlurStyle.COMPONENT_*)，不再封装 GlassPanel（2026-11-05 用户否决液态玻璃风格）。
 * 依据：
 *   资源引用 $r：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/resource-categories-and-access
 *   动画曲线 curves：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-curve
 */
import { curves } from '@kit.ArkUI';

/** 颜色 Token（设计规范 2.1） */
export class Colors {
  // 基础
  static readonly bgCanvas: Resource = $r('app.color.bg_canvas');
  static readonly bgContent: Resource = $r('app.color.bg_content');
  static readonly bgMap: Resource = $r('app.color.bg_map');
  static readonly mapDot: Resource = $r('app.color.map_dot');
  static readonly nodeBg: Resource = $r('app.color.node_bg');
  static readonly paper: Resource = $r('app.color.paper');
  static readonly scrim: Resource = $r('app.color.scrim');
  // 玻璃
  static readonly glassFill: Resource = $r('app.color.glass_fill');
  static readonly glassFillStrong: Resource = $r('app.color.glass_fill_strong');
  static readonly glassFillSolid: Resource = $r('app.color.glass_fill_solid');
  static readonly glassStrokeIn: Resource = $r('app.color.glass_stroke_in');
  static readonly glassStrokeInDim: Resource = $r('app.color.glass_stroke_in_dim');
  static readonly glassStrokeOut: Resource = $r('app.color.glass_stroke_out');
  static readonly glassHighlight: Resource = $r('app.color.glass_highlight');
  static readonly glassHighlightEnd: Resource = $r('app.color.glass_highlight_end');
  static readonly shadowGlass: Resource = $r('app.color.shadow_glass');
  static readonly shadowPop: Resource = $r('app.color.shadow_pop');
  static readonly shadowSlider: Resource = $r('app.color.shadow_slider');
  // 文字与线
  static readonly textPrimary: Resource = $r('app.color.text_primary');
  static readonly textSecondary: Resource = $r('app.color.text_secondary');
  static readonly textTertiary: Resource = $r('app.color.text_tertiary');
  static readonly lineSubtle: Resource = $r('app.color.line_subtle');
  // 强调
  static readonly accent: Resource = $r('app.color.accent');
  static readonly accent2: Resource = $r('app.color.accent_2');
  static readonly accentSoft: Resource = $r('app.color.accent_soft');
  static readonly accentInk: Resource = $r('app.color.accent_ink');
  static readonly accentGlow: Resource = $r('app.color.accent_glow');
  static readonly onAccent: Resource = $r('app.color.on_accent');
}

/** 语义色（高亮 / 标签 / 导图分支共用，设计规范 2.1） */
export enum Semantic {
  Rose = 'rose',
  Amber = 'amber',
  Lemon = 'lemon',
  Mint = 'mint',
  Teal = 'teal',
  Sky = 'sky',
  Violet = 'violet',
  Pink = 'pink',
  Accent = 'accent'
}

export class SemanticColors {
  /** 主色（文字 / 线条） */
  static main(s: Semantic): Resource {
    switch (s) {
      case Semantic.Rose:
        return $r('app.color.rose');
      case Semantic.Amber:
        return $r('app.color.amber');
      case Semantic.Lemon:
        return $r('app.color.lemon');
      case Semantic.Mint:
        return $r('app.color.mint');
      case Semantic.Teal:
        return $r('app.color.teal');
      case Semantic.Sky:
        return $r('app.color.sky');
      case Semantic.Violet:
        return $r('app.color.violet');
      case Semantic.Pink:
        return $r('app.color.pink');
      default:
        return $r('app.color.accent');
    }
  }

  /** 柔和底（标签底、节点底；深色下为 色@18%） */
  static soft(s: Semantic): Resource {
    switch (s) {
      case Semantic.Rose:
        return $r('app.color.rose_soft');
      case Semantic.Amber:
        return $r('app.color.amber_soft');
      case Semantic.Lemon:
        return $r('app.color.lemon_soft');
      case Semantic.Mint:
        return $r('app.color.mint_soft');
      case Semantic.Teal:
        return $r('app.color.teal_soft');
      case Semantic.Sky:
        return $r('app.color.sky_soft');
      case Semantic.Violet:
        return $r('app.color.violet_soft');
      case Semantic.Pink:
        return $r('app.color.pink_soft');
      default:
        return $r('app.color.accent_soft');
    }
  }

  /** 导图分支轮换顺序（一级子节点依次取色） */
  static readonly branchOrder: Semantic[] = [
    Semantic.Sky, Semantic.Mint, Semantic.Rose, Semantic.Violet, Semantic.Amber, Semantic.Teal, Semantic.Pink, Semantic.Lemon
  ];
}

/** 圆角（设计规范 2.4：xs/sm/md/lg/xl/pill = 6/10/14/20/28/999） */
export class Radius {
  static readonly xs: number = 6;
  static readonly sm: number = 10;
  static readonly md: number = 14;
  static readonly lg: number = 20;
  static readonly xl: number = 28;
  static readonly pill: number = 999;
}

/** 间距（设计规范 2.4） */
export class Space {
  static readonly s4: number = 4;
  static readonly s8: number = 8;
  static readonly s12: number = 12;
  static readonly s16: number = 16;
  static readonly s20: number = 20;
  static readonly s24: number = 24;
  static readonly s32: number = 32;
  static readonly s48: number = 48;
}

/** 阴影（调研"界面美化要点"：卡片 1px 浅灰描边 + 极弱阴影 y 1–2、模糊 6、8%；浮层用系统 ShadowStyle） */
export class Shadows {
  /** 卡片 / 搁板上的本 */
  static card(): ShadowOptions {
    const s: ShadowOptions = { radius: 6, color: Colors.shadowGlass, offsetX: 0, offsetY: 2 };
    return s;
  }
}

/** 尺寸（设计规范 2.4）。不叫 Size，避免与 ArkUI 全局类型 Size 重名 */
export class Dims {
  /** 触控热区（平板 / 手机） */
  static readonly hitTouch: number = 44;
  /** 指针热区（PC） */
  static readonly hitPointer: number = 28;
  static readonly sidebar: number = 280;
  static readonly rail: number = 64;
  static readonly floatingBarTablet: number = 48;
  static readonly floatingBarPc: number = 40;
  static readonly icon: number = 24;
  static readonly iconSmall: number = 20;
  /** 列表行高：PC 36 / 平板 44（设计规范 4 Sidebar） */
  static readonly rowPc: number = 36;
  static readonly rowTouch: number = 44;
  static readonly dialogMaxWidth: number = 520;
  static readonly minimapWidth: number = 160;
  static readonly minimapHeight: number = 110;
}

/** 字阶（设计规范 2.3），单位 fp */
export class TypeScale {
  readonly display: number;
  readonly title: number;
  readonly heading: number;
  readonly body: number;
  readonly bodyNote: number;
  readonly caption: number;
  readonly micro: number;

  constructor(display: number, title: number, heading: number, body: number, bodyNote: number, caption: number,
    micro: number) {
    this.display = display;
    this.title = title;
    this.heading = heading;
    this.body = body;
    this.bodyNote = bodyNote;
    this.caption = caption;
    this.micro = micro;
  }

  static readonly tablet: TypeScale = new TypeScale(30, 22, 17, 15, 16, 13, 11);
  static readonly pc: TypeScale = new TypeScale(28, 20, 16, 14, 15, 12, 11);
  /** 界面三层字号（调研：20 / 16 / 13，字重 400 / 600）：标题 / 正文 / 说明 */
  static readonly uiTitle: number = 20;
  static readonly uiBody: number = 16;
  static readonly uiCaption: number = 13;
}

export class FontWeights {
  static readonly regular: number = 400;
  static readonly medium: number = 500;
  static readonly semibold: number = 600;
}

/**
 * 动效（设计规范 2.6，按 调研/2026-11-05 "界面美化要点" 收口到 150–250 ms）：
 *   fast 150 按下反馈 / 淡入淡出，base 200 面板出现 / 布局变化，slow 250 只给"飞入导图"这类标志性动效；
 *   书写区零动画：笔迹、画布、手写面板升起时的内容都不加 animation / transition（书写时界面不变灰、不闪动）。
 */
export class Motion {
  /** motion.fast：150ms ease-out */
  static readonly fastMs: number = 150;
  /** motion.base：200ms，spring(1, 80, 14)（质量 1、刚度 80、阻尼 14） */
  static readonly baseMs: number = 200;
  /** motion.slow：250ms，spring(1, 60, 12) */
  static readonly slowMs: number = 250;

  static fast(): ICurve {
    return curves.initCurve(Curve.EaseOut);
  }

  /** interpolatingSpring(velocity, mass, stiffness, damping) */
  static base(): ICurve {
    return curves.interpolatingSpring(0, 1, 80, 14);
  }

  static slow(): ICurve {
    return curves.interpolatingSpring(0, 1, 60, 12);
  }

  /** 笔栏选中抬起：response 0.25s，阻尼比 0.7，略带回弹（InkToolbar 用） */
  static lift(): ICurve {
    return curves.springMotion(0.25, 0.7);
  }
}
