/*
 * 富文本笔记页（文档/04 2.5、06 B1）：系统 RichEditor 写字 + 整页 Pen Kit 手写层（华为笔记“涂鸦”的做法）。
 *   - 文字层：RichEditor（RichEditorController 增删改段），段落类型 / 样式见 RichDoc.ets；
 *   - 手写层：HandwriteComponent 盖在上面，“文字 / 手写”开关切换谁吃触摸（手写时才显示）；
 *   - 功能区：design/CardToolbar.ets 的 RichToolbar（开始 / 插入 / 绘图），和导图页同一套样子；
 *   - 公式：FormulaEditor（MathLive）出 PNG，作为行内图片段插在光标处，点一下重新编辑；
 *   - 手写识字 / 手写公式：复用导图页的 HandwritePanel，识别结果插在光标处；
 *   - 存盘：notes/<id>/note.db.rich.json（自有 JSON，2 秒防抖 + 切走 / 退后台立即存），手写层 note.db.doodle.hw；
 *   - 撤销 / 重做：RichEditor 只有键盘快捷键撤销、没有接口，这里按“停顿 0.7 秒记一版”的快照做。
 * 依据（对照 DevEco 6.0.1 SDK openharmony/ets/component/rich_editor.d.ts 核对）：
 *   RichEditor / RichEditorController / aboutToIMEInput / onDidChange / onSelectionChange / setTypingParagraphStyle
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 *   HandwriteComponent https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-handwritecomponent
 */
import { common } from '@kit.AbilityKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { HandwriteComponent, HandwriteController } from '@kit.Penkit';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { Colors, Motion } from '../design/Tokens';
import { RichToolbar } from '../design/CardToolbar';
import { Log } from '../common/Log';
import { FormulaImage, FormulaService } from './FormulaService';
import { FormulaEditor } from './FormulaEditor';
import { HandwritePanel, MODE_MATH, MODE_TEXT } from './HandwritePanel';
import {
  DocJ, isHeading, isListLike, ParaInfo, ParaJ, ParaKind, RichCtx, RichFiles, RichFmt, RichIO, RunJ, INDENT_STEP
} from './RichDoc';

const PAD_X: number = 32;
const MAX_W: number = 860;
const SAVE_MS: number = 2000;
const UNDO_MS: number = 700;
const UNDO_MAX: number = 80;
/** 公式图相对卡片里的放大倍数（正文 16 比卡片字大） */
const FORMULA_SCALE: number = 1.15;
const DEFAULT_COLOR: ResourceColor = $r('app.color.text_primary');

class Snap {
  json: string;
  caret: number;

  constructor(json: string, caret: number) {
    this.json = json;
    this.caret = caret;
  }
}

@Component
export struct RichNoteView {
  @Consume('app') model: AppModel;
  @Prop noteId: string = '';
  @Prop topInset: number = 0;
  actions?: AppActions;
  private ctl: RichEditorController = new RichEditorController();
  private scroller: Scroller = new Scroller();
  private ctx: RichCtx = new RichCtx();
  private hw: HandwriteController = new HandwriteController();
  @State private fmt: RichFmt = new RichFmt();
  @State private doodle: boolean = false;
  /** 手写层第一次打开后才挂上（没用过手写的笔记不加载 Pen Kit） */
  @State private doodleMounted: boolean = false;
  @State private viewH: number = 600;
  @State private contentW: number = 600;
  @State private canUndo: boolean = false;
  @State private canRedo: boolean = false;
  @State private formulaSheet: boolean = false;
  @State private formulaInit: string = '';
  @State private inkOpen: boolean = false;
  @State private inkMode: number = MODE_TEXT;
  @State private inkSession: number = 0;
  private formulaKey: string = '';
  private filePath: string = '';
  private doodlePath: string = '';
  private flushKey: string = '';
  private ready: boolean = false;
  private loading: boolean = false;
  private dirty: boolean = false;
  private doodleLoaded: boolean = false;
  private saveTimer: number = -1;
  private snapTimer: number = -1;
  private undo: Snap[] = [];
  private redo: Snap[] = [];
  /** 回车后新段落要改成的类型（标题回车 → 正文；已完成回车 → 待办） */
  private pendingKind: string = '';
  private downX: number = -1;
  private downY: number = -1;
  private downT: number = 0;
  private loggedStyles: boolean = false;

  aboutToAppear(): void {
    const base: string = this.actions === undefined ? '' : this.actions.notePath(this.noteId);
    this.filePath = base.length > 0 ? `${base}.rich.json` : '';
    this.doodlePath = base.length > 0 ? `${base}.doodle.hw` : '';
    const slash: number = base.lastIndexOf('/');
    this.ctx.imagesDir = slash > 0 ? `${base.substring(0, slash)}/images` : '';
    try {
      const c: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext;
      RichFiles.init(c.filesDir);
    } catch (e) {
      Log.w(`富文本目录初始化失败 ${JSON.stringify(e)}`);
    }
    this.ctx.formulaUri = (key: string) => FormulaService.fileUriOf(key);
    this.ctx.px2vp = (v: number) => this.getUIContext().px2vp(v);
    this.ctx.onImageTap = (id: string) => this.onImageTap(id);
    this.flushKey = `rich:${this.noteId}`;
    this.actions?.registerFlush(this.flushKey, () => this.flush('flush'));
    // 先备好分割线图再加载（文档里有分割线时要用）
    RichFiles.ensureHr().then((uri: string) => {
      this.ctx.hrUri = uri;
      this.hrReady = true;
      this.tryLoad();
    });
  }

  aboutToDisappear(): void {
    this.actions?.registerFlush(this.flushKey, undefined);
    this.flush('close');
    clearTimeout(this.saveTimer);
    clearTimeout(this.snapTimer);
  }

  // ---------------- 加载 / 存盘 ----------------

  private editorReady: boolean = false;

  private onEditorReady(): void {
    this.editorReady = true;
    this.tryLoad();
  }

  /** 编辑器就绪且分割线图备好（成功或失败）后加载一次 */
  private tryLoad(): void {
    if (this.ready || !this.editorReady || !this.hrReady) {
      return;
    }
    this.ready = true;
    const doc: DocJ = this.readFile();
    this.loading = true;
    this.ctx.contentW = this.contentW;
    RichIO.write(this.ctl, doc, this.ctx, DEFAULT_COLOR);
    this.loading = false;
    this.undo = [new Snap(JSON.stringify(doc), 0)];
    this.redo = [];
    this.syncUndo();
    Log.i(`富文本已加载 ${this.noteId}：${doc.paras.length} 段`);
  }

  private hrReady: boolean = false;

  private readFile(): DocJ {
    const empty: DocJ = new DocJ();
    empty.paras.push(new ParaJ());
    if (this.filePath.length === 0) {
      return empty;
    }
    try {
      if (!fs.accessSync(this.filePath)) {
        return empty;
      }
      const doc: DocJ = JSON.parse(fs.readTextSync(this.filePath)) as DocJ;
      if (doc.paras === undefined || doc.paras.length === 0) {
        return empty;
      }
      for (const p of doc.paras) {
        for (const r of p.runs) {
          if (r.img !== undefined && r.img.startsWith('f:') && r.tex !== undefined) {
            this.ctx.texByKey.set(r.img.substring(2), r.tex);
          }
        }
      }
      return doc;
    } catch (e) {
      Log.e(`读富文本失败 ${this.filePath} ${JSON.stringify(e)}`);
      return empty;
    }
  }

  private markDirty(): void {
    if (this.loading || !this.ready) {
      return;
    }
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save('auto'), SAVE_MS);
    clearTimeout(this.snapTimer);
    this.snapTimer = setTimeout(() => this.snapshot(), UNDO_MS);
  }

  private flush(reason: string): void {
    clearTimeout(this.saveTimer);
    if (this.dirty) {
      this.save(reason);
    }
    if (this.doodleLoaded && this.doodlePath.length > 0) {
      this.hw.save(this.doodlePath).catch((e: BusinessError) => {
        Log.e(`手写层保存失败 ${e.code} ${e.message}`);
      });
    }
  }

  private save(reason: string): void {
    if (!this.ready || this.filePath.length === 0) {
      return;
    }
    const t0: number = Date.now();
    const doc: DocJ = RichIO.read(this.ctl, this.ctx);
    const json: string = JSON.stringify(doc);
    const tmp: string = `${this.filePath}.tmp`;
    try {
      const f: fs.File = fs.openSync(tmp, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, json);
      fs.closeSync(f);
      fs.renameSync(tmp, this.filePath);
      this.dirty = false;
      Log.d(`富文本已保存（${reason}，${doc.paras.length} 段，${json.length} 字节，${Date.now() - t0} ms）`);
    } catch (e) {
      Log.e(`富文本保存失败 ${JSON.stringify(e)}`);
    }
    this.logStylesOnce();
  }

  /** 第一次存盘时把编辑器读回的段落样式原样打一行日志：真机核对占位宽度 / 图片尺寸的单位 */
  private logStylesOnce(): void {
    if (this.loggedStyles) {
      return;
    }
    this.loggedStyles = true;
    try {
      const paras: RichEditorParagraphResult[] = this.ctl.getParagraphs();
      for (let i = 0; i < Math.min(paras.length, 12); i++) {
        const st: RichEditorParagraphStyle = paras[i].style;
        let lm: string = 'none';
        if (st.leadingMargin !== undefined && st.leadingMargin !== null) {
          if (typeof st.leadingMargin === 'object') {
            const ph: LeadingMarginPlaceholder = st.leadingMargin as LeadingMarginPlaceholder;
            lm = `ph size=${JSON.stringify(ph.size)} pm=${ph.pixelMap !== undefined}`;
          } else {
            lm = JSON.stringify(st.leadingMargin);
          }
        }
        Log.i(`[富文本核对] 段${i} range=${JSON.stringify(paras[i].range)} lm=${lm} align=${st.textAlign}`);
      }
    } catch (e) {
      Log.w(`[富文本核对] 读段落失败 ${JSON.stringify(e)}`);
    }
  }

  // ---------------- 撤销 / 重做（快照） ----------------

  private snapshot(): void {
    if (!this.ready || this.loading) {
      return;
    }
    const json: string = JSON.stringify(RichIO.read(this.ctl, this.ctx));
    const top: Snap | undefined = this.undo.length > 0 ? this.undo[this.undo.length - 1] : undefined;
    if (top !== undefined && top.json === json) {
      return;
    }
    this.undo.push(new Snap(json, this.ctl.getCaretOffset()));
    if (this.undo.length > UNDO_MAX) {
      this.undo.shift();
    }
    this.redo = [];
    this.syncUndo();
  }

  private syncUndo(): void {
    this.canUndo = this.undo.length > 1;
    this.canRedo = this.redo.length > 0;
  }

  private doUndo(): void {
    clearTimeout(this.snapTimer);
    this.snapshot();
    if (this.undo.length < 2) {
      return;
    }
    this.redo.push(this.undo.pop() as Snap);
    this.restore(this.undo[this.undo.length - 1]);
  }

  private doRedo(): void {
    if (this.redo.length === 0) {
      return;
    }
    const s: Snap = this.redo.pop() as Snap;
    this.undo.push(s);
    this.restore(s);
  }

  private restore(s: Snap): void {
    this.loading = true;
    try {
      RichIO.write(this.ctl, JSON.parse(s.json) as DocJ, this.ctx, DEFAULT_COLOR);
      this.ctl.setCaretOffset(s.caret);
    } catch (e) {
      Log.w(`撤销恢复失败 ${JSON.stringify(e)}`);
    }
    this.loading = false;
    this.syncUndo();
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save('undo'), SAVE_MS);
    this.refreshFmt();
  }

  // ---------------- 选中态 ----------------

  private selRange(): number[] {
    try {
      const s: RichEditorSelection = this.ctl.getSelection();
      const a: number = Math.min(s.selection[0], s.selection[1]);
      const b: number = Math.max(s.selection[0], s.selection[1]);
      return [a, b];
    } catch (e) {
      const c: number = this.ctl.getCaretOffset();
      return [c, c];
    }
  }

  private refreshFmt(): void {
    if (!this.ready) {
      return;
    }
    const r: number[] = this.selRange();
    const f: RichFmt = new RichFmt();
    f.hasSel = r[1] > r[0];
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, r[0], r[1]);
    if (infos.length > 0) {
      f.kind = infos[0].kind;
      f.align = infos[0].align;
    }
    let spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = [];
    try {
      spans = f.hasSel ? this.ctl.getSpans({ start: r[0], end: r[1] }) :
        this.ctl.getSpans({ start: Math.max(0, r[0] - 1), end: Math.max(1, r[0]) });
    } catch (e) {
      spans = [];
    }
    let first: boolean = true;
    for (const sp of spans) {
      const ts: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (typeof ts.value !== 'string' || ts.symbolSpanStyle !== undefined) {
        continue;
      }
      const run: RunJ = this.runStyle(ts.textStyle, f.kind);
      if (first) {
        f.bold = run.b === true;
        f.italic = run.i === true;
        f.underline = run.u === true;
        f.strike = run.s === true;
        f.color = run.c ?? '';
        f.hl = run.hl ?? '';
        first = false;
      } else {
        f.bold = f.bold && run.b === true;
        f.italic = f.italic && run.i === true;
        f.underline = f.underline && run.u === true;
        f.strike = f.strike && run.s === true;
        if ((run.c ?? '') !== f.color) {
          f.color = '#';
        }
        if ((run.hl ?? '') !== f.hl) {
          f.hl = '#';
        }
      }
    }
    if (first && !f.hasSel) {
      // 空段落：按将要输入的字样显示
      try {
        const ty: RichEditorTextStyle = this.ctl.getTypingStyle();
        f.bold = !isHeading(f.kind) && typeof ty.fontWeight === 'number' && (ty.fontWeight as number) >= 600;
        f.italic = ty.fontStyle === FontStyle.Italic;
      } catch (e) {
        Log.d('读输入字样失败');
      }
    }
    this.fmt = f;
  }

  /** 读回的字样 → 用户格式（复用存盘时的判断） */
  private runStyle(st: RichEditorTextStyleResult, kind: string): RunJ {
    const r: RunJ = RichIO.runOf('', st, kind);
    if (isHeading(kind)) {
      r.b = undefined;
    }
    if (kind === ParaKind.DONE) {
      r.s = undefined;
    }
    return r;
  }

  // ---------------- 段落类型 / 文字格式 ----------------

  private applyKind(pi: ParaInfo, k: string): void {
    const style: RichEditorParagraphStyle = RichIO.paraStyleOf(k, k === ParaKind.P ? pi.ind : 0, pi.align);
    const ts: RichEditorTextStyle = RichIO.kindDelta(pi.kind, k, DEFAULT_COLOR);
    try {
      if (pi.e > pi.s) {
        this.ctl.updateParagraphStyle({ start: pi.s, end: pi.e, style: style });
        this.ctl.updateSpanStyle({ start: pi.s, end: pi.e, textStyle: ts });
      }
      const caret: number = this.ctl.getCaretOffset();
      if (caret >= pi.s && caret <= pi.e) {
        this.ctl.setTypingParagraphStyle(style);
        this.ctl.setTypingStyle(this.mergeTyping(ts));
      }
    } catch (e) {
      Log.w(`改段落类型失败 ${k} ${JSON.stringify(e)}`);
    }
  }

  private mergeTyping(ts: RichEditorTextStyle): RichEditorTextStyle {
    let cur: RichEditorTextStyle = {};
    try {
      cur = this.ctl.getTypingStyle();
    } catch (e) {
      cur = {};
    }
    const out: RichEditorTextStyle = {
      fontSize: ts.fontSize ?? cur.fontSize,
      fontWeight: ts.fontWeight ?? cur.fontWeight,
      fontStyle: ts.fontStyle ?? cur.fontStyle,
      fontColor: ts.fontColor ?? cur.fontColor,
      fontFamily: ts.fontFamily ?? cur.fontFamily,
      lineHeight: ts.lineHeight ?? cur.lineHeight,
      decoration: ts.decoration ?? cur.decoration
    };
    if (deviceInfo.sdkApiVersion >= 18) {
      out.textBackgroundStyle = ts.textBackgroundStyle ?? cur.textBackgroundStyle;
    }
    return out;
  }

  private onKind(k: string): void {
    if (!this.ready) {
      return;
    }
    const r: number[] = this.selRange();
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, r[0], r[1]);
    for (const pi of infos) {
      if (pi.kind !== ParaKind.HR) {
        this.applyKind(pi, k);
      }
    }
    this.markDirty();
    this.refreshFmt();
  }

  private onStyle(op: string, v: string | number | boolean): void {
    if (!this.ready) {
      return;
    }
    const r: number[] = this.selRange();
    if (op === 'align' || op === 'indent') {
      const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, r[0], r[1]);
      for (const pi of infos) {
        try {
          if (op === 'align') {
            if (pi.e > pi.s) {
              this.ctl.updateParagraphStyle({ start: pi.s, end: pi.e, style: { textAlign: this.alignOf(v as number) } });
            } else {
              this.ctl.setTypingParagraphStyle(RichIO.paraStyleOf(pi.kind, pi.ind, v as number));
            }
          } else if (pi.kind === ParaKind.P || isHeading(pi.kind)) {
            const ind: number = Math.max(0, Math.min(6, pi.ind + (v as number)));
            const st: RichEditorParagraphStyle = { leadingMargin: ind * INDENT_STEP };
            if (pi.e > pi.s) {
              this.ctl.updateParagraphStyle({ start: pi.s, end: pi.e, style: st });
            } else {
              this.ctl.setTypingParagraphStyle(st);
            }
          }
        } catch (e) {
          Log.w(`改段落失败 ${op} ${JSON.stringify(e)}`);
        }
      }
      this.markDirty();
      this.refreshFmt();
      return;
    }
    const ts: RichEditorTextStyle = {};
    if (op === 'bold') {
      ts.fontWeight = (v as boolean) ? 600 : 400;
    } else if (op === 'italic') {
      ts.fontStyle = (v as boolean) ? FontStyle.Italic : FontStyle.Normal;
    } else if (op === 'underline') {
      ts.decoration = { type: (v as boolean) ? TextDecorationType.Underline : TextDecorationType.None };
    } else if (op === 'strike') {
      ts.decoration = { type: (v as boolean) ? TextDecorationType.LineThrough : TextDecorationType.None };
    } else if (op === 'color') {
      ts.fontColor = (v as string).length > 0 ? v as string : DEFAULT_COLOR;
    } else if (op === 'hl') {
      if (deviceInfo.sdkApiVersion >= 18) {
        ts.textBackgroundStyle = { color: (v as string).length > 0 ? v as string : Color.Transparent, radius: 3 };
      }
    }
    try {
      if (r[1] > r[0]) {
        this.ctl.updateSpanStyle({ start: r[0], end: r[1], textStyle: ts });
      } else {
        this.ctl.setTypingStyle(this.mergeTyping(ts));
      }
    } catch (e) {
      Log.w(`改文字格式失败 ${op} ${JSON.stringify(e)}`);
    }
    this.markDirty();
    this.refreshFmt();
    if (r[1] <= r[0]) {
      // 没选字：只改“接下来输入的字”，按钮先亮起来
      const f: RichFmt = this.copyFmt();
      if (op === 'bold') {
        f.bold = v as boolean;
      } else if (op === 'italic') {
        f.italic = v as boolean;
      } else if (op === 'underline') {
        f.underline = v as boolean;
        f.strike = false;
      } else if (op === 'strike') {
        f.strike = v as boolean;
        f.underline = false;
      } else if (op === 'color') {
        f.color = v as string;
      } else if (op === 'hl') {
        f.hl = v as string;
      }
      this.fmt = f;
    }
  }

  private copyFmt(): RichFmt {
    const f: RichFmt = new RichFmt();
    f.kind = this.fmt.kind;
    f.bold = this.fmt.bold;
    f.italic = this.fmt.italic;
    f.underline = this.fmt.underline;
    f.strike = this.fmt.strike;
    f.color = this.fmt.color;
    f.hl = this.fmt.hl;
    f.align = this.fmt.align;
    f.hasSel = this.fmt.hasSel;
    return f;
  }

  private alignOf(a: number): TextAlign {
    return a === 1 ? TextAlign.Center : (a === 2 ? TextAlign.End : TextAlign.Start);
  }

  /** 段落里的纯文字（不含换行） */
  private paraText(pi: ParaInfo): string {
    if (pi.e <= pi.s) {
      return '';
    }
    let s: string = '';
    try {
      const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> =
        this.ctl.getSpans({ start: pi.s, end: pi.e });
      for (const sp of spans) {
        const ts: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
        if (typeof ts.value === 'string') {
          const a: number = Math.max(pi.s, sp.spanPosition.spanRange[0]) - sp.spanPosition.spanRange[0];
          const b: number = Math.min(pi.e, sp.spanPosition.spanRange[1]) - sp.spanPosition.spanRange[0];
          s += ts.value.substring(a, b);
        } else {
          s += '￼';
        }
      }
    } catch (e) {
      return '';
    }
    return s.replace(new RegExp('\n', 'g'), '');
  }

  // ---------------- 输入：回车延续列表 ----------------

  private beforeInput(v: RichEditorInsertValue): boolean {
    if (this.loading || !this.ready) {
      return true;
    }
    if (v.insertValue === '\n') {
      return this.onEnter(v.insertOffset);
    }
    return true;
  }

  /** 回车：空的列表 / 待办 / 引用段落回车 = 退出成正文（不换行）；标题回车后新段落是正文；已完成回车后是待办 */
  private onEnter(off: number): boolean {
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, off, off);
    if (infos.length === 0) {
      return true;
    }
    const pi: ParaInfo = infos[0];
    if (isListLike(pi.kind) && this.paraText(pi).length === 0) {
      this.applyKind(pi, ParaKind.P);
      this.markDirty();
      this.refreshFmt();
      return false;
    }
    if (isHeading(pi.kind)) {
      this.pendingKind = ParaKind.P;
    } else if (pi.kind === ParaKind.DONE) {
      this.pendingKind = ParaKind.TODO;
    } else {
      this.pendingKind = '';
    }
    return true;
  }

  private afterChange(): void {
    if (this.loading || !this.ready) {
      return;
    }
    if (this.pendingKind.length > 0) {
      const k: string = this.pendingKind;
      this.pendingKind = '';
      const c: number = this.ctl.getCaretOffset();
      const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, c, c);
      if (infos.length > 0) {
        this.applyKind(infos[0], k);
      }
    }
    this.markDirty();
    this.refreshFmt();
  }

  // ---------------- 点段首圆框：勾选 / 取消待办 ----------------

  private onEditorTouch(e: TouchEvent): void {
    if (e.touches.length === 0 || this.doodle) {
      return;
    }
    const t: TouchObject = e.touches[0];
    if (e.type === TouchType.Down) {
      this.downX = t.x;
      this.downY = t.y;
      this.downT = Date.now();
    } else if (e.type === TouchType.Up) {
      const tap: boolean = Math.abs(t.x - this.downX) < 10 && Math.abs(t.y - this.downY) < 10 &&
        Date.now() - this.downT < 400;
      if (tap && t.x < PAD_X + 40) {
        this.toggleTodoAt(t.x, t.y);
      }
    }
  }

  private toggleTodoAt(x: number, y: number): void {
    try {
      const pos = this.ctl.getLayoutManager().getGlyphPositionAtCoordinate(x, y);
      const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, pos.position, pos.position);
      if (infos.length === 0) {
        return;
      }
      const pi: ParaInfo = infos[0];
      if (pi.kind === ParaKind.TODO || pi.kind === ParaKind.DONE) {
        this.applyKind(pi, pi.kind === ParaKind.TODO ? ParaKind.DONE : ParaKind.TODO);
        this.markDirty();
        this.refreshFmt();
      }
    } catch (e) {
      Log.w(`勾选待办失败 ${JSON.stringify(e)}`);
    }
  }

  // ---------------- 插入 ----------------

  private onInsert(what: string): void {
    if (!this.ready) {
      return;
    }
    if (what === 'todo') {
      this.insertParagraph(ParaKind.TODO);
    } else if (what === 'hr') {
      this.insertHr();
    } else if (what === 'formula') {
      this.openFormula('', '');
    } else if (what === 'hand') {
      this.openInk(MODE_TEXT);
    } else if (what === 'mathhand') {
      this.openInk(MODE_MATH);
    } else {
      this.actions?.showToast('图片 / 拍照 / 扫描：下一步接入');
    }
  }

  /** 光标所在段落有字时，在段末另起一段再改类型；空段落直接改 */
  private insertParagraph(k: string): void {
    const c: number = this.ctl.getCaretOffset();
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, c, c);
    if (infos.length === 0) {
      return;
    }
    let pi: ParaInfo = infos[0];
    if (this.paraText(pi).length > 0) {
      const end: number = this.paraEnd(pi);
      this.ctl.addTextSpan('\n', { offset: end, style: RichIO.textStyleOf(ParaKind.P, undefined, DEFAULT_COLOR) });
      this.ctl.setCaretOffset(end + 1);
      const next: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, end + 1, end + 1);
      if (next.length === 0) {
        return;
      }
      pi = next[0];
    }
    this.applyKind(pi, k);
    this.markDirty();
    this.refreshFmt();
  }

  /** 段落最后一个字之后（换行符之前）的位置 */
  private paraEnd(pi: ParaInfo): number {
    const len: number = this.paraText(pi).length;
    return pi.s + len;
  }

  private insertHr(): void {
    if (this.ctx.hrUri.length === 0) {
      this.actions?.showToast('分割线图片还没准备好');
      return;
    }
    let c: number = this.ctl.getCaretOffset();
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, c, c);
    const body: RichEditorTextStyle = RichIO.textStyleOf(ParaKind.P, undefined, DEFAULT_COLOR);
    if (infos.length > 0 && this.paraText(infos[0]).length > 0) {
      c = this.paraEnd(infos[0]);
      this.ctl.addTextSpan('\n', { offset: c, style: body });
      c += 1;
    }
    this.ctl.addImageSpan(this.ctx.hrUri, {
      offset: c,
      imageStyle: { size: [this.contentW, 24], objectFit: ImageFit.Fill, verticalAlign: ImageSpanAlignment.CENTER }
    });
    this.ctl.addTextSpan('\n', { offset: c + 1, style: body });
    this.ctl.setCaretOffset(c + 2);
    const after: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, c + 2, c + 2);
    if (after.length > 0 && after[0].kind !== ParaKind.P) {
      this.applyKind(after[0], ParaKind.P);
    }
    this.markDirty();
  }

  // ---------------- 公式 ----------------

  private openFormula(tex: string, key: string): void {
    this.formulaInit = tex;
    this.formulaKey = key;
    this.formulaSheet = true;
  }

  private onImageTap(id: string): void {
    if (id.startsWith('f:')) {
      const key: string = id.substring(2);
      this.openFormula(this.ctx.texByKey.get(key) ?? '', key);
    }
  }

  /** 图片段 id 所在位置（同一公式插了多处时取第一处） */
  private imageOffset(id: string): number {
    try {
      const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = this.ctl.getSpans();
      for (const sp of spans) {
        const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
        if (typeof (sp as RichEditorTextSpanResult).value === 'string') {
          continue;
        }
        const uri: string = typeof im.valueResourceStr === 'string' ? im.valueResourceStr as string : '';
        if (RichIO.imgIdOf(uri) === id) {
          return sp.spanPosition.spanRange[0];
        }
      }
    } catch (e) {
      Log.w(`找图片段失败 ${JSON.stringify(e)}`);
    }
    return -1;
  }

  private async insertFormula(tex: string, given?: FormulaImage): Promise<void> {
    const img: FormulaImage | undefined = given !== undefined && given.ok ? given : await FormulaService.ensureFile(tex);
    if (img === undefined || !img.ok) {
      this.actions?.showToast('公式图生成失败');
      return;
    }
    await FormulaService.ensureFile(tex);
    this.ctx.texByKey.set(img.key, tex);
    const run: RunJ = new RunJ();
    run.img = `f:${img.key}`;
    run.tex = tex;
    run.w = Math.round(img.w * FORMULA_SCALE * 10) / 10;
    run.h = Math.round(img.h * FORMULA_SCALE * 10) / 10;
    let off: number = this.ctl.getCaretOffset();
    if (this.formulaKey.length > 0) {
      const at: number = this.imageOffset(`f:${this.formulaKey}`);
      if (at >= 0) {
        this.ctl.deleteSpans({ start: at, end: at + 1 });
        off = at;
      }
    }
    this.ctx.contentW = this.contentW;
    if (RichIO.addImage(this.ctl, run, this.ctx, off)) {
      this.ctl.setCaretOffset(off + 1);
    }
    this.formulaKey = '';
    this.markDirty();
  }

  private removeFormula(): void {
    this.formulaSheet = false;
    if (this.formulaKey.length === 0) {
      return;
    }
    const at: number = this.imageOffset(`f:${this.formulaKey}`);
    if (at >= 0) {
      this.ctl.deleteSpans({ start: at, end: at + 1 });
      this.markDirty();
    }
    this.formulaKey = '';
  }

  private formulaSheetHeight(): number {
    return Math.max(420, Math.min(680, this.model.heightVp - 110));
  }

  @Builder
  formulaSheetContent() {
    FormulaEditor({
      initial: this.formulaInit,
      contentHeight: this.formulaSheetHeight() - 72,
      assetsRoot: this.actions === undefined ? '' : this.actions.assetsRoot(),
      onInsert: (tex: string, r: FormulaImage) => {
        this.formulaSheet = false;
        this.insertFormula(tex, r);
      },
      onRemove: () => this.removeFormula(),
      onCancel: () => {
        this.formulaSheet = false;
      }
    })
  }

  // ---------------- 手写识字 / 手写公式面板 ----------------

  private openInk(mode: number): void {
    if (this.doodle) {
      this.setDoodle(false);
    }
    this.inkMode = mode;
    this.inkSession++;
    this.inkOpen = true;
  }

  private closeInk(): void {
    this.inkOpen = false;
  }

  private insertText(s: string): void {
    if (s.length === 0) {
      return;
    }
    const off: number = this.ctl.getCaretOffset();
    let style: RichEditorTextStyle = {};
    try {
      style = this.ctl.getTypingStyle();
    } catch (e) {
      style = RichIO.textStyleOf(ParaKind.P, undefined, DEFAULT_COLOR);
    }
    this.ctl.addTextSpan(s, { offset: off, style: style });
    this.ctl.setCaretOffset(off + s.length);
    this.markDirty();
  }

  private onInkKey(k: string): void {
    if (k === 'done') {
      this.closeInk();
    } else if (k === 'space') {
      this.insertText(' ');
    } else if (k === 'enter') {
      const off: number = this.ctl.getCaretOffset();
      if (this.onEnter(off)) {
        this.insertText('\n');
        this.afterChange();
      }
    } else if (k === 'backspace') {
      const off: number = this.ctl.getCaretOffset();
      if (off > 0) {
        this.ctl.deleteSpans({ start: off - 1, end: off });
        this.ctl.setCaretOffset(off - 1);
        this.markDirty();
      }
    }
  }

  private inkPanelH(): number {
    return Math.round(Math.min(340, Math.max(240, this.viewH * 0.36)));
  }

  @Builder
  inkPanel() {
    Column() {
      HandwritePanel({
        panelH: this.inkPanelH(),
        mode: this.inkMode,
        session: this.inkSession,
        onText: (s: string, final: boolean) => {
          if (final) {
            this.insertText(s);
          }
        },
        onFormula: (tex: string) => {
          this.insertFormula(tex);
        },
        onKey: (k: string) => this.onInkKey(k),
        onMode: (m: number) => {
          this.inkMode = m;
        }
      })
    }
    .width('100%')
    .padding({ bottom: this.model.safeBottom })
    .backgroundColor(Colors.bgMap)
    .position({ left: 0, bottom: 0 })
    .transition(TransitionEffect.move(TransitionEdge.BOTTOM).animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }

  // ---------------- 手写层 ----------------

  private setDoodle(on: boolean): void {
    if (on) {
      this.inkOpen = false;
      this.ctl.stopEditing();
      this.doodleMounted = true;
    } else if (this.doodleLoaded && this.doodlePath.length > 0) {
      this.hw.save(this.doodlePath).catch((e: BusinessError) => {
        Log.e(`手写层保存失败 ${e.code} ${e.message}`);
      });
    }
    this.doodle = on;
  }

  @Builder
  doodleLayer() {
    Column() {
      HandwriteComponent({
        handwriteController: this.hw,
        onInit: () => {
          try {
            this.hw.onLoad((err: BusinessError, path: string) => {
              this.doodleLoaded = !(err !== undefined && err !== null && err.message === 'load failed');
              Log.i(`手写层加载 ${path} ${this.doodleLoaded}`);
            });
            this.hw.load(this.doodlePath);
          } catch (e) {
            Log.e(`手写层加载失败 ${(e as BusinessError).message}`);
          }
        }
      })
    }
    .width('100%')
    .height('100%')
    .visibility(this.doodle ? Visibility.Visible : Visibility.Hidden)
  }

  // ---------------- 布局 ----------------

  build() {
    Column() {
      RichToolbar({
        fmt: this.fmt,
        doodle: this.doodle,
        canUndo: this.canUndo,
        canRedo: this.canRedo,
        onDoodle: (on: boolean) => this.setDoodle(on),
        onKind: (k: string) => this.onKind(k),
        onStyle: (op: string, v: string | number | boolean) => this.onStyle(op, v),
        onInsert: (what: string) => this.onInsert(what),
        onUndo: () => this.doUndo(),
        onRedo: () => this.doRedo()
      })
        .margin({ top: this.topInset })

      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            RichEditor({ controller: this.ctl })
              .width('100%')
              .constraintSize({ minHeight: Math.max(200, this.viewH - 8) })
              .padding({ left: PAD_X, right: PAD_X, top: 24, bottom: this.inkOpen ? this.inkPanelH() + 60 : 160 })
              .placeholder('从这里开始写…', { font: { size: 16 }, fontColor: Colors.textTertiary })
              .caretColor(Colors.accent)
              .selectedBackgroundColor('#332F80ED')
              .enablePreviewText(true)
              .onReady(() => this.onEditorReady())
              .aboutToIMEInput((v: RichEditorInsertValue) => this.beforeInput(v))
              .onDidChange(() => this.afterChange())
              .onDeleteComplete(() => this.afterChange())
              .onSelectionChange(() => this.refreshFmt())
              .onTouch((e: TouchEvent) => this.onEditorTouch(e))
          }
          .width('100%')
          .constraintSize({ maxWidth: MAX_W })
        }
        .width('100%')
        .height('100%')
        .scrollBar(BarState.Auto)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.Top)

        if (this.doodleMounted) {
          this.doodleLayer()
        }

        if (this.inkOpen) {
          this.inkPanel()
        }
      }
      .width('100%')
      .layoutWeight(1)
      .backgroundColor(Colors.bgContent)
      .onAreaChange((o: Area, n: Area) => {
        this.viewH = n.height as number;
        this.contentW = Math.min(MAX_W, n.width as number) - 2 * PAD_X;
        this.ctx.contentW = this.contentW;
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgContent)
    .bindSheet(this.formulaSheet, this.formulaSheetContent(), {
      height: this.formulaSheetHeight(),
      title: { title: '公式' },
      onDisappear: () => {
        this.formulaSheet = false;
      }
    })
  }
}
