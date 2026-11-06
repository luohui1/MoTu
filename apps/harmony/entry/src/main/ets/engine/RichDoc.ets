/*
 * 富文本笔记：段落类型、样式表、文档 JSON，以及与系统 RichEditor（RichEditorController）之间的读写。
 * 文档/04 2.5、06 B1 / B6。样式照华为笔记：正文 16 / 行高 1.6，H1 24 / H2 20 / H3 17，待办圆框，
 * 引用左竖线 + 灰字，代码等宽 + 浅灰底，分割线 1 px。
 *
 * 段落类型不在 RichEditor 之外另存一份（另存要跟着每次回车 / 删除 / 粘贴同步，容易错），而是由样式推出；
 * 我们只用下面这几种取值，彼此能区分：
 *   标题：字号 24 / 20 / 17（正文 16、代码 14）；代码：等宽字体族；
 *   列表 / 待办 / 已完成 / 引用：段首占位图 LeadingMarginPlaceholder（首行左侧画圆点 / 圆框 / 勾 / 竖线，
 *     其余行自动悬挂缩进），用占位宽度 26 / 30 / 32 / 18 区分；
 *   缩进：段落 leadingMargin 数值（每级 28）；分割线：一张固定文件名的图片（filesDir/rich/hr.png）。
 * 存盘格式是自有 JSON（notes/<id>/note.db.rich.json）：按段落存类型 + 文字段（粗 / 斜 / 下划线 / 删除线 / 颜色 / 高亮）
 *   + 图片段（公式存 LaTeX，图片存笔记目录里的文件名）。StyledString.toHtml 只作导出候选（B6 真机核对）。
 * 依据（对照 DevEco 6.0.1 SDK openharmony/ets/component/rich_editor.d.ts 核对）：
 *   RichEditorController.addTextSpan / addImageSpan / updateSpanStyle / updateParagraphStyle / getSpans / getParagraphs
 *   RichEditorParagraphStyle.leadingMargin: Dimension | LeadingMarginPlaceholder
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 */
import { image } from '@kit.ImageKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Log } from '../common/Log';
import { TEXT_COLORS, ColorChoice } from './TextStyles';

/** 段落类型 */
export class ParaKind {
  static readonly P: string = 'p';
  static readonly H1: string = 'h1';
  static readonly H2: string = 'h2';
  static readonly H3: string = 'h3';
  static readonly UL: string = 'ul';
  static readonly TODO: string = 'todo';
  static readonly DONE: string = 'done';
  static readonly QUOTE: string = 'quote';
  static readonly CODE: string = 'code';
  static readonly HR: string = 'hr';
}

/** 正文默认字号与行高（华为笔记：16 / 1.6） */
export const BODY_SIZE: number = 16;
export const BODY_LINE_H: number = 26;
/** 每级缩进 */
export const INDENT_STEP: number = 28;
/** 段首占位宽度（彼此不同，读回时据此认类型） */
const MW_UL: number = 26;
const MW_TODO: number = 30;
const MW_DONE: number = 32;
const MW_QUOTE: number = 18;
/** 待办 / 引用的字色（不在文字颜色表里，读回时不会被当成用户选的颜色） */
const QUOTE_COLOR: string = '#6B7280';
const DONE_COLOR: string = '#9AA0AA';
const CODE_BG: string = '#1F8A94A6';
const MONO: string = 'monospace';
/** 高亮色（半透明，深浅色底上都能看清字） */
export const HIGHLIGHTS: ColorChoice[] = [
  new ColorChoice('黄', '#66FFD60A'),
  new ColorChoice('绿', '#5534C759'),
  new ColorChoice('蓝', '#4D2F80ED'),
  new ColorChoice('粉', '#55FF6FA8'),
  new ColorChoice('紫', '#558E4EC6')
];

/** 一段文字或一张图（存盘用） */
export class RunJ {
  t: string = '';
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  c?: string;
  hl?: string;
  /** 图片：'f:<公式缓存键>' 或 'i:<笔记 images 目录里的文件名>' */
  img?: string;
  tex?: string;
  w?: number;
  h?: number;
}

/** 一个段落（存盘用） */
export class ParaJ {
  k: string = ParaKind.P;
  /** 对齐：0 左 1 中 2 右 */
  a?: number;
  /** 缩进级数 */
  ind?: number;
  runs: RunJ[] = [];
}

export class DocJ {
  v: number = 1;
  paras: ParaJ[] = [];
}

/** 光标 / 选区处的格式（富文本工具栏据此显示选中态） */
export class RichFmt {
  kind: string = ParaKind.P;
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  color: string = '';
  hl: string = '';
  align: number = 0;
  hasSel: boolean = false;
}

/** 一种段落类型的字样 */
export class KindStyle {
  size: number = BODY_SIZE;
  weight: number = 400;
  lineH: number = BODY_LINE_H;
  family: string = '';
  /** 空串 = 主题文字色 */
  color: string = '';
  strike: boolean = false;
  bg: string = '';

  constructor(size: number, weight: number, lineH: number) {
    this.size = size;
    this.weight = weight;
    this.lineH = lineH;
  }
}

export function kindStyle(k: string): KindStyle {
  if (k === ParaKind.H1) {
    return new KindStyle(24, 600, 34);
  }
  if (k === ParaKind.H2) {
    return new KindStyle(20, 600, 30);
  }
  if (k === ParaKind.H3) {
    return new KindStyle(17, 600, 27);
  }
  const s: KindStyle = new KindStyle(BODY_SIZE, 400, BODY_LINE_H);
  if (k === ParaKind.CODE) {
    s.size = 14;
    s.lineH = 22;
    s.family = MONO;
    s.bg = CODE_BG;
  } else if (k === ParaKind.QUOTE) {
    s.color = QUOTE_COLOR;
  } else if (k === ParaKind.DONE) {
    s.color = DONE_COLOR;
    s.strike = true;
  }
  return s;
}

export function isHeading(k: string): boolean {
  return k === ParaKind.H1 || k === ParaKind.H2 || k === ParaKind.H3;
}

/** 有段首记号（回车后新段落沿用）的类型 */
export function isListLike(k: string): boolean {
  return k === ParaKind.UL || k === ParaKind.TODO || k === ParaKind.DONE || k === ParaKind.QUOTE;
}

/** "#RRGGBB" / "#AARRGGBB" → 大写 8 位（不带 alpha 的补 FF），便于比较 */
function norm8(c: string): string {
  let h: string = c.trim().toUpperCase();
  if (h.startsWith('#')) {
    h = h.substring(1);
  }
  if (h.length === 6) {
    return `FF${h}`;
  }
  return h;
}

function colorStr(c: ResourceColor | undefined): string {
  if (c === undefined || c === null) {
    return '';
  }
  if (typeof c === 'string') {
    return c;
  }
  if (typeof c === 'number') {
    return `#${(c as number).toString(16).padStart(8, '0')}`;
  }
  return '';
}

/** 读回的字色 → 文字颜色表里的色（用户选的），不在表里 = 默认 */
function pickTextColor(c: ResourceColor | undefined): string {
  const n: string = norm8(colorStr(c));
  if (n.length === 0) {
    return '';
  }
  for (const t of TEXT_COLORS) {
    if (t.hex.length > 0 && norm8(t.hex) === n) {
      return t.hex;
    }
  }
  return '';
}

function pickHighlight(c: ResourceColor | undefined): string {
  const n: string = norm8(colorStr(c));
  if (n.length === 0) {
    return '';
  }
  for (const t of HIGHLIGHTS) {
    if (norm8(t.hex) === n) {
      return t.hex;
    }
  }
  return '';
}

/** 段首记号图：首行左侧的圆点 / 圆框 / 勾 / 竖线（ArkUI 离屏画布画一次，缓存 PixelMap） */
export class RichMarkers {
  private static cache: Map<string, image.PixelMap> = new Map<string, image.PixelMap>();

  static widthOf(k: string): number {
    if (k === ParaKind.UL) {
      return MW_UL;
    }
    if (k === ParaKind.TODO) {
      return MW_TODO;
    }
    if (k === ParaKind.DONE) {
      return MW_DONE;
    }
    if (k === ParaKind.QUOTE) {
      return MW_QUOTE;
    }
    return 0;
  }

  /** 由占位宽度（vp）认回类型 */
  static kindOfWidth(w: number): string {
    const cands: number[] = [MW_UL, MW_TODO, MW_DONE, MW_QUOTE];
    const kinds: string[] = [ParaKind.UL, ParaKind.TODO, ParaKind.DONE, ParaKind.QUOTE];
    let best: number = -1;
    let bestD: number = 1e9;
    for (let i = 0; i < cands.length; i++) {
      const d: number = Math.abs(cands[i] - w);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best >= 0 && bestD <= 1.5 ? kinds[best] : ParaKind.P;
  }

  static pixelMap(k: string): image.PixelMap | undefined {
    const hit: image.PixelMap | undefined = RichMarkers.cache.get(k);
    if (hit !== undefined) {
      return hit;
    }
    const w: number = RichMarkers.widthOf(k);
    if (w <= 0) {
      return undefined;
    }
    const h: number = BODY_LINE_H;
    try {
      const off: OffscreenCanvas = new OffscreenCanvas(w, h);
      const g: OffscreenCanvasRenderingContext2D = off.getContext('2d');
      g.clearRect(0, 0, w, h);
      const cy: number = h / 2;
      if (k === ParaKind.UL) {
        g.fillStyle = '#8A8F99';
        g.beginPath();
        g.arc(10, cy, 3, 0, Math.PI * 2);
        g.fill();
      } else if (k === ParaKind.TODO) {
        g.strokeStyle = '#A3A8B2';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(10, cy, 8, 0, Math.PI * 2);
        g.stroke();
      } else if (k === ParaKind.DONE) {
        g.fillStyle = '#2F80ED';
        g.beginPath();
        g.arc(10, cy, 9, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#FFFFFF';
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(5.8, cy + 0.2);
        g.lineTo(8.8, cy + 3.2);
        g.lineTo(14.2, cy - 3.2);
        g.stroke();
      } else if (k === ParaKind.QUOTE) {
        g.fillStyle = '#C9CED6';
        g.fillRect(2, 1, 3, h - 2);
      }
      const pm: image.PixelMap = g.getPixelMap(0, 0, w, h);
      RichMarkers.cache.set(k, pm);
      return pm;
    } catch (e) {
      Log.w(`段首记号生成失败 ${k} ${JSON.stringify(e)}`);
      return undefined;
    }
  }
}

/** 富文本用到的文件：分割线图、笔记里的图片 */
export class RichFiles {
  /** filesDir/rich */
  static richDir: string = '';

  static init(filesDir: string): void {
    RichFiles.richDir = `${filesDir}/rich`;
    try {
      if (!fs.accessSync(RichFiles.richDir)) {
        fs.mkdirSync(RichFiles.richDir, true);
      }
    } catch (e) {
      Log.w(`富文本目录创建失败 ${JSON.stringify(e)}`);
    }
  }

  static hrPath(): string {
    return `${RichFiles.richDir}/hr.png`;
  }

  static uriOf(path: string): string {
    try {
      return fileUri.getUriFromPath(path);
    } catch (e) {
      Log.w(`取文件 URI 失败 ${path} ${JSON.stringify(e)}`);
      return '';
    }
  }

  /** 分割线图（1200×24 vp 的透明图，中间一条 1 px 浅灰线；显示时按内容宽缩放）。不存在就画一张存下 */
  static async ensureHr(): Promise<string> {
    const p: string = RichFiles.hrPath();
    try {
      if (RichFiles.richDir.length > 0 && fs.accessSync(p)) {
        return RichFiles.uriOf(p);
      }
      const w: number = 1200;
      const h: number = 24;
      const off: OffscreenCanvas = new OffscreenCanvas(w, h);
      const g: OffscreenCanvasRenderingContext2D = off.getContext('2d');
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#D5D9DF';
      g.fillRect(0, h / 2 - 0.5, w, 1);
      const pm: image.PixelMap = g.getPixelMap(0, 0, w, h);
      const packer: image.ImagePacker = image.createImagePacker();
      const buf: ArrayBuffer = await packer.packToData(pm, { format: 'image/png', quality: 100 });
      packer.release();
      pm.release();
      const f: fs.File = fs.openSync(p, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, buf);
      fs.closeSync(f);
      return RichFiles.uriOf(p);
    } catch (e) {
      Log.w(`分割线图生成失败 ${JSON.stringify(e)}`);
      return '';
    }
  }

  static baseName(uri: string): string {
    const q: number = uri.indexOf('?');
    const s: string = q >= 0 ? uri.substring(0, q) : uri;
    const i: number = s.lastIndexOf('/');
    return i >= 0 ? s.substring(i + 1) : s;
  }
}

/** 读写时需要的外部信息 */
export class RichCtx {
  /** 内容区宽（vp），分割线、图片按它缩放 */
  contentW: number = 600;
  /** 笔记 images 目录（绝对路径） */
  imagesDir: string = '';
  /** 公式缓存键 → LaTeX */
  texByKey: Map<string, string> = new Map<string, string>();
  /** 公式缓存键 → 文件 URI */
  formulaUri: (key: string) => string = (key: string) => '';
  hrUri: string = '';
  /** px → vp（读回占位宽度可能是 px） */
  px2vp: (v: number) => number = (v: number) => v;
  /** 图片段被点（公式：重新编辑；图片：查看） */
  onImageTap: (img: string) => void = (img: string) => {
  };
}

/** 一个段落的位置与类型 */
export class ParaInfo {
  s: number = 0;
  e: number = 0;
  kind: string = ParaKind.P;
  ind: number = 0;
  align: number = 0;
}

class Piece {
  s: number = 0;
  e: number = 0;
  text?: string;
  style?: RichEditorTextStyleResult;
  img?: string;
  w: number = 0;
  h: number = 0;
}

/** 段落样式里的段首占位 → 类型（不是占位 / 认不出 → P） */
function markerKind(st: RichEditorParagraphStyle | undefined, px2vp: (v: number) => number): string {
  if (st === undefined || st.leadingMargin === undefined || st.leadingMargin === null) {
    return ParaKind.P;
  }
  if (typeof st.leadingMargin !== 'object') {
    return ParaKind.P;
  }
  const ph: LeadingMarginPlaceholder = st.leadingMargin as LeadingMarginPlaceholder;
  if (ph.size === undefined || ph.size === null || ph.size.length < 1) {
    return ParaKind.P;
  }
  let w: number = dimToNum(ph.size[0]);
  if (w > 40) {
    w = px2vp(w);  // 回来的是 px
  }
  return RichMarkers.kindOfWidth(w);
}

/** 段落样式里的数值缩进（vp） */
function indentOf(st: RichEditorParagraphStyle | undefined, px2vp: (v: number) => number): number {
  if (st === undefined || st.leadingMargin === undefined || st.leadingMargin === null) {
    return 0;
  }
  if (typeof st.leadingMargin === 'object') {
    return 0;
  }
  let w: number = dimToNum(st.leadingMargin as Dimension);
  if (typeof st.leadingMargin === 'string' && (st.leadingMargin as string).endsWith('px') &&
    !(st.leadingMargin as string).endsWith('vp')) {
    w = px2vp(w);
  }
  return Math.max(0, Math.round(w / INDENT_STEP));
}

function dimToNum(d: Dimension): number {
  if (typeof d === 'number') {
    return d as number;
  }
  if (typeof d === 'string') {
    const n: number = parseFloat(d as string);
    return isNaN(n) ? 0 : n;
  }
  return 0;
}

function alignOf(st: RichEditorParagraphStyle | undefined): number {
  if (st === undefined || st.textAlign === undefined) {
    return 0;
  }
  if (st.textAlign === TextAlign.Center) {
    return 1;
  }
  if (st.textAlign === TextAlign.End) {
    return 2;
  }
  return 0;
}

function textAlignOf(a: number | undefined): TextAlign {
  return a === 1 ? TextAlign.Center : (a === 2 ? TextAlign.End : TextAlign.Start);
}

/** 字号 → 标题类型 */
function headingOfSize(size: number): string {
  if (Math.abs(size - 24) < 0.6) {
    return ParaKind.H1;
  }
  if (Math.abs(size - 20) < 0.6) {
    return ParaKind.H2;
  }
  if (Math.abs(size - 17) < 0.6) {
    return ParaKind.H3;
  }
  return ParaKind.P;
}

export class RichIO {
  /**
   * getSpans 的安全版：真机上编辑器状态切换时（如刚改完样式、选区在末尾）会返回 undefined 而不是空数组，
   * 直接 for..of 会抛 TypeError 闪退（2026-11-06 真机 jscrash）。一律返回数组。
   */
  static spans(ctl: RichEditorController, range?: RichEditorRange): Array<RichEditorImageSpanResult | RichEditorTextSpanResult> {
    try {
      const r: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> | undefined =
        range === undefined ? ctl.getSpans() : ctl.getSpans(range);
      return Array.isArray(r) ? r : [];
    } catch (e) {
      Log.w(`取文字段失败 ${JSON.stringify(e)}`);
      return [];
    }
  }

  /**
   * 全部段落。真机核对（2026-11-06，API 21）：getParagraphs() 不传参、或传空范围 {c, c} 都返回 undefined；
   * {start: 0, end: -1} 返回全部段落；段落范围是 [起, 止)，段末的换行符算在本段里（"ab\ncd" → [0,3] [3,5]）。
   * 所以一律取全部段落，再自己挑与范围相交的那几段。
   */
  static paras(ctl: RichEditorController): RichEditorParagraphResult[] {
    try {
      const r: RichEditorParagraphResult[] | undefined = ctl.getParagraphs({ start: 0, end: -1 });
      return Array.isArray(r) ? r : [];
    } catch (e) {
      Log.w(`取段落失败 ${JSON.stringify(e)}`);
      return [];
    }
  }

  /** 与 [start, end) 相交的段落；start === end（光标）时取光标所在段 */
  static parasAt(ctl: RichEditorController, start: number, end: number): RichEditorParagraphResult[] {
    const all: RichEditorParagraphResult[] = RichIO.paras(ctl);
    const out: RichEditorParagraphResult[] = [];
    for (let i = 0; i < all.length; i++) {
      const pr: RichEditorParagraphResult = all[i];
      if (pr === undefined || pr.range === undefined) {
        continue;
      }
      const s: number = pr.range[0];
      const e: number = pr.range[1];
      const last: boolean = i === all.length - 1;
      if (end > start) {
        if (s < end && (e > start || (last && e === start))) {
          out.push(pr);
        }
      } else if ((start >= s && start < e) || (last && start === e)) {
        out.push(pr);
        break;
      }
    }
    return out;
  }

  /** 把编辑器内容读成文档 JSON */
  static read(ctl: RichEditorController, ctx: RichCtx): DocJ {
    const doc: DocJ = new DocJ();
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = RichIO.spans(ctl);
    const paras: RichEditorParagraphResult[] = RichIO.paras(ctl);
    const pieces: Piece[] = [];
    for (const sp of spans) {
      if (sp === undefined || sp.spanPosition === undefined || sp.spanPosition.spanRange === undefined) {
        continue;
      }
      const ts: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      const p: Piece = new Piece();
      p.s = sp.spanPosition.spanRange[0];
      p.e = sp.spanPosition.spanRange[1];
      if (typeof ts.value === 'string' && ts.symbolSpanStyle === undefined) {
        p.text = ts.value;
        p.style = ts.textStyle;
      } else {
        const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
        const uri: string = typeof im.valueResourceStr === 'string' ? im.valueResourceStr as string : '';
        p.img = RichIO.imgIdOf(uri);
        if (im.imageStyle !== undefined && im.imageStyle.size !== undefined) {
          p.w = ctx.px2vp(im.imageStyle.size[0]);
          p.h = ctx.px2vp(im.imageStyle.size[1]);
        }
      }
      pieces.push(p);
    }
    for (const pr of paras) {
      if (pr === undefined || pr.range === undefined) {
        continue;
      }
      const ps: number = pr.range[0];
      const pe: number = pr.range[1];
      const pj: ParaJ = new ParaJ();
      let kind: string = markerKind(pr.style, ctx.px2vp);
      const ind: number = indentOf(pr.style, ctx.px2vp);
      const align: number = alignOf(pr.style);
      if (ind > 0) {
        pj.ind = ind;
      }
      if (align > 0) {
        pj.a = align;
      }
      let firstStyle: RichEditorTextStyleResult | undefined = undefined;
      for (const p of pieces) {
        if (p.e <= ps || p.s >= pe + 1) {
          continue;
        }
        if (p.img !== undefined) {
          if (p.s < ps || p.s >= pe) {  // 段落范围是 [起, 止)，止处的图片属于下一段
            continue;
          }
          if (p.img === 'hr') {
            kind = ParaKind.HR;
            continue;
          }
          const r: RunJ = new RunJ();
          r.img = p.img;
          if (p.img.startsWith('f:')) {
            r.tex = ctx.texByKey.get(p.img.substring(2)) ?? '';
          }
          r.w = Math.round(p.w * 10) / 10;
          r.h = Math.round(p.h * 10) / 10;
          pj.runs.push(r);
          continue;
        }
        const a: number = Math.max(ps, p.s);
        const b: number = Math.min(pe, p.e);
        if (b <= a || p.text === undefined) {
          continue;
        }
        const txt: string = p.text.substring(a - p.s, b - p.s).replace(new RegExp('\n', 'g'), '');
        if (txt.length === 0) {
          continue;
        }
        if (firstStyle === undefined) {
          firstStyle = p.style;
        }
        pj.runs.push(RichIO.runOf(txt, p.style, kind));
      }
      if (kind === ParaKind.P && firstStyle !== undefined) {
        kind = headingOfSize(firstStyle.fontSize);
        if (kind === ParaKind.P && (firstStyle.fontFamily ?? '').indexOf(MONO) >= 0) {
          kind = ParaKind.CODE;
        }
      }
      pj.k = kind;
      if (isHeading(kind) || kind === ParaKind.CODE || kind === ParaKind.DONE) {
        // 这些类型的字重 / 删除线是类型自带的，不算用户格式
        for (const r of pj.runs) {
          if (isHeading(kind)) {
            r.b = undefined;
          }
          if (kind === ParaKind.DONE) {
            r.s = undefined;
          }
        }
      }
      doc.paras.push(pj);
    }
    return doc;
  }

  static runOf(txt: string, st: RichEditorTextStyleResult | undefined, kind: string): RunJ {
    const r: RunJ = new RunJ();
    r.t = txt;
    if (st === undefined) {
      return r;
    }
    if (st.fontWeight >= 600 || st.fontWeight === FontWeight.Bold || st.fontWeight === FontWeight.Bolder) {
      r.b = true;
    }
    if (st.fontStyle === FontStyle.Italic) {
      r.i = true;
    }
    if (st.decoration !== undefined) {
      if (st.decoration.type === TextDecorationType.Underline) {
        r.u = true;
      } else if (st.decoration.type === TextDecorationType.LineThrough) {
        r.s = true;
      }
    }
    const c: string = pickTextColor(st.fontColor);
    if (c.length > 0) {
      r.c = c;
    }
    // 文字底色（高亮）是 API 18 起的字段；工程兼容到 API 12，低版本上不读
    if (deviceInfo.sdkApiVersion >= 18) {
      if (kind !== ParaKind.CODE && st.textBackgroundStyle !== undefined) {
        const hl: string = pickHighlight(st.textBackgroundStyle.color);
        if (hl.length > 0) {
          r.hl = hl;
        }
      }
    }
    return r;
  }

  /** 图片 URI → 'hr' / 'f:<key>' / 'i:<文件名>' / ''（认不出） */
  static imgIdOf(uri: string): string {
    if (uri.length === 0) {
      return '';
    }
    const name: string = RichFiles.baseName(uri);
    if (uri.indexOf('/rich/') >= 0 && name === 'hr.png') {
      return 'hr';
    }
    if (uri.indexOf('/formula/') >= 0 && name.endsWith('.png')) {
      return `f:${name.substring(0, name.length - 4)}`;
    }
    if (uri.indexOf('/images/') >= 0) {
      return `i:${name}`;
    }
    return '';
  }

  /** 一段文字的编辑器字样（类型字样 + 用户格式） */
  static textStyleOf(kind: string, r: RunJ | undefined, defaultColor: ResourceColor): RichEditorTextStyle {
    const ks: KindStyle = kindStyle(kind);
    const bold: boolean = ks.weight >= 600 || (r !== undefined && r.b === true);
    let deco: TextDecorationType = TextDecorationType.None;
    if (ks.strike || (r !== undefined && r.s === true)) {
      deco = TextDecorationType.LineThrough;
    } else if (r !== undefined && r.u === true) {
      deco = TextDecorationType.Underline;
    }
    const color: ResourceColor = r !== undefined && r.c !== undefined && r.c.length > 0 ? r.c :
      (ks.color.length > 0 ? ks.color : defaultColor);
    const st: RichEditorTextStyle = {
      fontSize: ks.size,
      fontWeight: bold ? 600 : 400,
      fontStyle: r !== undefined && r.i === true ? FontStyle.Italic : FontStyle.Normal,
      fontColor: color,
      fontFamily: ks.family.length > 0 ? ks.family : 'HarmonyOS Sans',
      lineHeight: ks.lineH,
      decoration: { type: deco, color: color }
    };
    const bg: string = ks.bg.length > 0 ? ks.bg : (r !== undefined && r.hl !== undefined ? r.hl : '');
    if (deviceInfo.sdkApiVersion >= 18) {
      st.textBackgroundStyle = { color: bg.length > 0 ? bg : Color.Transparent, radius: 3 };
    }
    return st;
  }

  /** 段落样式（段首记号 / 缩进 / 对齐） */
  static paraStyleOf(kind: string, ind: number, align: number): RichEditorParagraphStyle {
    const mw: number = RichMarkers.widthOf(kind);
    const pm: image.PixelMap | undefined = mw > 0 ? RichMarkers.pixelMap(kind) : undefined;
    const st: RichEditorParagraphStyle = { textAlign: textAlignOf(align) };
    if (pm !== undefined) {
      st.leadingMargin = { pixelMap: pm, size: [mw, BODY_LINE_H] };
    } else {
      st.leadingMargin = ind > 0 ? ind * INDENT_STEP : 0;
    }
    return st;
  }

  /** 清空编辑器后按文档 JSON 重建 */
  static write(ctl: RichEditorController, doc: DocJ, ctx: RichCtx, defaultColor: ResourceColor): void {
    try {
      ctl.deleteSpans();
    } catch (e) {
      Log.w(`清空富文本失败 ${JSON.stringify(e)}`);
    }
    let pos: number = 0;
    const ranges: number[] = [];
    for (let pi = 0; pi < doc.paras.length; pi++) {
      const p: ParaJ = doc.paras[pi];
      const start: number = pos;
      if (p.k === ParaKind.HR) {
        if (ctx.hrUri.length > 0) {
          ctl.addImageSpan(ctx.hrUri, {
            imageStyle: { size: [ctx.contentW, 24], objectFit: ImageFit.Fill, verticalAlign: ImageSpanAlignment.CENTER }
          });
          pos += 1;
        }
      } else {
        for (const r of p.runs) {
          if (r.img !== undefined) {
            if (RichIO.addImage(ctl, r, ctx, -1)) {
              pos += 1;
            }
          } else if (r.t.length > 0) {
            ctl.addTextSpan(r.t, { style: RichIO.textStyleOf(p.k, r, defaultColor) });
            pos += r.t.length;
          }
        }
      }
      if (pi < doc.paras.length - 1) {
        ctl.addTextSpan('\n', { style: RichIO.textStyleOf(p.k, undefined, defaultColor) });
        pos += 1;
      }
      ranges.push(start);
      ranges.push(pos);
    }
    for (let pi = 0; pi < doc.paras.length; pi++) {
      const p: ParaJ = doc.paras[pi];
      if (p.k === ParaKind.P && (p.ind ?? 0) === 0 && (p.a ?? 0) === 0) {
        continue;
      }
      try {
        ctl.updateParagraphStyle({
          start: ranges[pi * 2], end: Math.max(ranges[pi * 2] + 1, ranges[pi * 2 + 1]),
          style: RichIO.paraStyleOf(p.k, p.ind ?? 0, p.a ?? 0)
        });
      } catch (e) {
        Log.w(`段落样式失败 ${pi} ${JSON.stringify(e)}`);
      }
    }
    const last: ParaJ | undefined = doc.paras.length > 0 ? doc.paras[doc.paras.length - 1] : undefined;
    ctl.setTypingStyle(RichIO.textStyleOf(last !== undefined ? last.k : ParaKind.P, undefined, defaultColor));
  }

  /** 加一张图片段（offset < 0 = 追加到末尾）；成功返回 true */
  static addImage(ctl: RichEditorController, r: RunJ, ctx: RichCtx, offset: number): boolean {
    const id: string = r.img ?? '';
    let uri: string = '';
    let radius: number = 0;
    let align: ImageSpanAlignment = ImageSpanAlignment.CENTER;
    if (id.startsWith('f:')) {
      const key: string = id.substring(2);
      uri = ctx.formulaUri(key);
      if (r.tex !== undefined && r.tex.length > 0) {
        ctx.texByKey.set(key, r.tex);
      }
    } else if (id.startsWith('i:') && ctx.imagesDir.length > 0) {
      uri = RichFiles.uriOf(`${ctx.imagesDir}/${id.substring(2)}`);
      radius = 8;
      align = ImageSpanAlignment.BOTTOM;
    }
    if (uri.length === 0) {
      return false;
    }
    let w: number = r.w ?? 0;
    let h: number = r.h ?? 0;
    if (id.startsWith('i:') && w > ctx.contentW && w > 0) {
      h = h * ctx.contentW / w;
      w = ctx.contentW;
    }
    const formulaMargin: Margin = { left: 2, right: 2 };
    const layout: RichEditorLayoutStyle = { borderRadius: radius };
    if (id.startsWith('f:')) {
      layout.margin = formulaMargin;
    }
    const opts: RichEditorImageSpanOptions = {
      imageStyle: {
        size: [Math.max(1, w), Math.max(1, h)],
        objectFit: ImageFit.Contain,
        verticalAlign: align,
        layoutStyle: layout
      },
      gesture: {
        onClick: () => ctx.onImageTap(id)
      }
    };
    if (offset >= 0) {
      opts.offset = offset;
    }
    try {
      ctl.addImageSpan(uri, opts);
      return true;
    } catch (e) {
      Log.w(`加图片段失败 ${id} ${JSON.stringify(e)}`);
      return false;
    }
  }

  /** 位置 pos 前一个字是不是换行符 */
  private static newlineBefore(ctl: RichEditorController, pos: number): boolean {
    if (pos <= 0) {
      return false;
    }
    for (const sp of RichIO.spans(ctl, { start: pos - 1, end: pos })) {
      const ts: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (typeof ts.value === 'string' && sp.spanPosition !== undefined) {
        const i: number = pos - 1 - sp.spanPosition.spanRange[0];
        if (i >= 0 && i < ts.value.length) {
          return ts.value.charAt(i) === '\n';
        }
      }
    }
    return false;
  }

  /**
   * 范围内各段落：起止、类型、缩进、对齐（工具栏显示选中态、改段落类型用）。
   * 真机核对：文末空段落（最后按了回车、还没打字）getParagraphs 不返回。光标在那里时补一个空段落 [c, c]，
   * 类型沿用上一段的列表 / 待办 / 引用 / 代码（RichEditor 回车时段落样式会带到新段落），否则是正文。
   */
  static infos(ctl: RichEditorController, ctx: RichCtx, start: number, end: number): ParaInfo[] {
    const all: RichEditorParagraphResult[] = RichIO.paras(ctl);
    if (end <= start) {
      const lastPr: RichEditorParagraphResult | undefined = all.length > 0 ? all[all.length - 1] : undefined;
      const tailEnd: number = lastPr !== undefined && lastPr.range !== undefined ? lastPr.range[1] : 0;
      if (lastPr === undefined || (start >= tailEnd && RichIO.newlineBefore(ctl, start))) {
        const ph: ParaInfo = new ParaInfo();
        ph.s = start;
        ph.e = start;
        if (lastPr !== undefined) {
          const prev: ParaInfo = RichIO.infoOf(ctl, ctx, lastPr);
          if (isListLike(prev.kind) || prev.kind === ParaKind.CODE) {
            ph.kind = prev.kind === ParaKind.DONE ? ParaKind.TODO : prev.kind;
          }
          ph.ind = prev.ind;
          ph.align = prev.align;
        }
        return [ph];
      }
    }
    const out: ParaInfo[] = [];
    const paras: RichEditorParagraphResult[] = RichIO.parasAt(ctl, start, Math.max(start, end));
    for (const pr of paras) {
      if (pr === undefined || pr.range === undefined) {
        continue;
      }
      out.push(RichIO.infoOf(ctl, ctx, pr));
    }
    return out;
  }

  private static infoOf(ctl: RichEditorController, ctx: RichCtx, pr: RichEditorParagraphResult): ParaInfo {
    {
      const pi: ParaInfo = new ParaInfo();
      pi.s = pr.range[0];
      pi.e = pr.range[1];
      pi.ind = indentOf(pr.style, ctx.px2vp);
      pi.align = alignOf(pr.style);
      let kind: string = markerKind(pr.style, ctx.px2vp);
      if (kind === ParaKind.P) {
        const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> =
          RichIO.spans(ctl, { start: pi.s, end: Math.max(pi.s + 1, pi.e) });
        for (const sp of spans) {
          const ts: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
          if (typeof ts.value === 'string' && ts.symbolSpanStyle === undefined) {
            if (ts.value.replace(new RegExp('\n', 'g'), '').length === 0 && spans.length > 1) {
              continue;
            }
            kind = ts.textStyle !== undefined ? headingOfSize(ts.textStyle.fontSize) : ParaKind.P;
            if (kind === ParaKind.P && ts.textStyle !== undefined && (ts.textStyle.fontFamily ?? '').indexOf(MONO) >= 0) {
              kind = ParaKind.CODE;
            }
            break;
          } else {
            const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
            const uri: string = typeof im.valueResourceStr === 'string' ? im.valueResourceStr as string : '';
            if (RichIO.imgIdOf(uri) === 'hr') {
              kind = ParaKind.HR;
              break;
            }
          }
        }
      }
      pi.kind = kind;
      return pi;
    }
  }

  /**
   * 段落类型 prev → next 时要改的字样：只改与类型有关的字段，用户加的粗体 / 颜色 / 高亮尽量保留
   * （标题 ↔ 正文改字号字重；引用 / 已完成改字色；已完成加删除线；代码改字体和底色）。
   */
  static kindDelta(prev: string, next: string, defaultColor: ResourceColor): RichEditorTextStyle {
    const ks: KindStyle = kindStyle(next);
    const st: RichEditorTextStyle = {
      fontSize: ks.size,
      lineHeight: ks.lineH,
      fontFamily: ks.family.length > 0 ? ks.family : 'HarmonyOS Sans'
    };
    if (isHeading(next) || isHeading(prev)) {
      st.fontWeight = ks.weight;
    }
    const colorKinds: boolean = next === ParaKind.QUOTE || next === ParaKind.DONE || prev === ParaKind.QUOTE ||
      prev === ParaKind.DONE;
    if (colorKinds) {
      st.fontColor = ks.color.length > 0 ? ks.color : defaultColor;
    }
    if (next === ParaKind.DONE || prev === ParaKind.DONE) {
      st.decoration = { type: ks.strike ? TextDecorationType.LineThrough : TextDecorationType.None };
    }
    if (deviceInfo.sdkApiVersion >= 18) {
      if (next === ParaKind.CODE || prev === ParaKind.CODE) {
        st.textBackgroundStyle = { color: ks.bg.length > 0 ? ks.bg : Color.Transparent, radius: 3 };
      }
    }
    return st;
  }

  /** 文档的纯文字（字数统计 / 搜索索引用） */
  static plainText(doc: DocJ): string {
    const lines: string[] = [];
    for (const p of doc.paras) {
      let s: string = '';
      for (const r of p.runs) {
        s += r.img !== undefined ? (r.tex !== undefined ? ` ${r.tex} ` : '') : r.t;
      }
      lines.push(s);
    }
    return lines.join('\n');
  }
}
