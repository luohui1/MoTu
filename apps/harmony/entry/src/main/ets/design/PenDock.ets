/*
 * 笔刷数据（笔刷种类、笔槽、工具编号、调色板）。
 * 原来这里还有自写的笔刷盘组件 PenDock，2026-11-05 第二轮 E1 下线：手写页用 Pen Kit 自带工具栏，
 * 导图 / 画布页用 design/InkToolbar.ets；这里只保留 InkToolbar / AppModel / AppController 共用的数据类型。
 */

/** 笔刷种类（与命令协议 set_brush 的 brush 对应：fountain → pen） */
export enum BrushKind {
  Fountain = 'fountain',
  Ballpoint = 'ballpoint',
  Pencil = 'pencil',
  Highlighter = 'highlighter',
  /** 马克笔：等宽、半透明（Pen Kit PenType.MARKER）；半透明在颜色里 */
  Marker = 'marker',
  /** 针管笔：等宽、细（画线、图表） */
  Fineliner = 'fineliner',
  /** 毛笔：压感强、越快越细、起笔渐粗（stub/brush.h） */
  Brush = 'brush',
  /** 书法平头笔：笔尖 45°，随笔迹方向变宽 */
  Calligraphy = 'calligraphy',
  Eraser = 'eraser',
  Lasso = 'lasso'
}

export class PenSlot {
  kind: BrushKind;
  /** 墨水色（#RRGGBB，直接下发引擎；不随深浅色变化） */
  color: string;
  /** 基础宽度（vp） */
  width: number;
  /** 压感（钢笔 / 铅笔） */
  pressure: boolean;
  /** 不透明度 0.1–1（华为笔记面板的“不透明度”） */
  opacity: number;
  /** 最近用过的 5 个颜色（面板颜色行“当前色 + 最近色”，不含当前色时由面板补齐），空数组 = 用默认预设 */
  recent: string[];

  constructor(kind: BrushKind, color: string, width: number, pressure: boolean = true, opacity: number = 1,
    recent: string[] = []) {
    this.kind = kind;
    this.color = color;
    this.width = width;
    this.pressure = pressure;
    this.opacity = opacity;
    this.recent = recent;
  }
}

/** 复制一个笔刷槽（改字段后整体替换数组元素，才会触发界面刷新；不用类方法：@Prop 深拷贝后方法不一定还在） */
export function cloneSlot(old: PenSlot): PenSlot {
  return new PenSlot(old.kind, old.color, old.width, old.pressure, old.opacity, old.recent.slice());
}

/**
 * 默认 4 个笔刷：钢笔黑、圆珠笔蓝、铅笔灰、荧光笔黄。
 * 宽度 = Pen Kit 默认笔宽（钢笔 / 圆珠笔 4、铅笔 8、荧光笔 32）按 PenCatalog 校准后的引擎宽度，与手写页同档位画出来一样粗
 * （这里不 import PenCatalog，避免循环引用；改校准时两处一起改）。
 */
export function defaultPenSlots(): PenSlot[] {
  // 前 4 个与原来一样（手写页 Pen Kit 只用前 4 个）；后面是新增的针管笔 / 毛笔 / 书法笔 / 马克笔
  return [
    new PenSlot(BrushKind.Fountain, '#2C2F36', 2.16),
    new PenSlot(BrushKind.Ballpoint, '#3B82F6', 3.2, false),
    new PenSlot(BrushKind.Pencil, '#5B6474', 4.0),
    new PenSlot(BrushKind.Highlighter, '#EAC54F', 34, false),
    new PenSlot(BrushKind.Fineliner, '#2C2F36', 1.2, false),
    new PenSlot(BrushKind.Brush, '#2C2F36', 4.0),
    new PenSlot(BrushKind.Calligraphy, '#2C2F36', 7.0),
    new PenSlot(BrushKind.Marker, '#F0586A', 12, false, 0.8)
  ];
}

/** 颜色点：墨黑 + 设计规范语义色里的 4 个常用墨水色 */
export const INK_COLORS: string[] = ['#2C2F36', '#3B82F6', '#F0586A', '#2DB47C', '#EAC54F'];
/** 配置面板里的完整色板（语义色 8 个 + 墨黑） */
export const INK_PALETTE: string[] = ['#2C2F36', '#F0586A', '#F59E0B', '#EAC54F', '#2DB47C', '#14B8A6', '#3B82F6',
  '#8B5CF6', '#EC4899'];

/** 工具索引：0–7 笔刷槽（笔刷扩到 8 种后改号，只按名字引用，不存盘），20 橡皮，21 套索 */
export const TOOL_ERASER: number = 20;
export const TOOL_LASSO: number = 21;
/** 浏览：笔 / 鼠标点选、拖动节点，不写字（导图默认） */
export const TOOL_HAND: number = 22;
/** 导图"选择"：笔 / 鼠标点选、拖卡片、空白处框选，不写字 */
export const TOOL_SELECT: number = 23;

export function toolIcon(kind: BrushKind): string {
  switch (kind) {
    case BrushKind.Fountain:
      return 'pen-tool';
    case BrushKind.Ballpoint:
      return 'pen';
    case BrushKind.Pencil:
      return 'pencil';
    case BrushKind.Highlighter:
    case BrushKind.Marker:
      return 'highlighter';
    case BrushKind.Eraser:
      return 'eraser';
    default:
      return 'lasso-dashed';
  }
}

export function toolLabel(kind: BrushKind): string {
  switch (kind) {
    case BrushKind.Fountain:
      return '钢笔';
    case BrushKind.Ballpoint:
      return '圆珠笔';
    case BrushKind.Pencil:
      return '铅笔';
    case BrushKind.Highlighter:
      return '荧光笔';
    case BrushKind.Marker:
      return '马克笔';
    case BrushKind.Eraser:
      return '橡皮';
    default:
      return '套索';
  }
}
