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
import { image } from '@kit.ImageKit';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { HandwriteComponent, HandwriteController } from '@kit.Penkit';
import { KeyboardAvoidMode } from '@kit.ArkUI';
import { DocType, DocumentScanner, DocumentScannerConfig, FilterId, SaveOption, ShootingMode } from '@kit.VisionKit';
import { ImportedImage, RichImages } from './RichImages';
import { RichTemplates, TemplateInfo } from './RichTemplates';
import { NoteMeta } from '../workspace/NoteMeta';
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
const PAD_TOP: number = 24;
const MAX_W: number = 860;
const SAVE_MS: number = 2000;
const UNDO_MS: number = 700;
const UNDO_MAX: number = 80;
/** 公式图相对卡片里的放大倍数（正文 16 比卡片字大） */
const FORMULA_SCALE: number = 1.15;
const DEFAULT_COLOR: ResourceColor = $r('app.color.text_primary');

const COVER_SCAN: string = 'scan';
const COVER_VIEW: string = 'view';

/** 文档扫描能力（平板 / 手机有，PC 等设备没有） */
const SYSCAP_DOC_SCAN: string = 'SystemCapability.AI.Component.DocScan';

/** 文档扫描：文档模式、可从相册选、最多 3 页、存 JPG、默认增强滤镜；设备不支持时为 undefined */
function makeScanConfig(): DocumentScannerConfig | undefined {
  // 编译期能力检查只认“if (canIUse('…')) { 用到的地方 }”这种写法
  if (canIUse('SystemCapability.AI.Component.DocScan')) {
    const c: DocumentScannerConfig = new DocumentScannerConfig();
    c.supportType = [DocType.DOC];
    c.isGallerySupported = true;
    c.maxShotCount = 3;
    c.defaultFilterId = FilterId.STRENGTHEN;
    c.defaultShootingMode = ShootingMode.MANUAL;
    c.isShareable = false;
    c.saveOptions = [SaveOption.JPG];
    return c;
  }
  return undefined;
}

/** Markdown 行首前缀 → 段落类型（'formula' = 打开公式编辑；'' = 不是快捷前缀）；中文输入法下的全角写法也认 */
function mdPrefixKind(head: string): string {
  switch (head) {
    case '#':
      return ParaKind.H1;
    case '##':
      return ParaKind.H2;
    case '###':
      return ParaKind.H3;
    case '-':
    case '*':
    case '+':
    case '·':
      return ParaKind.UL;
    case '[]':
    case '[ ]':
    case '【】':
      return ParaKind.TODO;
    case '[x]':
    case '[X]':
      return ParaKind.DONE;
    case '>':
    case '》':
      return ParaKind.QUOTE;
    case '```':
    case '···':
      return ParaKind.CODE;
    case '$$':
    case '￥￥':
      return 'formula';
    default:
      return '';
  }
}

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
  /** 文字模式下显示的手写内容快照（vp：左、上、宽、高） */
  @State private doodleSnap: image.PixelMap | undefined = undefined;
  @State private doodleRect: number[] = [];
  /** 正文滚动位置（vp），笔迹快照跟着它移 */
  @State private scrollY: number = 0;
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
  private formulaBlock: boolean = false;
  /** 空笔记时列出的模板 */
  @State private templates: TemplateInfo[] = [];
  @State private showTpl: boolean = false;
  @State private viewW: number = 800;
  /** 全屏层：'' / 扫描 / 看大图 */
  @State private cover: string = '';
  @State private viewUri: string = '';
  private caretBeforePick: number = 0;
  private scanCfg: DocumentScannerConfig | undefined = makeScanConfig();
  private oldAvoid: KeyboardAvoidMode = KeyboardAvoidMode.OFFSET;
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
    try {
      // 已有手写内容：打开时就把手写层挂上（隐藏），加载完出快照，文字模式下也看得到笔迹
      if (this.doodlePath.length > 0 && fs.accessSync(this.doodlePath)) {
        this.doodleMounted = true;
      }
    } catch (e) {
      Log.w(`检查手写层文件失败 ${JSON.stringify(e)}`);
    }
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
    // 键盘弹起：默认 OFFSET 会把整页往上推（真机 2026-11-06：标签栏、功能区被推出屏幕）；
    // 富文本页改成缩小内容区并让光标留在可见处，离开时还原
    try {
      this.oldAvoid = this.getUIContext().getKeyboardAvoidMode();
      this.getUIContext().setKeyboardAvoidMode(deviceInfo.sdkApiVersion >= 14 ? KeyboardAvoidMode.RESIZE_WITH_CARET :
        KeyboardAvoidMode.RESIZE);
    } catch (e) {
      Log.w(`设置键盘避让失败 ${JSON.stringify(e)}`);
    }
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
    try {
      this.getUIContext().setKeyboardAvoidMode(this.oldAvoid);
    } catch (e) {
      Log.w(`还原键盘避让失败 ${JSON.stringify(e)}`);
    }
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
    // 空笔记：正文下方列出笔记模板（学 Notion 的空白页），点一个就填进来，打字就收起（文档/06 B7）
    if (RichNoteView.isEmptyDoc(doc) && this.actions !== undefined) {
      this.templates = RichTemplates.list(this.actions.assetsRoot());
      // 新建流程里选了模板：直接套用；否则列出模板
      const tid: string = this.actions.takeRichTemplate(this.noteId);
      const hit: TemplateInfo | undefined = tid.length > 0 ?
        this.templates.find((t: TemplateInfo) => t.id === tid) : undefined;
      if (hit !== undefined) {
        this.applyTemplate(hit);
      } else {
        this.showTpl = this.templates.length > 0;
      }
    }
  }

  private static isEmptyDoc(doc: DocJ): boolean {
    for (const p of doc.paras) {
      if (p.k !== ParaKind.P || p.runs.length > 0) {
        return false;
      }
    }
    return true;
  }

  /** 用模板填空笔记 */
  private async applyTemplate(info: TemplateInfo): Promise<void> {
    if (this.actions === undefined) {
      return;
    }
    this.showTpl = false;
    const n: NoteMeta | undefined = this.model.openedNote();
    const title: string = n !== undefined && n.id === this.noteId ? n.title : '';
    const doc: DocJ | undefined = await RichTemplates.toDoc(this.actions.assetsRoot(), info, title);
    if (doc === undefined) {
      this.actions.showToast('模板读取失败');
      return;
    }
    for (const p of doc.paras) {
      for (const r of p.runs) {
        if (r.img !== undefined && r.img.startsWith('f:') && r.tex !== undefined) {
          this.ctx.texByKey.set(r.img.substring(2), r.tex);
        }
      }
    }
    this.loading = true;
    this.ctx.contentW = this.contentW;
    RichIO.write(this.ctl, doc, this.ctx, DEFAULT_COLOR);
    this.ctl.setCaretOffset(0);
    this.loading = false;
    this.dirty = true;
    this.save('template');
    this.snapshot();
    this.refreshFmt();
    Log.i(`已套用模板 ${info.id}：${doc.paras.length} 段`);
  }

  @Builder
  templatePanel() {
    Column({ space: 12 }) {
      Row() {
        Text('从模板开始')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textSecondary)
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.xmark'))
            .fontSize(16)
            .fontColor([Colors.textTertiary])
        }
        .width(32)
        .height(32)
        .backgroundColor(Color.Transparent)
        .accessibilityText('收起模板')
        .onClick(() => {
          this.showTpl = false;
        })
      }
      .width('100%')

      Scroll() {
        Grid() {
          ForEach(this.templates, (t: TemplateInfo) => {
            GridItem() {
              Column({ space: 4 }) {
                Text(t.name)
                  .fontSize(15)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(Colors.textPrimary)
                  .maxLines(1)
                Text(t.description)
                  .fontSize(12)
                  .lineHeight(17)
                  .fontColor(Colors.textSecondary)
                  .maxLines(2)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(t.category)
                  .fontSize(11)
                  .fontColor(Colors.accent)
                  .margin({ top: 2 })
              }
              .alignItems(HorizontalAlign.Start)
              .width('100%')
              .height(104)
              .padding(12)
              .borderRadius(12)
              .backgroundColor(Colors.bgCanvas)
              .border({ width: 1, color: Colors.lineSubtle, radius: 12 })
              .onClick(() => {
                this.applyTemplate(t);
              })
            }
          }, (t: TemplateInfo) => t.id)
        }
        .columnsTemplate(this.contentW >= 640 ? '1fr 1fr 1fr' : '1fr 1fr')
        .columnsGap(12)
        .rowsGap(12)
        .width('100%')
      }
      .layoutWeight(1)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
    }
    .width(Math.min(this.contentW, MAX_W - 2 * PAD_X))
    .height(Math.max(240, this.viewH - PAD_TOP - 72))
    .position({ x: Math.max(PAD_X, (this.viewW - Math.min(this.contentW, MAX_W - 2 * PAD_X)) / 2), y: PAD_TOP + 52 })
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
      const paras: RichEditorParagraphResult[] = RichIO.paras(this.ctl);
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
    // 文档/04 待核实 #3：StyledString.toHtml 对图片段（公式 / 分割线）怎么输出，决定 HTML 能否当存盘格式
    if (deviceInfo.sdkApiVersion >= 14) {
      try {
        const ss: StyledString = this.ctl.toStyledString({ start: 0 });
        const html: string = StyledString.toHtml(ss);
        const img: number = html.indexOf('<img');
        Log.i(`[富文本核对] toHtml ${html.length} 字符，图片标签 ${img >= 0 ? html.substring(img, img + 160) : '无'}`);
        Log.i(`[富文本核对] toHtml 开头 ${html.substring(0, 400)}`);
      } catch (e) {
        Log.w(`[富文本核对] toHtml 失败 ${JSON.stringify(e)}`);
      }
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
      spans = f.hasSel ? RichIO.spans(this.ctl, { start: r[0], end: r[1] }) :
        RichIO.spans(this.ctl, { start: Math.max(0, r[0] - 1), end: Math.max(1, r[0]) });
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

  /** 空段落（还没有字）的段落样式只能设成“将要输入的段落样式”，接口 API 20 起才有 */
  private typingPara(st: RichEditorParagraphStyle): void {
    if (deviceInfo.sdkApiVersion >= 20) {
      this.ctl.setTypingParagraphStyle(st);
    }
  }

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
        this.typingPara(style);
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
              this.typingPara(RichIO.paraStyleOf(pi.kind, pi.ind, v as number));
            }
          } else if (pi.kind === ParaKind.P || isHeading(pi.kind)) {
            const ind: number = Math.max(0, Math.min(6, pi.ind + (v as number)));
            const st: RichEditorParagraphStyle = { leadingMargin: ind * INDENT_STEP };
            if (pi.e > pi.s) {
              this.ctl.updateParagraphStyle({ start: pi.s, end: pi.e, style: st });
            } else {
              this.typingPara(st);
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
        RichIO.spans(this.ctl, { start: pi.s, end: pi.e });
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
    if (v.insertValue === ' ' || v.insertValue === '　') {
      return !this.markdown(v.insertOffset, false);
    }
    if (v.insertValue === '\n') {
      if (this.markdown(v.insertOffset, true)) {
        return false;
      }
      return this.onEnter(v.insertOffset);
    }
    return true;
  }

  /**
   * Markdown 行首快捷（文档/06 B5，学 Notion / Bear）：正文段落行首打下面这些再按空格，转成对应段落：
   *   #  ## ###  → 标题 1–3；- * +  → 列表；[] [ ]  → 待办；[x]  → 已完成；>  → 引用；```  → 代码；
   *   $$  → 打开公式编辑；---  后按回车 → 分割线；```  后按回车也转代码。
   * 转换了返回 true（吃掉这个空格 / 回车）。
   */
  private markdown(off: number, enter: boolean): boolean {
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, off, off);
    if (infos.length === 0) {
      return false;
    }
    const pi: ParaInfo = infos[0];
    if (pi.kind !== ParaKind.P || off <= pi.s) {
      return false;
    }
    const full: string = this.paraText(pi);
    let head: string = full.substring(0, off - pi.s);
    let delEnd: number = off;
    // 输入法会把 [ 自动配成 []、【 配成 【】，光标停在中间：把右半边也算进前缀
    if (!enter && ((head === '[' && full.charAt(off - pi.s) === ']') ||
      (head === '【' && full.charAt(off - pi.s) === '】'))) {
      head = head === '[' ? '[]' : '【】';
      delEnd = off + 1;
    }
    let kind: string = '';
    if (enter) {
      if (head === '---' || head === '***' || head === '———') {
        kind = ParaKind.HR;
      } else if (head === '```' || head === '···') {
        kind = ParaKind.CODE;
      }
    } else {
      kind = mdPrefixKind(head);
    }
    if (kind.length === 0) {
      return false;
    }
    try {
      this.ctl.deleteSpans({ start: pi.s, end: delEnd });
      this.ctl.setCaretOffset(pi.s);
    } catch (e) {
      Log.w(`Markdown 快捷删前缀失败 ${JSON.stringify(e)}`);
      return false;
    }
    if (kind === 'formula') {
      this.markDirty();
      this.openFormula('', '', true);
      return true;
    }
    if (kind === ParaKind.HR) {
      this.insertHr();
      return true;
    }
    const now: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, pi.s, pi.s);
    if (now.length > 0) {
      this.applyKind(now[0], kind);
    }
    this.markDirty();
    this.refreshFmt();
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
    this.showTpl = false;  // 开始写了就收起模板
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
    // 抬起时 touches 可能已经空了，用 changedTouches 取这次变化的点
    const list: TouchObject[] = e.changedTouches !== undefined && e.changedTouches.length > 0 ? e.changedTouches :
      e.touches;
    if (list.length === 0 || this.doodle) {
      return;
    }
    const t: TouchObject = list[0];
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
      // 真机核对（2026-11-06）：LayoutManager 的坐标是 px，原点是 RichEditor 左上角（含内边距）
      const ui: UIContext = this.getUIContext();
      const pos = this.ctl.getLayoutManager().getGlyphPositionAtCoordinate(ui.vp2px(x), ui.vp2px(y));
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
      this.openFormula('', '', true);
    } else if (what === 'hand') {
      this.openInk(MODE_TEXT);
    } else if (what === 'mathhand') {
      this.openInk(MODE_MATH);
    } else if (what === 'image') {
      this.caretBeforePick = this.ctl.getCaretOffset();
      RichImages.pickPhotos(9).then((uris: string[]) => this.insertImages(uris));
    } else if (what === 'camera') {
      this.caretBeforePick = this.ctl.getCaretOffset();
      const c: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext;
      RichImages.takePhoto(c).then((uris: string[]) => this.insertImages(uris));
    } else if (what === 'scan') {
      if (this.scanCfg === undefined || !canIUse(SYSCAP_DOC_SCAN)) {
        this.actions?.showToast('这台设备不支持文档扫描');
        return;
      }
      this.caretBeforePick = this.ctl.getCaretOffset();
      this.cover = COVER_SCAN;
    }
  }

  // ---------------- 图片（B4） ----------------

  /** 选图 / 拍照 / 扫描回来：逐张入库，各占一行插在原光标处 */
  private async insertImages(uris: string[]): Promise<void> {
    if (uris.length === 0) {
      return;
    }
    if (this.ctx.imagesDir.length === 0) {
      this.actions?.showToast('笔记目录不可用，图片没有插入');
      return;
    }
    let off: number = Math.max(0, this.caretBeforePick);
    for (const uri of uris) {
      const imp: ImportedImage | undefined = await RichImages.importImage(uri, this.ctx.imagesDir);
      if (imp === undefined) {
        this.actions?.showToast('有一张图片没能读取');
        continue;
      }
      off = this.insertBlockImage(imp, off);
    }
    this.ctl.setCaretOffset(off);
    this.markDirty();
  }

  /** 在 off 所在段落之后插一段只有这张图的段落，返回图片下一段的开头位置 */
  private insertBlockImage(imp: ImportedImage, off: number): number {
    const ui: UIContext = this.getUIContext();
    const wv: number = ui.px2vp(imp.w);
    const w: number = Math.min(this.contentW, wv);
    const run: RunJ = new RunJ();
    run.img = `i:${imp.name}`;
    run.w = Math.round(w * 10) / 10;
    run.h = Math.round(w * imp.h / Math.max(1, imp.w) * 10) / 10;
    const body: RichEditorTextStyle = RichIO.textStyleOf(ParaKind.P, undefined, DEFAULT_COLOR);
    let c: number = off;
    const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, c, c);
    if (infos.length > 0 && this.paraText(infos[0]).length > 0) {
      c = this.paraEnd(infos[0]);
      this.ctl.addTextSpan('\n', { offset: c, style: body });
      c += 1;
    }
    this.ctx.contentW = this.contentW;
    if (!RichIO.addImage(this.ctl, run, this.ctx, c)) {
      return c;
    }
    this.ctl.addTextSpan('\n', { offset: c + 1, style: body });
    return c + 2;
  }

  @Builder
  coverContent() {
    if (this.cover === COVER_SCAN) {
      if (canIUse('SystemCapability.AI.Component.DocScan')) {
        DocumentScanner({
          scannerConfig: this.scanCfg as DocumentScannerConfig,
          onResult: (code: number, saveType: SaveOption, uris: string[]) => {
            Log.i(`文档扫描结果 ${code}，${uris.length} 页`);
            this.cover = '';
            this.insertImages(uris);
          }
        })
          .size({ width: '100%', height: '100%' })
      }
    } else if (this.cover === COVER_VIEW) {
      Stack({ alignContent: Alignment.TopEnd }) {
        // 系统图像分析：长按选字、抠主体（文档/04 4.1；ImageSpan 里不支持，所以放在看大图里）
        Image(this.viewUri)
          .width('100%')
          .height('100%')
          .objectFit(ImageFit.Contain)
          .enableAnalyzer(true)
        Button({ type: ButtonType.Circle }) {
          SymbolGlyph($r('sys.symbol.xmark'))
            .fontSize(20)
            .fontColor([Color.White])
        }
        .width(44)
        .height(44)
        .margin({ top: this.model.safeTop + 12, right: 16 })
        .backgroundColor('#66000000')
        .accessibilityText('关闭')
        .onClick(() => {
          this.cover = '';
        })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(Color.Black)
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

  /** block：新公式独占一行居中（插入菜单的“公式”、行首 $$）；手写面板的公式与点开重编的公式是行内 */
  private openFormula(tex: string, key: string, block: boolean = false): void {
    this.formulaInit = tex;
    this.formulaKey = key;
    this.formulaBlock = block;
    this.formulaSheet = true;
  }

  private onImageTap(id: string): void {
    if (id.startsWith('f:')) {
      const key: string = id.substring(2);
      this.openFormula(this.ctx.texByKey.get(key) ?? '', key);
    } else if (id.startsWith('i:') && this.ctx.imagesDir.length > 0) {
      this.viewUri = RichFiles.uriOf(`${this.ctx.imagesDir}/${id.substring(2)}`);
      this.cover = COVER_VIEW;
    }
  }

  /** 图片段 id 所在位置（同一公式插了多处时取第一处） */
  private imageOffset(id: string): number {
    try {
      const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = RichIO.spans(this.ctl);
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
    let block: boolean = this.formulaBlock;
    if (this.formulaKey.length > 0) {
      const at: number = this.imageOffset(`f:${this.formulaKey}`);
      if (at >= 0) {
        this.ctl.deleteSpans({ start: at, end: at + 1 });
        off = at;
        block = false;  // 原地替换，保持原来的行内 / 独占一行
      }
    }
    this.ctx.contentW = this.contentW;
    const body: RichEditorTextStyle = RichIO.textStyleOf(ParaKind.P, undefined, DEFAULT_COLOR);
    if (block) {
      // 块级公式：独占一段、居中（华为笔记 / Notion 的公式块）；光标所在段有字就在段末另起一段
      const infos: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, off, off);
      if (infos.length > 0 && this.paraText(infos[0]).length > 0) {
        off = this.paraEnd(infos[0]);
        this.ctl.addTextSpan('\n', { offset: off, style: body });
        off += 1;
      }
    }
    if (RichIO.addImage(this.ctl, run, this.ctx, off)) {
      if (block) {
        this.ctl.updateParagraphStyle({ start: off, end: off + 1, style: { textAlign: TextAlign.Center } });
        this.ctl.addTextSpan('\n', { offset: off + 1, style: body });
        this.ctl.setCaretOffset(off + 2);
        // 公式后面的新段落回到左对齐：文末空段落用“将要输入的段落样式”（真机：给文末之外的范围
        // updateParagraphStyle 会落到公式那一段上，把居中冲掉）
        const after: ParaInfo[] = RichIO.infos(this.ctl, this.ctx, off + 2, off + 2);
        if (after.length > 0 && after[0].e > after[0].s) {
          this.ctl.updateParagraphStyle({ start: after[0].s, end: after[0].e, style: { textAlign: TextAlign.Start } });
        } else {
          this.typingPara({ textAlign: TextAlign.Start });
        }
      } else {
        this.ctl.setCaretOffset(off + 1);
      }
    }
    this.formulaKey = '';
    this.formulaBlock = false;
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
      // 手写层的笔迹对应正文第一屏（套件不能设滚动位置，没法跟正文同步滚）：进手写先回到顶部
      this.scroller.scrollTo({ xOffset: 0, yOffset: 0 });
    } else if (this.doodleLoaded && this.doodlePath.length > 0) {
      this.hw.save(this.doodlePath).catch((e: BusinessError) => {
        Log.e(`手写层保存失败 ${e.code} ${e.message}`);
      });
      this.snapDoodle();
    }
    this.doodle = on;
  }

  /**
   * 文字模式下手写层不显示（套件自带的底部工具条会一直挡着），改为在同一位置放一张手写内容的快照：
   * HandwriteController.getContentRange() 取有笔迹的范围，getThumbnail(范围) 出图。
   */
  private async snapDoodle(): Promise<void> {
    if (!this.doodleLoaded) {
      return;
    }
    try {
      const r = this.hw.getContentRange();  // 套件里的 Rect 没导出，与 ArkUI 的 Rect 组件同名，这里不写类型
      Log.i(`手写层内容范围 ${JSON.stringify(r)}`);
      if (r === undefined || r.right - r.left < 1 || r.bottom - r.top < 1) {
        this.setDoodleSnap(undefined, []);
        return;
      }
      const ui: UIContext = this.getUIContext();
      // 真机核对（2026-11-06）：范围是组件内 px；getThumbnail 返回的图与组件同大（2800×1401 px），
      // 横向是整宽、纵向从范围的 top 开始截，所以快照放在 (0, top)
      const pm: image.PixelMap = await this.hw.getThumbnail(r);
      const info: image.ImageInfo = pm.getImageInfoSync();
      Log.i(`手写层快照 ${info.size.width}x${info.size.height} px`);
      this.setDoodleSnap(pm, [0, ui.px2vp(r.top), ui.px2vp(info.size.width), ui.px2vp(info.size.height)]);
    } catch (e) {
      Log.w(`手写层快照失败 ${JSON.stringify(e)}`);
    }
  }

  private setDoodleSnap(pm: image.PixelMap | undefined, rect: number[]): void {
    const old: image.PixelMap | undefined = this.doodleSnap;
    this.doodleSnap = pm;
    this.doodleRect = rect;
    if (old !== undefined && old !== pm) {
      old.release();
    }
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
              if (!this.doodle) {
                this.snapDoodle();
              }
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
              .padding({ left: PAD_X, right: PAD_X, top: PAD_TOP, bottom: this.inkOpen ? this.inkPanelH() + 60 : 160 })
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
        // 手写层画在正文第一屏的位置上：手写时正文不滚，文字模式下笔迹快照跟着正文滚
        .enableScrollInteraction(!this.doodle)
        .onDidScroll(() => {
          this.scrollY = this.scroller.currentOffset().yOffset;
        })

        if (this.showTpl && !this.doodle) {
          this.templatePanel()
        }

        if (!this.doodle && this.doodleSnap !== undefined && this.doodleRect.length === 4) {
          Image(this.doodleSnap)
            .position({ x: this.doodleRect[0], y: this.doodleRect[1] - this.scrollY })
            .width(this.doodleRect[2])
            .height(this.doodleRect[3])
            .objectFit(ImageFit.Fill)
            .hitTestBehavior(HitTestMode.None)
        }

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
      .clip(true)  // 笔迹快照随正文上移时不盖到功能区上
      .onAreaChange((o: Area, n: Area) => {
        this.viewH = n.height as number;
        this.viewW = n.width as number;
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
    // 全屏：文档扫描 / 看大图
    .bindContentCover(this.cover.length > 0, this.coverContent(), {
      modalTransition: ModalTransition.DEFAULT,
      onDisappear: () => {
        this.cover = '';
      }
    })
  }
}
