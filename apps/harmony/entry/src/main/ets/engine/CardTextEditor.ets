/*
 * 卡片就地编辑（标题 + 正文一个编辑框，所见即所得）：
 *   - 视角不动：编辑框（系统 RichEditor）按画布当前缩放比例盖在卡片上（scale），字号 / 行高 / 内边距与卡片相同，边写边长；
 *     第一行是标题（标题字号 / 颜色 / 字体 / 加粗），换行之后是正文（文字和行内公式混排）；
 *   - 文字用系统输入法（小艺输入法自带手写键盘，认连笔中文）；公式走公式面板（键盘 / 手写，写完手动点“插入”）；
 *   - 格式（字号 / 颜色 / 字体 / 粗斜体 / 下划线）在笔记通用工具栏“开始”里：有选中改选中，没选中设成接着写的样式；
 *     格式状态在 CardTextSession 里，工具栏经外层调 session.format()；
 *   - 点工具栏“完成”或点画布别处：外层用 CardTextSession.collect() 读回（getSpans），标题 + 样式 + 正文一次交给引擎（一步撤销）。
 * 依据（用到的接口都不高于 API 12）：
 *   RichEditor（RichEditorTextStyle.lineHeight 为 API 12）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 *   addImageSpan 的图片源支持 file:// 沙箱 URI（同 ImageSpan）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-imagespan
 */
import { common } from '@kit.AbilityKit';
import { FormulaImage, FormulaService } from './FormulaService';
import { CardInfo, RichRun } from './CanvasState';
import { BODY_DEFAULT_SIZE, BODY_SIZES, DEFAULT_FAMILY, TextStyles } from './TextStyles';
import { Colors } from '../design/Tokens';
import { Log } from '../common/Log';

export const CARD_EDITOR_ID: string = 'motuCardEditor';
/** 卡片的内边距（与引擎 card_canvas.cpp kBar + kPadL / kPadR / kPadY 一致），编辑框文字与卡片上的字对齐 */
const PAD_L: number = 15;
const PAD_R: number = 12;
const PAD_Y: number = 10;
const TITLE_DEFAULT: number = 15;

/** 正文里的一条行内公式（按图片段的 URI 找回 LaTeX） */
export class InlineFormula {
  tex: string;
  key: string;
  w: number;
  h: number;

  constructor(tex: string, key: string, w: number, h: number) {
    this.tex = tex;
    this.key = key;
    this.w = w;
    this.h = h;
  }
}

/** 读回的卡片文字：标题 + 标题样式 + 正文段 */
export class CardText {
  title: string = '';
  size: number = TITLE_DEFAULT;
  color: string = '';
  font: string = '';
  bold: boolean = false;
  runs: RichRun[] = [];
}

/** 当前（光标处 / 接着写的）文字格式：工具栏“开始”显示它 */
export class TextFormat {
  size: number = BODY_DEFAULT_SIZE;
  color: string = '';
  font: string = '';
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
}

/** 字重读回：可能是 100–900，也可能是枚举序号（W100…W900 = 0…8、BOLD 9、BOLDER 11） */
function isBold(w: number | undefined): boolean {
  if (w === undefined) {
    return false;
  }
  return w >= 600 || (w >= 5 && w <= 9) || w === 11;
}

/** 行高：标题按卡片 15 → 22 的比例，正文 1.35 倍（与引擎一致） */
function lineHeightOf(size: number, title: boolean): number {
  return title ? Math.round(size * 22 / 15) : Math.round(size * 1.35 * 10) / 10;
}

/** 一次编辑：控制器、公式表、光标位置、当前格式都在这里；工具栏 / 公式面板 / 完成经外层直接用它 */
export class CardTextSession {
  controller: RichEditorController = new RichEditorController();
  formulas: Map<string, InlineFormula> = new Map<string, InlineFormula>();
  info: CardInfo = new CardInfo();
  /** 打开时光标放在哪：title = 标题末尾；body = 全部末尾 */
  part: string = 'title';
  /** 初始内容已全部放进编辑器（没放完不回写，免得把内容写丢） */
  loaded: boolean = false;
  /** 放完初始内容时读回的结果（关闭时一样就不回写） */
  initialJson: string = '';
  /** 默认文字色（主题 text_primary 解析出的 "#RRGGBB"），读回时等于它的存成“默认” */
  defaultColor: string = '#0F172A';
  selStart: number = 0;
  selEnd: number = 0;
  fmt: TextFormat = new TextFormat();
  /** 光标在标题行 */
  inTitle: boolean = true;
  /** 点了正文里的公式（uri）：外层弹公式面板 */
  onFormulaTap: (uri: string) => void = (uri: string) => {
  };
  /** 格式变了（光标移动 / 工具栏改了）：外层刷新工具栏 */
  onFormat: (f: TextFormat) => void = (f: TextFormat) => {
  };

  // ---------------- 读回 ----------------

  textRun(value: string, st: RichEditorTextStyleResult): RichRun {
    const r: RichRun = new RichRun();
    r.t = 'text';
    r.s = value;
    const size: number = Math.round(st.fontSize * 10) / 10;
    if (Math.abs(size - BODY_DEFAULT_SIZE) > 0.05) {
      r.size = size;
    }
    const color: string = TextStyles.normColor(st.fontColor);
    if (color.length > 0 && color !== this.defaultColor) {
      r.color = color;
    }
    const fam: string = TextStyles.normFamily(st.fontFamily);
    if (fam.length > 0) {
      r.font = fam;
    }
    if (isBold(st.fontWeight)) {
      r.bold = true;
    }
    if (st.fontStyle === FontStyle.Italic) {
      r.italic = true;
    }
    if (st.decoration !== undefined && st.decoration.type === TextDecorationType.Underline) {
      r.underline = true;
    }
    return r;
  }

  formulaOf(uri: string): InlineFormula | undefined {
    const f: InlineFormula | undefined = this.formulas.get(uri);
    if (f !== undefined) {
      return f;
    }
    const name: string = uri.substring(uri.lastIndexOf('/') + 1).replace('.png', '');
    for (const v of this.formulas.values()) {
      if (v.key === name) {
        return v;
      }
    }
    return undefined;
  }

  /** 读回：第一个换行之前是标题（标题样式取第一个字），之后是正文；公式不进标题（遇到公式标题就到此为止） */
  collect(): CardText {
    const out: CardText = new CardText();
    let inTitle: boolean = true;
    let styled: boolean = false;
    for (const sp of this.controller.getSpans()) {
      const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (t.textStyle !== undefined && typeof t.value === 'string') {
        let v: string = t.value;
        if (inTitle) {
          if (!styled) {
            styled = true;
            const r: RichRun = this.textRun('x', t.textStyle);
            out.size = Math.round(t.textStyle.fontSize);
            out.color = r.color ?? '';
            out.font = r.font ?? '';
            out.bold = r.bold === true;
          }
          const nl: number = v.indexOf('\n');
          out.title += nl >= 0 ? v.substring(0, nl) : v;
          if (nl < 0) {
            continue;
          }
          inTitle = false;
          v = v.substring(nl + 1);
          if (v.length === 0) {
            continue;
          }
        }
        out.runs.push(this.textRun(v, t.textStyle));
        continue;
      }
      const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
      const uri: string = typeof im.valueResourceStr === 'string' ? im.valueResourceStr as string : '';
      const f: InlineFormula | undefined = this.formulaOf(uri);
      if (f === undefined) {
        Log.w(`卡片里认不出的图片段 ${uri}`);
        continue;
      }
      inTitle = false;
      const r: RichRun = new RichRun();
      r.t = 'math';
      r.tex = f.tex;
      r.key = f.key;
      r.w = f.w;
      r.h = f.h;
      out.runs.push(r);
    }
    out.title = out.title.trim();
    while (out.runs.length > 0) {
      const last: RichRun = out.runs[out.runs.length - 1];
      if (last.t !== 'text') {
        break;
      }
      const s: string = (last.s ?? '').replace(/\s+$/, '');
      if (s.length > 0) {
        last.s = s;
        break;
      }
      out.runs.pop();
    }
    return out;
  }

  // ---------------- 放内容 ----------------

  styleOf(size: number, color: string, family: string, bold: boolean, italic: boolean, underline: boolean,
    title: boolean): RichEditorTextStyle {
    return {
      fontSize: size,
      fontColor: color.length > 0 ? color : this.defaultColor,
      fontFamily: family.length > 0 ? family : DEFAULT_FAMILY,
      fontWeight: bold ? 700 : 400,
      fontStyle: italic ? FontStyle.Italic : FontStyle.Normal,
      decoration: { type: underline ? TextDecorationType.Underline : TextDecorationType.None },
      lineHeight: lineHeightOf(size, title)
    };
  }

  titleStyle(): RichEditorTextStyle {
    const i: CardInfo = this.info;
    const size: number = i.font_size > 0 ? i.font_size : TITLE_DEFAULT;
    return this.styleOf(size, i.title_color, i.title_font, i.title_bold, false, false, true);
  }

  typingStyle(): RichEditorTextStyle {
    const f: TextFormat = this.fmt;
    return this.styleOf(f.size, f.color, f.font, f.bold, f.italic, f.underline, this.inTitle);
  }

  /** 行内公式的图片段；offset < 0 = 加到最后；按所在文字字号缩放（公式图按 15 号字渲染） */
  addFormula(img: FormulaImage, tex: string, offset: number, fontSize: number): void {
    const uri: string = FormulaService.fileUriOf(img.key);
    if (uri.length === 0) {
      return;
    }
    this.formulas.set(uri, new InlineFormula(tex, img.key, img.w, img.h));
    const k: number = fontSize / 15;
    const opt: RichEditorImageSpanOptions = {
      imageStyle: {
        size: [img.w * k, img.h * k],
        verticalAlign: ImageSpanAlignment.CENTER,
        objectFit: ImageFit.Contain
      },
      gesture: {
        onClick: () => this.onFormulaTap(uri)
      }
    };
    if (offset >= 0) {
      opt.offset = offset;
    }
    this.controller.addImageSpan(uri, opt);
  }

  /** 放进初始内容：标题（标题样式）→ 换行 → 正文段（文字带样式，公式为图片段）；成功返回 true */
  async load(): Promise<boolean> {
    const c: RichEditorController = this.controller;
    const info: CardInfo = this.info;
    if (info.title.length > 0) {
      c.addTextSpan(info.title, { style: this.titleStyle() });
    }
    const runs: RichRun[] = info.rich ?? [];
    if (runs.length > 0) {
      c.addTextSpan('\n', { style: this.titleStyle() });
    }
    let lastSize: number = BODY_DEFAULT_SIZE;
    for (const r of runs) {
      if (r.t === 'math') {
        const img: FormulaImage | undefined = await FormulaService.ensureFile(r.tex ?? '');
        if (img === undefined) {
          Log.e(`卡片公式渲染失败，不回写以免丢内容：${r.tex}`);
          return false;
        }
        this.addFormula(img, r.tex ?? '', -1, lastSize);
        continue;
      }
      const size: number = r.size !== undefined && r.size > 0 ? r.size : BODY_DEFAULT_SIZE;
      lastSize = size;
      c.addTextSpan(r.s ?? '', {
        style: this.styleOf(size, r.color ?? '', r.font ?? '', r.bold === true, r.italic === true, r.underline === true,
          false)
      });
    }
    this.initialJson = JSON.stringify(this.collect());
    this.loaded = true;
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = c.getSpans();
    const end: number = spans.length > 0 ? (spans[spans.length - 1] as RichEditorTextSpanResult).spanPosition.spanRange[1] : 0;
    const at: number = this.part === 'title' ? info.title.length : end;
    c.setCaretOffset(at);
    this.selStart = at;
    this.selEnd = at;
    this.syncFromCaret();
    if (spans.length === 0) {
      c.setTypingStyle(this.titleStyle());
    }
    return true;
  }

  // ---------------- 公式 ----------------

  findImage(uri: string): number {
    let best: number = -1;
    let bestD: number = Number.MAX_VALUE;
    for (const sp of this.controller.getSpans()) {
      const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
      if (im.imageStyle === undefined || im.valueResourceStr !== uri) {
        continue;
      }
      const p: number = im.spanPosition.spanRange[0];
      const d: number = Math.abs(p - this.selEnd);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  private setCaret(at: number): void {
    this.controller.setCaretOffset(at);
    this.selStart = at;
    this.selEnd = at;
  }

  /** 公式面板“插入”：editUri 非空 = 替换那个公式；否则插在光标处（有选中就替换选中） */
  async insertFormula(tex: string, editUri: string): Promise<boolean> {
    if (!this.loaded) {
      return false;
    }
    const img: FormulaImage | undefined = await FormulaService.ensureFile(tex);
    if (img === undefined) {
      return false;
    }
    let offset: number = this.selEnd;
    if (editUri.length > 0) {
      const pos: number = this.findImage(editUri);
      if (pos >= 0) {
        this.controller.deleteSpans({ start: pos, end: pos + 1 });
        offset = pos;
      }
    } else if (this.selEnd > this.selStart) {
      this.controller.deleteSpans({ start: this.selStart, end: this.selEnd });
      offset = this.selStart;
    }
    this.addFormula(img, tex, offset, this.fmt.size);
    this.setCaret(offset + 1);
    return true;
  }

  removeFormula(uri: string): void {
    if (!this.loaded || uri.length === 0) {
      return;
    }
    const pos: number = this.findImage(uri);
    if (pos >= 0) {
      this.controller.deleteSpans({ start: pos, end: pos + 1 });
    }
  }

  // ---------------- 格式 ----------------

  /** 第一个换行的位置（标题与正文的分界），没有为 -1 */
  firstBreak(): number {
    for (const sp of this.controller.getSpans()) {
      const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (t.textStyle !== undefined && typeof t.value === 'string') {
        const nl: number = t.value.indexOf('\n');
        if (nl >= 0) {
          return t.spanPosition.spanRange[0] + nl;
        }
      }
    }
    return -1;
  }

  /** 选区变化（编辑框回调）：位置真变了才跟随光标（重新获焦等不算，免得刚点的样式被盖掉） */
  onSelection(a: number, b: number): void {
    if (b < a) {
      const t: number = a;
      a = b;
      b = t;
    }
    const moved: boolean = a !== this.selStart || b !== this.selEnd;
    this.selStart = a;
    this.selEnd = b;
    if (moved) {
      this.syncFromCaret();
    }
  }

  /** 光标处的样式 → fmt，并设成接着输入的样式；行首（换行之后）跟后面的字，空行：标题行用标题样式，正文行用正文默认 */
  syncFromCaret(): void {
    if (!this.loaded) {
      return;
    }
    const brk: number = this.firstBreak();
    this.inTitle = brk < 0 || this.selStart <= brk;
    const f: TextFormat = new TextFormat();
    const tryAt: (at: number) => boolean = (at: number): boolean => {
      if (at < 0) {
        return false;
      }
      for (const sp of this.controller.getSpans({ start: at, end: at + 1 })) {
        const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
        if (t.textStyle === undefined || typeof t.value !== 'string') {
          continue;
        }
        const ch: string = t.value.substring(t.offsetInSpan[0], t.offsetInSpan[1]);
        if (ch === '\n') {
          return false;
        }
        const r: RichRun = this.textRun(ch, t.textStyle);
        f.size = Math.round(t.textStyle.fontSize * 10) / 10;
        f.color = r.color ?? '';
        f.font = r.font ?? '';
        f.bold = r.bold === true;
        f.italic = r.italic === true;
        f.underline = r.underline === true;
        return true;
      }
      return false;
    };
    const before: number = this.selEnd > this.selStart ? this.selStart : this.selStart - 1;
    const picked: boolean = tryAt(before) || (this.selEnd === this.selStart && tryAt(this.selStart));
    if (!picked) {
      if (this.inTitle) {
        f.size = this.info.font_size > 0 ? this.info.font_size : TITLE_DEFAULT;
        f.color = this.info.title_color;
        f.font = this.info.title_font;
        f.bold = this.info.title_bold;
      } else {
        f.size = BODY_DEFAULT_SIZE;
      }
    }
    this.fmt = f;
    this.controller.setTypingStyle(this.typingStyle());
    this.onFormat(this.fmt);
  }

  /** 改样式：有选区改选区，同时设成接着输入的样式 */
  private applyStyle(style: RichEditorTextStyle): void {
    if (this.selEnd > this.selStart) {
      this.controller.updateSpanStyle({ start: this.selStart, end: this.selEnd, textStyle: style });
    }
    this.controller.setTypingStyle(this.typingStyle());
    this.onFormat(this.fmt);
  }

  /** 工具栏“开始”：size（value +1 / -1）| color（"#RRGGBB" / 空 = 默认）| font（空 = 默认）| bold / italic / underline（切换） */
  format(op: string, value: string | number): void {
    if (!this.loaded) {
      return;
    }
    const f: TextFormat = this.fmt;
    if (op === 'size') {
      const dir: number = Number(value) > 0 ? 1 : -1;
      let i: number = 0;
      while (i < BODY_SIZES.length - 1 && BODY_SIZES[i] < f.size - 0.05) {
        i++;
      }
      if (dir > 0 && BODY_SIZES[i] <= f.size + 0.05) {
        i = Math.min(BODY_SIZES.length - 1, i + 1);
      } else if (dir < 0) {
        i = Math.max(0, i - 1);
      }
      f.size = BODY_SIZES[i];
      this.applyStyle({ fontSize: f.size, lineHeight: lineHeightOf(f.size, this.inTitle) });
    } else if (op === 'color') {
      f.color = String(value);
      this.applyStyle({ fontColor: f.color.length > 0 ? f.color : this.defaultColor });
    } else if (op === 'font') {
      f.font = String(value);
      this.applyStyle({ fontFamily: f.font.length > 0 ? f.font : DEFAULT_FAMILY });
    } else if (op === 'bold') {
      f.bold = !f.bold;
      this.applyStyle({ fontWeight: f.bold ? 700 : 400 });
    } else if (op === 'italic') {
      f.italic = !f.italic;
      this.applyStyle({ fontStyle: f.italic ? FontStyle.Italic : FontStyle.Normal });
    } else if (op === 'underline') {
      f.underline = !f.underline;
      this.applyStyle({ decoration: { type: f.underline ? TextDecorationType.Underline : TextDecorationType.None } });
    }
  }
}

/** 编辑框：盖在卡片上，按画布缩放比例缩放（视角不动）；格式和按钮都在笔记通用工具栏里 */
@Component
export struct CardTextEditor {
  session: CardTextSession = new CardTextSession();
  /** 画布缩放（外层把本组件放在卡片左上角） */
  @Prop zoom: number = 1;
  /** 卡片在 100% 下的宽、最小高；最大高（超出滚动） */
  @Prop editorW: number = 300;
  @Prop minH: number = 44;
  @Prop maxH: number = 600;

  aboutToAppear(): void {
    try {
      const ctx: common.Context = this.getUIContext().getHostContext() as common.Context;
      const argb: number = ctx.resourceManager.getColorSync($r('app.color.text_primary').id);
      const c: string = TextStyles.normColor(argb);
      if (c.length > 0) {
        this.session.defaultColor = c;
      }
    } catch (e) {
      Log.w(`默认文字色解析失败 ${JSON.stringify(e)}`);
    }
  }

  private async load(): Promise<void> {
    if (await this.session.load()) {
      setTimeout(() => {
        try {
          this.getUIContext().getFocusController().requestFocus(CARD_EDITOR_ID);
        } catch (e) {
          Log.w('卡片编辑框获取焦点失败');
        }
      }, 30);
    }
  }

  build() {
    RichEditor({ controller: this.session.controller })
      .id(CARD_EDITOR_ID)
      .placeholder('写标题；换行后写正文', { fontColor: Colors.textTertiary })
      .width(this.editorW)
      .constraintSize({ minHeight: this.minH, maxHeight: this.maxH })
      .padding({ left: PAD_L, right: PAD_R, top: PAD_Y, bottom: PAD_Y })
      .backgroundColor(Colors.bgContent)
      .borderRadius(10)
      .border({ width: 1.5, color: Colors.accent, radius: 10 })
      .caretColor(Colors.accent)
      .scale({ x: this.zoom, y: this.zoom, centerX: 0, centerY: 0 })
      .onReady(() => {
        this.load();
      })
      .onSelectionChange((r: RichEditorRange) => {
        const a: number = r.start ?? 0;
        this.session.onSelection(a, r.end ?? a);
      })
  }
}
