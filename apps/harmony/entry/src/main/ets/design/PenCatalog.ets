/*
 * 笔型目录：笔参数面板（InkToolbar）与 Pen Kit 手写页（PenKitInkView）共用。
 * 分组、档位、预设色对照同机华为笔记（2026-11-03 真机记录，见 手写方案.md 第 6 节对照表）：
 *   书写笔：圆珠笔 / 钢笔（华为笔记另有秀丽笔、毛笔，Pen Kit PenType 里没有，不做）；粗细 1–10
 *   铅笔：铅笔（华为笔记分 HB / 2B，Pen Kit 只有一种 PENCIL）；粗细 1–16
 *   荧光笔：马克笔 / 荧光笔；粗细 4–48
 * “粗细”数值与 Pen Kit 笔宽同一刻度（套件日志 setPenWidth 4 → px2vp 1.6，即物理像素），但套件实际画出的笔迹比数值粗得多，
 * 所以按笔型校准：同一档位在导图页画出的粗细 = Pen Kit 手写页画出的粗细（2026-11-03 真机测量，手写方案.md 2.x 节，
 * 测试模块 PenLab 实验页注入笔迹 + tools/stroke-compare.ps1 量出的像素宽度）。
 * 依据：Pen Kit PenType（@hms.stylus.HandwriteComponent.d.ets，5.1.0(18)）：PEN 1 / BALLPOINT_PEN 2 / PENCIL 3 /
 *       MARKER 4 / HIGHLIGHTER_BRUSH 5；PenHspInfo.penWidth 默认与范围见
 *       https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-handwritecomponent
 */
import { BrushKind } from './PenDock';
import { INK_COLORS } from './Palette';

export enum PenGroup {
  Writing = 0,
  Pencil = 1,
  Highlight = 2
}

export class PenSpec {
  kind: BrushKind;
  name: string;
  group: PenGroup;
  /** 粗细档位（物理像素）范围与默认 */
  levelMin: number;
  levelMax: number;
  levelDefault: number;
  /** 有压感（钢笔、铅笔） */
  pressure: boolean;
  /** 默认不透明度 0–1 */
  opacity: number;
  /** Pen Kit PenType 数值（5.1.0(18) 版本只能按 number 传） */
  penKitType: number;
  /** 校准：每一档对应的引擎宽度（vp，引擎宽度公式里的基础宽度） */
  vpPerLevel: number;

  constructor(kind: BrushKind, name: string, group: PenGroup, levelMin: number, levelMax: number, levelDefault: number,
    pressure: boolean, opacity: number, penKitType: number, vpPerLevel: number) {
    this.kind = kind;
    this.name = name;
    this.group = group;
    this.levelMin = levelMin;
    this.levelMax = levelMax;
    this.levelDefault = levelDefault;
    this.pressure = pressure;
    this.opacity = opacity;
    this.penKitType = penKitType;
    this.vpPerLevel = vpPerLevel;
  }
}

/*
 * 校准依据（Pen Kit 实验页，全宽新画布，屏幕 2.5 px/vp，注入水平直线、压力 0.6，量线宽）：
 *   圆珠笔 笔宽 4 → 8 px（3.2 vp）→ 每档 0.8 vp（引擎圆珠笔等宽）；
 *   钢笔 笔宽 4 → 6 px（横竖一样）；引擎钢笔宽度 = 基础 ×(0.45 + 1.1 × 压力)，压力 0.6 时 ×1.11 → 基础 2.16 vp → 每档 0.54 vp；
 *   铅笔 笔宽 8 → 10 px；引擎铅笔 = 基础 ×(0.7 + 0.5 × 压力) = 基础 ×1.0 → 4 vp → 每档 0.5 vp；
 *   马克笔 笔宽 32 → 60 px（24 vp）→ 每档 0.75 vp；荧光笔 笔宽 32 → 85 px（34 vp）→ 每档 1.06 vp。
 * 引擎荧光笔另有最小宽度 10 vp 与 0.35 透明度（stub_engine.cpp drawStroke）。
 */
const SPECS: PenSpec[] = [
  new PenSpec(BrushKind.Ballpoint, '圆珠笔', PenGroup.Writing, 1, 10, 4, false, 1, 2, 0.8),
  new PenSpec(BrushKind.Fountain, '钢笔', PenGroup.Writing, 1, 10, 4, true, 1, 1, 0.54),
  new PenSpec(BrushKind.Pencil, '铅笔', PenGroup.Pencil, 1, 16, 8, true, 1, 3, 0.5),
  new PenSpec(BrushKind.Marker, '马克笔', PenGroup.Highlight, 4, 48, 32, false, 0.8, 4, 0.75),
  new PenSpec(BrushKind.Highlighter, '荧光笔', PenGroup.Highlight, 4, 48, 32, false, 1, 5, 1.06),
  // 新增（导图画布自研笔型，stub/brush.h）；Pen Kit 手写页没有这几种，按最接近的 PenType 画
  new PenSpec(BrushKind.Fineliner, '针管笔', PenGroup.Writing, 1, 10, 3, false, 1, 2, 0.4),
  new PenSpec(BrushKind.Brush, '毛笔', PenGroup.Writing, 1, 12, 5, false, 1, 1, 0.8),
  new PenSpec(BrushKind.Calligraphy, '书法笔', PenGroup.Writing, 2, 16, 7, false, 1, 1, 1.0)
];

export function penSpec(kind: BrushKind): PenSpec {
  for (const s of SPECS) {
    if (s.kind === kind) {
      return s;
    }
  }
  return SPECS[1];
}

/** 同组的笔（面板顶部的笔身切换） */
export function groupKinds(group: PenGroup): BrushKind[] {
  const out: BrushKind[] = [];
  for (const s of SPECS) {
    if (s.group === group) {
      out.push(s.kind);
    }
  }
  return out;
}

export function groupName(group: PenGroup): string {
  switch (group) {
    case PenGroup.Pencil:
      return '铅笔';
    case PenGroup.Highlight:
      return '荧光笔';
    default:
      return '书写笔';
  }
}

/** 工具条“常用粗细”三档（档位，物理像素） */
export function quickLevels(group: PenGroup): number[] {
  switch (group) {
    case PenGroup.Pencil:
      return [3, 8, 14];
    case PenGroup.Highlight:
      return [16, 32, 48];
    default:
      return [2, 4, 7];
  }
}

/**
 * 绘图选项卡的一排颜色：书写笔 8 色（墨黑、深灰、蓝、红、橙、黄、绿、紫）；8 个刚好与笔、粗细、压感排在一屏里。
 * 黑 / 灰 / 蓝 / 荧光黄 / 马克红与默认笔刷槽（PenDock.defaultPenSlots）同色，默认状态下色板里就能看到选中的那个。
 */
export const DRAW_COLORS: string[] = ['#2C2F36', '#5B6474', '#3B82F6', '#E84026', '#F7731E', '#F7CE00', '#64BB5C',
  '#8B5CF6'];
/**
 * 笔色 = design/Palette.ets 的 INK_COLORS（07 打磨清单 R4：笔色、卡片文字色、标签色同一套 9 色、同一顺序）。
 * 笔栏色点、属性面板颜色、套索改色都用它；荧光笔 / 马克笔也用这 9 个（透明度由笔型自己加）。
 */
export const PEN_PALETTE: string[] = INK_COLORS;

/** 荧光笔 / 马克笔的一排颜色（浅一些） */
export const DRAW_HIGHLIGHT_COLORS: string[] = ['#EAC54F', '#B8E6A8', '#A1E6F6', '#FFA9DC', '#F7D281', '#C9B8F5',
  '#F0586A', '#3B82F6'];

/** 预设色（取自同机华为笔记面板）；面板里显示“当前色 + 最近 5 色” */
export const WRITING_COLORS: string[] = ['#000000', '#E84026', '#F7CE00', '#64BB5C', '#46B2E3', '#5E5CE6'];
export const HIGHLIGHT_COLORS: string[] = ['#B8E6A8', '#FFA9DC', '#F7D281', '#F7E382', '#A1E6F6', '#C9B8F5'];

export function defaultRecent(group: PenGroup): string[] {
  return group === PenGroup.Highlight ? HIGHLIGHT_COLORS.slice(0, 5) : WRITING_COLORS.slice(0, 5);
}

/** 更多颜色（面板里的色块网格，6 列 × 4 行：深浅两档的常用色 + 灰阶） */
export const PALETTE: string[] = [
  '#000000', '#434343', '#7F7F7F', '#B7B7B7', '#D9D9D9', '#FFFFFF',
  '#E84026', '#F7731E', '#F7CE00', '#64BB5C', '#46B2E3', '#5E5CE6',
  '#A8261A', '#B85212', '#B89400', '#3D7E37', '#1F7AA6', '#3A38A8',
  '#F7A49A', '#F9C29E', '#F7E382', '#B8E6A8', '#A1E6F6', '#C9B8F5'
];

/** 档位 → 引擎宽度（vp） */
export function levelToWidth(level: number, spec: PenSpec): number {
  return Math.round(level * spec.vpPerLevel * 100) / 100;
}

export function widthToLevel(width: number, spec: PenSpec): number {
  const l: number = Math.round(width / spec.vpPerLevel);
  return Math.min(spec.levelMax, Math.max(spec.levelMin, l));
}

/** 笔刷槽的默认宽度（vp）= 该笔默认档位 */
export function defaultWidth(kind: BrushKind): number {
  return levelToWidth(penSpec(kind).levelDefault, penSpec(kind));
}

/** #RRGGBB + 不透明度 → 引擎颜色（不透明时 #RRGGBB，否则 #AARRGGBB） */
export function inkColor(hex: string, opacity: number): string {
  if (opacity >= 0.995 || hex.length !== 7) {
    return hex;
  }
  const a: number = Math.round(Math.min(1, Math.max(0, opacity)) * 255);
  const aa: string = a.toString(16).toUpperCase();
  return `#${aa.length < 2 ? '0' + aa : aa}${hex.substring(1)}`;
}
