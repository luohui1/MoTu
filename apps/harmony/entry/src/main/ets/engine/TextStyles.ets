/*
 * 卡片文字样式的可选项：字号、颜色、字体。标题样式（卡片工具栏“文字”）与正文编辑器（RichBodyEditor）共用。
 *   - 字体只列系统自带的（MatePad 上 /system/fonts：鸿蒙黑体、思源黑体、思源宋体、鸿蒙窄体），
 *     名字以引擎 font_families（OH_Drawing_GetSystemFontConfigInfo）返回的为准，列表里没有的不显示；
 *   - 颜色为设计规范的语义色（文字用的深一档），“默认”= 跟随主题文字色（存成空串）。
 */
import { Log } from '../common/Log';

export class FontChoice {
  label: string;
  /** 字体族名；空串 = 系统默认 */
  family: string;

  constructor(label: string, family: string) {
    this.label = label;
    this.family = family;
  }
}

export class ColorChoice {
  label: string;
  /** "#RRGGBB"；空串 = 默认 */
  hex: string;

  constructor(label: string, hex: string) {
    this.label = label;
    this.hex = hex;
  }
}

/** 系统默认字体在 ArkUI 里的名字（给“默认”写回编辑器时用） */
export const DEFAULT_FAMILY: string = 'HarmonyOS Sans';

const ALL_FONTS: FontChoice[] = [
  new FontChoice('默认', ''),
  new FontChoice('黑体', 'Noto Sans CJK SC'),
  new FontChoice('宋体', 'Noto Serif CJK SC'),
  new FontChoice('鸿蒙黑体', 'HarmonyOS Sans SC'),
  new FontChoice('窄体', 'HarmonyOS Sans Condensed')
];

export const TEXT_COLORS: ColorChoice[] = [
  new ColorChoice('默认', ''),
  new ColorChoice('红', '#E5484D'),
  new ColorChoice('橙', '#F76B15'),
  new ColorChoice('金', '#B88A00'),
  new ColorChoice('绿', '#30A46C'),
  new ColorChoice('青', '#12A594'),
  new ColorChoice('蓝', '#2F80ED'),
  new ColorChoice('紫', '#8E4EC6'),
  new ColorChoice('灰', '#8B8D98')
];

/** 正文字号档（逻辑像素） */
export const BODY_SIZES: number[] = [10, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40];
export const BODY_DEFAULT_SIZE: number = 13;

class FamiliesReply {
  ok: boolean = false;
  families: string[] = [];
}

export class TextStyles {
  private static avail?: Set<string>;

  /** 引擎 font_families 的回复（JSON）；解析不了 / 为空时不过滤 */
  static setFamilies(json: string): void {
    try {
      const r: FamiliesReply = JSON.parse(json) as FamiliesReply;
      if (r.ok && r.families.length > 0) {
        TextStyles.avail = new Set<string>(r.families);
        Log.i(`系统字体族 ${r.families.join(' / ')}`);
      }
    } catch (e) {
      Log.w(`字体族解析失败 ${json}`);
    }
  }

  static fonts(): FontChoice[] {
    const avail: Set<string> | undefined = TextStyles.avail;
    if (avail === undefined) {
      return ALL_FONTS;
    }
    return ALL_FONTS.filter((f: FontChoice) => f.family.length === 0 || avail.has(f.family));
  }

  static fontLabel(family: string): string {
    for (const f of ALL_FONTS) {
      if (f.family === family) {
        return f.label;
      }
    }
    return family.length > 0 ? family : '默认';
  }

  /** 编辑器读回的字体族 → 存盘用（系统默认字体存成空串） */
  static normFamily(family: string | undefined): string {
    if (family === undefined) {
      return '';
    }
    const f: string = family.trim();
    if (f.length === 0 || f === DEFAULT_FAMILY || f === 'HarmonyOS-Sans' || f === 'sans-serif') {
      return '';
    }
    return f;
  }

  /** "#AARRGGBB" / "#RRGGBB" / 数字 ARGB → "#RRGGBB"（大写）；认不出返回空串 */
  static normColor(c: ResourceColor | undefined): string {
    if (typeof c === 'number') {
      const v: number = (c as number) & 0xFFFFFF;
      return `#${v.toString(16).toUpperCase().padStart(6, '0')}`;
    }
    if (typeof c !== 'string') {
      return '';
    }
    const s: string = (c as string).trim().toUpperCase();
    if (/^#[0-9A-F]{8}$/.test(s)) {
      return `#${s.substring(3)}`;
    }
    if (/^#[0-9A-F]{6}$/.test(s)) {
      return s;
    }
    return '';
  }
}
