/*
 * 笔记模板（素材/笔记模板，motu.note-template/1，见该目录 SCHEMA.md）→ 富文本文档 JSON（RichDoc.DocJ）。文档/06 B7。
 *   模板在构建时同步进 rawfile/motu-assets/笔记模板/，启动时由 AssetsInstaller 拷到沙盒 assetsRoot。
 * 块的对应（RichEditor 没有表格 / 标注块，按笔记里最常见的用法折成段落）：
 *   heading → 标题 1–3；paragraph → 正文（行内 **粗** *斜* ==高亮== `码` $公式$）；list → 列表（有序的保留“1. ”编号，嵌套拉平）；
 *   todo → 待办 / 已完成；quote → 引用（cite 另起一行“—— 出处”）；math → 居中公式；
 *   table → 全空的表：每列一个粗体小标题 + 每行一个空列表项（填空用）；有内容的表：表头一行粗体 + 每行一个列表项，单元格用“ — ”连；
 *   callout → 引用段（粗体标题 + 正文，子块照常转换）；ink / canvas → 一行提示 + 几行空白（手写在“手写”模式里写）。
 * 占位符在创建时展开：{{title}} {{date}} {{date±Nd/w/m}} {{date:格式}} {{time}} {{time:格式}} {{weekday}} {{week}}
 *   {{ask:标签|默认值}}（取默认值）{{cursor}}（去掉）；未知的原样保留。
 */
import { fileIo as fs } from '@kit.CoreFileKit';
import { Log } from '../common/Log';
import { FormulaImage, FormulaService } from './FormulaService';
import { DocJ, ParaJ, ParaKind, RunJ } from './RichDoc';

const DIR: string = '笔记模板';
/** 公式图相对卡片的放大倍数，与 RichNoteView 一致 */
const FORMULA_SCALE: number = 1.15;

export class TemplateInfo {
  id: string = '';
  name: string = '';
  category: string = '';
  description: string = '';
  icon: string = '';
  file: string = '';
}

class TemplateIndex {
  templates: TemplateInfo[] = [];
}

class TItem {
  text?: string;
  checked?: boolean;
  children?: TItem[];
}

class TBlock {
  type: string = '';
  level?: number;
  text?: string;
  style?: string;
  items?: TItem[];
  cite?: string;
  header?: string[];
  rows?: string[][];
  latex?: string;
  hint?: string;
  height?: number;
  kind?: string;
  title?: string;
  children?: TBlock[];
}

class TemplateFile {
  id: string = '';
  name: string = '';
  title?: string;
  blocks: TBlock[] = [];
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

const WEEKDAYS: string[] = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** Moment 风格的少量格式：YYYY MM M DD D HH mm */
function fmtDate(d: Date, f: string): string {
  return f.replace('YYYY', `${d.getFullYear()}`)
    .replace('MM', pad2(d.getMonth() + 1))
    .replace('DD', pad2(d.getDate()))
    .replace('HH', pad2(d.getHours()))
    .replace('mm', pad2(d.getMinutes()))
    .replace('M', `${d.getMonth() + 1}`)
    .replace('D', `${d.getDate()}`);
}

function isoWeek(d: Date): number {
  const t: Date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day: number = (t.getDay() + 6) % 7;
  t.setDate(t.getDate() - day + 3);
  const first: Date = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((t.getTime() - first.getTime()) / 86400000 - 3 + ((first.getDay() + 6) % 7)) / 7);
}

export class RichTemplates {
  /** 模板列表（按 index.json 顺序）；目录不存在返回空 */
  static list(assetsRoot: string): TemplateInfo[] {
    if (assetsRoot.length === 0) {
      return [];
    }
    const p: string = `${assetsRoot}/${DIR}/index.json`;
    try {
      if (!fs.accessSync(p)) {
        return [];
      }
      const idx: TemplateIndex = JSON.parse(fs.readTextSync(p)) as TemplateIndex;
      return idx.templates ?? [];
    } catch (e) {
      Log.w(`读笔记模板目录失败 ${JSON.stringify(e)}`);
      return [];
    }
  }

  /** 展开占位符 */
  static expand(s: string, title: string, now: Date): string {
    return s.replace(new RegExp('\\{\\{([^{}]+)\\}\\}', 'g'), (m: string, body: string): string => {
      const k: string = body.trim();
      if (k === 'title') {
        return title.length > 0 ? title : '未命名笔记';
      }
      if (k === 'cursor') {
        return '';
      }
      if (k === 'time') {
        return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      }
      if (k === 'weekday') {
        return WEEKDAYS[now.getDay()];
      }
      if (k === 'week') {
        return `${now.getFullYear()} 年第 ${isoWeek(now)} 周`;
      }
      if (k.startsWith('ask:')) {
        const bar: number = k.indexOf('|');
        return bar >= 0 ? k.substring(bar + 1) : '';
      }
      if (k.startsWith('date:')) {
        return fmtDate(now, k.substring(5));
      }
      if (k.startsWith('time:')) {
        return fmtDate(now, k.substring(5));
      }
      if (k.startsWith('date')) {
        const rest: string = k.substring(4);
        if (rest.length === 0) {
          return fmtDate(now, 'YYYY-MM-DD');
        }
        const mm: RegExpMatchArray | null = rest.match(new RegExp('^([+-])(\\d+)([dwm])$'));
        if (mm !== null) {
          const n: number = parseInt(mm[2]) * (mm[1] === '-' ? -1 : 1);
          const d: Date = new Date(now.getTime());
          if (mm[3] === 'd') {
            d.setDate(d.getDate() + n);
          } else if (mm[3] === 'w') {
            d.setDate(d.getDate() + n * 7);
          } else {
            d.setMonth(d.getMonth() + n);
          }
          return fmtDate(d, 'YYYY-MM-DD');
        }
      }
      return m;
    });
  }

  /** 读模板并转成文档；公式先渲染成图（隐藏 Web 里的 MathJax） */
  static async toDoc(assetsRoot: string, info: TemplateInfo, title: string): Promise<DocJ | undefined> {
    const p: string = `${assetsRoot}/${DIR}/${info.file}`;
    let tf: TemplateFile;
    try {
      tf = JSON.parse(fs.readTextSync(p)) as TemplateFile;
    } catch (e) {
      Log.w(`读模板 ${info.file} 失败 ${JSON.stringify(e)}`);
      return undefined;
    }
    const now: Date = new Date();
    const conv: Converter = new Converter(title, now);
    for (const b of tf.blocks ?? []) {
      conv.block(b);
    }
    await conv.renderFormulas();
    if (conv.doc.paras.length === 0) {
      conv.doc.paras.push(new ParaJ());
    }
    return conv.doc;
  }
}

class Converter {
  doc: DocJ = new DocJ();
  private title: string;
  private now: Date;
  /** 等渲染的公式：run 与 LaTeX */
  private pending: RunJ[] = [];

  constructor(title: string, now: Date) {
    this.title = title;
    this.now = now;
  }

  private x(s: string | undefined): string {
    return RichTemplates.expand(s ?? '', this.title, this.now);
  }

  private para(k: string, runs: RunJ[], align: number = 0): void {
    const p: ParaJ = new ParaJ();
    p.k = k;
    p.runs = runs;
    if (align > 0) {
      p.a = align;
    }
    this.doc.paras.push(p);
  }

  private text(t: string, bold: boolean = false): RunJ {
    const r: RunJ = new RunJ();
    r.t = t;
    if (bold) {
      r.b = true;
    }
    return r;
  }

  /** 行内 Markdown 子集 → 若干段（**粗** *斜* ==高亮== `码` $公式$） */
  inline(s: string): RunJ[] {
    const out: RunJ[] = [];
    const re: RegExp = new RegExp('(\\*\\*[^*]+\\*\\*|==[^=]+==|`[^`]+`|\\$[^$]+\\$|\\*[^*]+\\*)', 'g');
    let last: number = 0;
    let m: RegExpExecArray | null = re.exec(s);
    while (m !== null) {
      if (m.index > last) {
        out.push(this.text(s.substring(last, m.index)));
      }
      const tok: string = m[0];
      if (tok.startsWith('**')) {
        out.push(this.text(tok.substring(2, tok.length - 2), true));
      } else if (tok.startsWith('==')) {
        const r: RunJ = this.text(tok.substring(2, tok.length - 2));
        r.hl = '#66FFD60A';
        out.push(r);
      } else if (tok.startsWith('`')) {
        out.push(this.text(tok.substring(1, tok.length - 1)));
      } else if (tok.startsWith('$')) {
        const r: RunJ = new RunJ();
        r.tex = tok.substring(1, tok.length - 1);
        this.pending.push(r);
        out.push(r);
      } else {
        const r: RunJ = this.text(tok.substring(1, tok.length - 1));
        r.i = true;
        out.push(r);
      }
      last = m.index + tok.length;
      m = re.exec(s);
    }
    if (last < s.length) {
      out.push(this.text(s.substring(last)));
    }
    return out;
  }

  private listItems(items: TItem[], ordered: boolean, depth: number): void {
    let n: number = 1;
    for (const it of items) {
      const runs: RunJ[] = this.inline(this.x(it.text));
      if (ordered) {
        runs.unshift(this.text(`${n}. `));
        this.para(ParaKind.P, runs);
      } else {
        if (depth > 0) {
          runs.unshift(this.text('· '));
        }
        this.para(ParaKind.UL, runs);
      }
      n++;
      if (it.children !== undefined && it.children.length > 0) {
        this.listItems(it.children, ordered, depth + 1);
      }
    }
  }

  block(b: TBlock): void {
    const t: string = b.type;
    if (t === 'heading') {
      const lv: number = Math.max(1, Math.min(3, b.level ?? 1));
      this.para(lv === 1 ? ParaKind.H1 : (lv === 2 ? ParaKind.H2 : ParaKind.H3), this.inline(this.x(b.text)));
    } else if (t === 'paragraph') {
      this.para(ParaKind.P, this.inline(this.x(b.text)));
    } else if (t === 'list') {
      this.listItems(b.items ?? [], b.style === 'ordered', 0);
    } else if (t === 'todo') {
      for (const it of b.items ?? []) {
        this.para(it.checked === true ? ParaKind.DONE : ParaKind.TODO, this.inline(this.x(it.text)));
      }
    } else if (t === 'quote') {
      this.para(ParaKind.QUOTE, this.inline(this.x(b.text)));
      if (b.cite !== undefined && b.cite.length > 0) {
        this.para(ParaKind.QUOTE, [this.text(`—— ${this.x(b.cite)}`)]);
      }
    } else if (t === 'math') {
      const r: RunJ = new RunJ();
      r.tex = this.x(b.latex);
      this.pending.push(r);
      this.para(ParaKind.P, [r], 1);
    } else if (t === 'table') {
      this.table(b.header ?? [], b.rows ?? []);
    } else if (t === 'callout') {
      const runs: RunJ[] = [];
      if (b.title !== undefined && b.title.length > 0) {
        runs.push(this.text(`${this.x(b.title)}　`, true));
      }
      for (const r of this.inline(this.x(b.text))) {
        runs.push(r);
      }
      this.para(ParaKind.QUOTE, runs);
      for (const c of b.children ?? []) {
        this.block(c);
      }
    } else if (t === 'ink' || t === 'canvas') {
      const hint: string = this.x(b.hint);
      const r: RunJ = this.text(`✎ ${hint.length > 0 ? hint : (t === 'ink' ? '手写区' : '画图区')}（切到“手写”在这里写画）`);
      r.i = true;
      r.c = '#8B8D98';
      this.para(ParaKind.P, [r]);
      const lines: number = Math.max(2, Math.min(8, Math.round((b.height ?? 120) / 40)));
      for (let i = 0; i < lines; i++) {
        this.para(ParaKind.P, []);
      }
    }
  }

  private table(header: string[], rows: string[][]): void {
    let filled: boolean = false;
    for (const row of rows) {
      for (const c of row) {
        if (c.trim().length > 0) {
          filled = true;
        }
      }
    }
    if (!filled && header.length > 0) {
      // 填空用的空表：每列一个粗体小标题 + 每行一个空列表项
      for (const h of header) {
        this.para(ParaKind.P, [this.text(this.x(h), true)]);
        for (let i = 0; i < Math.max(1, rows.length); i++) {
          this.para(ParaKind.UL, []);
        }
      }
      return;
    }
    if (header.length > 0) {
      this.para(ParaKind.P, [this.text(header.map((h: string) => this.x(h)).join(' — '), true)]);
    }
    for (const row of rows) {
      this.para(ParaKind.UL, this.inline(row.map((c: string) => this.x(c)).join(' — ')));
    }
  }

  /** 把等着的公式渲染成图，填进 run（失败的留成 $LaTeX$ 文字） */
  async renderFormulas(): Promise<void> {
    for (const r of this.pending) {
      const tex: string = r.tex ?? '';
      const img: FormulaImage | undefined = tex.length > 0 ? await FormulaService.ensureFile(tex) : undefined;
      if (img !== undefined && img.ok) {
        r.img = `f:${img.key}`;
        r.w = Math.round(img.w * FORMULA_SCALE * 10) / 10;
        r.h = Math.round(img.h * FORMULA_SCALE * 10) / 10;
      } else {
        r.t = `$${tex}$`;
        r.tex = undefined;
      }
    }
  }
}
