/*
 * 卡片文字样式的可选项：字号、颜色、字体。标题样式（卡片工具栏“文字”）与正文编辑器（RichBodyEditor）共用。
 *   - 字体只列系统自带的（MatePad 上 /system/fonts：鸿蒙黑体、思源黑体、思源宋体、鸿蒙窄体），
 *     名字以引擎 font_families（OH_Drawing_GetSystemFontConfigInfo）返回的为准，列表里没有的不显示；
 *   - 颜色为设计规范的语义色（文字用的深一档），“默认”= 跟随主题文字色（存成空串）。
 *   - 字号档（07 打磨清单 M6）：10 / 12 / 14 / 16 / 18 / 20 / 24 / 28 / 36 / 48，工具栏下拉直接跳档，A− / A+ 跳相邻档；
 *   - 字体下拉（07 M7）：最近用过的置顶（PersistentStorage 记住，最多 3 个）。
 */
import { Log } from '../common/Log';
import { INK_COLORS } from '../design/Palette';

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
  new FontChoice('窄体', 'HarmonyOS Sans Condensed'),
  new FontChoice('等宽', 'Noto Sans Mono')
];

/** 字号档（逻辑像素；07 M6，参考 XMind 下拉 / 华为笔记档位） */
export const FONT_SIZES: number[] = [10, 12, 14, 16, 18, 20, 24, 28, 36, 48];

/** 相邻档：dir > 0 取比 cur 大的第一档，否则取比 cur 小的第一档（到头停在两端） */
export function stepFontSize(cur: number, dir: number): number {
  if (dir > 0) {
    for (const v of FONT_SIZES) {
      if (v > cur + 0.05) {
        return v;
      }
    }
    return FONT_SIZES[FONT_SIZES.length - 1];
  }
  for (let i = FONT_SIZES.length - 1; i >= 0; i--) {
    if (FONT_SIZES[i] < cur - 0.05) {
      return FONT_SIZES[i];
    }
  }
  return FONT_SIZES[0];
}

/** 最近用过的字体（JSON 字符串数组，字体族名，空串 = 默认）；CardToolbar 用 @StorageLink 读写，键要与装饰器里的字面量一致 */
export const RECENT_FONTS_KEY: string = 'motu.recentFonts';
const RECENT_FONTS_MAX: number = 3;
PersistentStorage.persistProp(RECENT_FONTS_KEY, '[]');

/**
 * 卡片文字色 = design/Palette.ets 的 INK_COLORS（07 打磨清单 R4：笔色、卡片文字色同一套 9 色、同一顺序）。
 * 第一个黑色就是“默认”：存空串、跟随主题文字色（深色下自动变亮），色点显示资源色 textPrimary。
 */
const INK_LABELS: string[] = ['默认', '红', '橙', '黄', '绿', '青', '蓝', '紫', '灰'];
export const TEXT_COLORS: ColorChoice[] = INK_COLORS.map((hex: string, i: number): ColorChoice =>
  new ColorChoice(i < INK_LABELS.length ? INK_LABELS[i] : hex, i === 0 ? '' : hex));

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

  /** 最近用过的字体（只留系统里真有的），最近的在前 */
  static recentFonts(json: string): FontChoice[] {
    let fams: string[] = [];
    try {
      fams = JSON.parse(json) as string[];
    } catch (e) {
      fams = [];
    }
    const all: FontChoice[] = TextStyles.fonts();
    const out: FontChoice[] = [];
    for (const fam of fams) {
      const hit: FontChoice | undefined = all.find((f: FontChoice) => f.family === fam);
      if (hit !== undefined && out.length < RECENT_FONTS_MAX) {
        out.push(hit);
      }
    }
    return out;
  }

  /** 记一次用过的字体到最前（去重），返回新的 JSON */
  static pushRecentFont(json: string, family: string): string {
    let fams: string[] = [];
    try {
      fams = JSON.parse(json) as string[];
    } catch (e) {
      fams = [];
    }
    const next: string[] = [family].concat(fams.filter((f: string) => typeof f === 'string' && f !== family));
    return JSON.stringify(next.slice(0, RECENT_FONTS_MAX));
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
