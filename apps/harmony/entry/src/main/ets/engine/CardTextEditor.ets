/*
 * 卡片就地编辑（标题 + 正文一个编辑框，所见即所得）：
 *   - 打开时外层先把画布缩放到 100%、把卡片挪到上方，编辑框（系统 RichEditor）正好盖在卡片上，字号 / 行高 / 内边距与卡片相同，
 *     边写边长；第一行是标题（标题字号 / 颜色 / 字体 / 加粗），换行之后是正文（文字和行内公式混排）；
 *   - 默认用书写板代替键盘（RichEditor.customKeyboard + HandwritePad）：笔写完停笔自动识别成文字，公式写完点“识别”；
 *     书写板上“键盘”换成系统键盘，编辑框上方小条“书写”再换回来；
 *   - 选中几个字时，编辑框上方浮出格式条（字号 / 颜色 / 字体 / 粗斜体 / 下划线）只改这几个字；平时只有“书写 / 公式 / 完成”小条；
 *   - 点“完成”或点画布别处：外层用 CardTextSession.collect() 读回（getSpans），标题 + 样式 + 正文一次交给引擎（一步撤销）。
 * 依据（用到的接口都不高于 API 12）：
 *   RichEditor（customKeyboard / KeyboardOptions.supportAvoidance / RichEditorTextStyle.lineHeight 为 API 12）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 *   addImageSpan 的图片源支持 file:// 沙箱 URI（同 ImageSpan）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-imagespan
 */
import { common } from '@kit.AbilityKit';
import { FormulaImage, FormulaService } from './FormulaService';
import { CardInfo, RichRun } from './CanvasState';
import { HandwritePad } from './HandwritePad';
import { BODY_DEFAULT_SIZE, BODY_SIZES, ColorChoice, DEFAULT_FAMILY, FontChoice, TEXT_COLORS, TextStyles } from './TextStyles';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';

export const CARD_EDITOR_ID: string = 'motuCardEditor';
/** 编辑框上方小条 / 格式条的高度与间距（外层据此摆位置） */
export const CARD_BAR_H: number = 44;
export const CARD_BAR_GAP: number = 6;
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

/** 一次编辑：控制器、公式表、光标位置放在这里，外层（公式面板、完成 / 点别处）直接用它 */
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
  /** 当前（接着输入的）字号：新插的公式按它缩放 */
  fontPx: number = BODY_DEFAULT_SIZE;
  /** 点了正文里的公式（uri）/ “公式”（空串）：外层弹公式面板 */
  onFormulaTap: (uri: string) => void = (uri: string) => {
  };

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
    // 正文末尾的空行去掉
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

  /** 公式面板 / 手写公式识别确定：editUri 非空 = 替换那个公式；否则插在光标处（有选中就替换选中） */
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
    this.addFormula(img, tex, offset, this.fontPx);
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

  /** 书写识别出的文字 / 空格 / 换行插到光标处（有选中就替换选中） */
  insertText(text: string, style: RichEditorTextStyle): void {
    if (!this.loaded || text.length === 0) {
      return;
    }
    let at: number = this.selEnd;
    if (this.selEnd > this.selStart) {
      this.controller.deleteSpans({ start: this.selStart, end: this.selEnd });
      at = this.selStart;
    }
    this.controller.addTextSpan(text, { offset: at, style: style });
    this.setCaret(at + text.length);
  }

  backspace(): void {
    if (!this.loaded) {
      return;
    }
    if (this.selEnd > this.selStart) {
      this.controller.deleteSpans({ start: this.selStart, end: this.selEnd });
      this.setCaret(this.selStart);
    } else if (this.selEnd > 0) {
      this.controller.deleteSpans({ start: this.selEnd - 1, end: this.selEnd });
      this.setCaret(this.selEnd - 1);
    }
  }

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
}

/** 小条 / 格式条的一个按钮（子组件：@Builder 按值传的参数在状态变化后不会刷新） */
@Component
struct FmtBtn {
  @Prop icon: Resource;
  @Prop text: string = '';
  @Prop active: boolean = false;
  @Prop primary: boolean = false;
  @Prop textColor: string = '';
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 3 }) {
      SymbolGlyph(this.icon)
        .fontSize(19)
        .fontColor([this.primary ? Color.White : (this.active ? Colors.accent : Colors.textPrimary)])
      if (this.text.length > 0) {
        Text(this.text)
          .fontSize(14)
          .maxLines(1)
          .fontColor(this.primary ? Color.White :
            (this.textColor.length > 0 ? this.textColor : (this.active ? Colors.accent : Colors.textPrimary)))
      }
    }
    .height(34)
    .padding({ left: 9, right: 9 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.primary ? Colors.accent : (this.active ? Colors.accentSoft : Color.Transparent))
    .focusable(false)
    .accessibilityText(this.text)
    .onClick(() => this.onTap())
  }
}

@Component
export struct CardTextEditor {
  session: CardTextSession = new CardTextSession();
  /** 编辑框宽、最小高（= 卡片在 100% 下的宽高）、最大高（书写板上方放得下的高度） */
  @Prop editorW: number = 300;
  @Prop minH: number = 44;
  @Prop maxH: number = 400;
  /** 书写板高度 */
  @Prop padH: number = 300;
  /** 点“完成”：外层读回内容、收起编辑框 */
  onDone: () => void = () => {
  };
  @State private useKeyboard: boolean = false;
  @State private hasSel: boolean = false;
  @State private fontPx: number = BODY_DEFAULT_SIZE;
  @State private color: string = '';
  @State private family: string = '';
  @State private bold: boolean = false;
  @State private italic: boolean = false;
  @State private underline: boolean = false;
  @State private colorPop: boolean = false;
  @State private fontMenu: boolean = false;
  /** 光标所在是标题行 */
  private inTitle: boolean = true;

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

  // ---------------- 内容 ----------------

  private titleStyle(): RichEditorTextStyle {
    const i: CardInfo = this.session.info;
    const size: number = i.font_size > 0 ? i.font_size : TITLE_DEFAULT;
    return this.styleOf(size, i.title_color, i.title_font, i.title_bold, false, false, true);
  }

  private bodyDefault(): RichEditorTextStyle {
    return this.styleOf(BODY_DEFAULT_SIZE, '', '', false, false, false, false);
  }

  /** 放进初始内容：标题（标题样式）→ 换行 → 正文段（文字带样式，公式为图片段） */
  private async load(): Promise<void> {
    const s: CardTextSession = this.session;
    const c: RichEditorController = s.controller;
    const info: CardInfo = s.info;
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
          return;
        }
        s.addFormula(img, r.tex ?? '', -1, lastSize);
        continue;
      }
      const size: number = r.size !== undefined && r.size > 0 ? r.size : BODY_DEFAULT_SIZE;
      lastSize = size;
      c.addTextSpan(r.s ?? '', {
        style: this.styleOf(size, r.color ?? '', r.font ?? '', r.bold === true, r.italic === true, r.underline === true,
          false)
      });
    }
    s.initialJson = JSON.stringify(s.collect());
    s.loaded = true;
    // 光标：点标题进来放标题末尾，点正文 / “内容”进来放最后
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = c.getSpans();
    const end: number = spans.length > 0 ? (spans[spans.length - 1] as RichEditorTextSpanResult).spanPosition.spanRange[1] : 0;
    const at: number = s.part === 'title' ? info.title.length : end;
    c.setCaretOffset(at);
    s.selStart = at;
    s.selEnd = at;
    this.syncFromCaret();
    if (spans.length === 0) {
      c.setTypingStyle(this.titleStyle());
    }
    this.focusEditor(30);
  }

  private focusEditor(delay: number): void {
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(CARD_EDITOR_ID);
      } catch (e) {
        Log.w('卡片编辑框获取焦点失败');
      }
    }, delay);
  }

  private styleOf(size: number, color: string, family: string, bold: boolean, italic: boolean, underline: boolean,
    title: boolean): RichEditorTextStyle {
    return {
      fontSize: size,
      fontColor: color.length > 0 ? color : this.session.defaultColor,
      fontFamily: family.length > 0 ? family : DEFAULT_FAMILY,
      fontWeight: bold ? 700 : 400,
      fontStyle: italic ? FontStyle.Italic : FontStyle.Normal,
      decoration: { type: underline ? TextDecorationType.Underline : TextDecorationType.None },
      lineHeight: lineHeightOf(size, title)
    };
  }

  private typingStyle(): RichEditorTextStyle {
    return this.styleOf(this.fontPx, this.color, this.family, this.bold, this.italic, this.underline, this.inTitle);
  }

  /** 光标处的样式 → 状态，并设成接着输入的样式；行首（换行之后）跟后面的字，空的正文行用正文默认样式 */
  private syncFromCaret(): void {
    const s: CardTextSession = this.session;
    if (!s.loaded) {
      return;
    }
    const brk: number = s.firstBreak();
    this.inTitle = brk < 0 || s.selStart <= brk;
    const before: number = s.selEnd > s.selStart ? s.selStart : s.selStart - 1;
    let picked: boolean = false;
    const tryAt: (at: number) => boolean = (at: number): boolean => {
      if (at < 0) {
        return false;
      }
      for (const sp of s.controller.getSpans({ start: at, end: at + 1 })) {
        const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
        if (t.textStyle === undefined || typeof t.value !== 'string') {
          continue;
        }
        const ch: string = t.value.substring(t.offsetInSpan[0], t.offsetInSpan[1]);
        if (ch === '\n') {
          return false;
        }
        const r: RichRun = s.textRun(ch, t.textStyle);
        this.fontPx = Math.round(t.textStyle.fontSize * 10) / 10;
        this.color = r.color ?? '';
        this.family = r.font ?? '';
        this.bold = r.bold === true;
        this.italic = r.italic === true;
        this.underline = r.underline === true;
        return true;
      }
      return false;
    };
    picked = tryAt(before) || (s.selEnd === s.selStart && tryAt(s.selStart));
    if (!picked) {
      // 空行：标题行用标题样式，正文行用正文默认
      const st: RichEditorTextStyle = this.inTitle ? this.titleStyle() : this.bodyDefault();
      this.fontPx = typeof st.fontSize === 'number' ? st.fontSize as number : BODY_DEFAULT_SIZE;
      this.color = this.inTitle ? s.info.title_color : '';
      this.family = this.inTitle ? s.info.title_font : '';
      this.bold = this.inTitle && s.info.title_bold;
      this.italic = false;
      this.underline = false;
    }
    s.fontPx = this.fontPx;
    s.controller.setTypingStyle(this.typingStyle());
  }

  /** 改样式：有选区改选区，同时设成接着输入的样式 */
  private applyStyle(style: RichEditorTextStyle): void {
    const s: CardTextSession = this.session;
    if (s.selEnd > s.selStart) {
      s.controller.updateSpanStyle({ start: s.selStart, end: s.selEnd, textStyle: style });
    }
    s.fontPx = this.fontPx;
    s.controller.setTypingStyle(this.typingStyle());
  }

  private stepSize(dir: number): void {
    let i: number = 0;
    while (i < BODY_SIZES.length - 1 && BODY_SIZES[i] < this.fontPx - 0.05) {
      i++;
    }
    if (dir > 0 && BODY_SIZES[i] <= this.fontPx + 0.05) {
      i = Math.min(BODY_SIZES.length - 1, i + 1);
    } else if (dir < 0) {
      i = Math.max(0, i - 1);
    }
    this.fontPx = BODY_SIZES[i];
    this.applyStyle({ fontSize: this.fontPx, lineHeight: lineHeightOf(this.fontPx, this.inTitle) });
  }

  // ---------------- 书写板 / 键盘 ----------------

  private setKeyboard(on: boolean): void {
    if (this.useKeyboard === on) {
      return;
    }
    try {
      this.session.controller.stopEditing();
    } catch (e) {
      Log.w('收起输入失败');
    }
    this.useKeyboard = on;
    this.focusEditor(120);
  }

  private onPadKey(k: string): void {
    const s: CardTextSession = this.session;
    if (k === 'space') {
      s.insertText(' ', this.typingStyle());
    } else if (k === 'enter') {
      s.insertText('\n', this.typingStyle());
    } else if (k === 'backspace') {
      s.backspace();
    } else if (k === 'keyboard') {
      this.setKeyboard(true);
    } else if (k === 'done') {
      this.onDone();
    }
  }

  private async onLatex(tex: string): Promise<void> {
    const ok: boolean = await this.session.insertFormula(tex, '');
    if (!ok) {
      Log.w(`手写公式插入失败 ${tex}`);
    }
  }

  @Builder
  padBuilder() {
    HandwritePad({
      padH: this.padH,
      onText: (t: string) => this.session.insertText(t, this.typingStyle()),
      onLatex: (tex: string) => {
        this.onLatex(tex);
      },
      onKey: (k: string) => this.onPadKey(k)
    })
  }

  // ---------------- 界面 ----------------

  private fontItems(): Array<MenuElement> {
    const out: Array<MenuElement> = [];
    TextStyles.fonts().forEach((f: FontChoice) => {
      out.push({
        value: (this.family === f.family ? '✓ ' : '') + f.label,
        action: () => {
          this.fontMenu = false;
          this.family = f.family;
          this.applyStyle({ fontFamily: f.family.length > 0 ? f.family : DEFAULT_FAMILY });
        }
      });
    });
    return out;
  }

  @Builder
  colorPanel() {
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(TEXT_COLORS, (c: ColorChoice) => {
        Column({ space: 2 }) {
          Stack() {
            Circle()
              .width(28)
              .height(28)
              .fill(c.hex.length > 0 ? c.hex : this.session.defaultColor)
            if (this.color === c.hex) {
              SymbolGlyph($r('sys.symbol.checkmark'))
                .fontSize(16)
                .fontColor([Color.White])
            }
          }
          Text(c.label)
            .fontSize(10)
            .fontColor(Colors.textSecondary)
        }
        .margin(6)
        .onClick(() => {
          this.colorPop = false;
          this.color = c.hex;
          this.applyStyle({ fontColor: c.hex.length > 0 ? c.hex : this.session.defaultColor });
        })
      }, (c: ColorChoice) => c.label)
    }
    .width(220)
    .padding(8)
  }

  /** 选中几个字时：格式条（只改选中的字） */
  @Builder
  formatBar() {
    Row({ space: 1 }) {
      FmtBtn({ icon: $r('sys.symbol.character_upper_minus'), onTap: () => this.stepSize(-1) })
      Text(`${this.fontPx}`)
        .fontSize(14)
        .width(28)
        .textAlign(TextAlign.Center)
        .fontColor(Colors.textPrimary)
      FmtBtn({ icon: $r('sys.symbol.character_upper_plus'), onTap: () => this.stepSize(1) })
      Column() {
        FmtBtn({
          icon: $r('sys.symbol.paintpalette'), text: '颜色', active: this.color.length > 0, textColor: this.color,
          onTap: () => {
            this.colorPop = true;
          }
        })
      }
      .bindPopup(this.colorPop, {
        builder: this.colorPanel(),
        placement: Placement.Bottom,
        onStateChange: (e) => {
          if (!e.isVisible) {
            this.colorPop = false;
          }
        }
      })
      Column() {
        FmtBtn({
          icon: $r('sys.symbol.textformat'), text: TextStyles.fontLabel(this.family), active: this.family.length > 0,
          onTap: () => {
            this.fontMenu = true;
          }
        })
      }
      .bindMenu(this.fontMenu, this.fontItems(), {
        onDisappear: () => {
          this.fontMenu = false;
        }
      })
      FmtBtn({
        icon: $r('sys.symbol.bold'), active: this.bold,
        onTap: () => {
          this.bold = !this.bold;
          this.applyStyle({ fontWeight: this.bold ? 700 : 400 });
        }
      })
      FmtBtn({
        icon: $r('sys.symbol.italic'), active: this.italic,
        onTap: () => {
          this.italic = !this.italic;
          this.applyStyle({ fontStyle: this.italic ? FontStyle.Italic : FontStyle.Normal });
        }
      })
      FmtBtn({
        icon: $r('sys.symbol.underline'), active: this.underline,
        onTap: () => {
          this.underline = !this.underline;
          this.applyStyle({ decoration: { type: this.underline ? TextDecorationType.Underline : TextDecorationType.None } });
        }
      })
    }
    .height(CARD_BAR_H)
    .padding({ left: 4, right: 4 })
    .borderRadius(Radius.pill)
    .backgroundColor(Colors.bgContent)
    .shadow({ radius: 14, color: Colors.shadowPop, offsetY: 3 })
  }

  /** 平时：书写 / 键盘切换、键盘公式、完成 */
  @Builder
  miniBar() {
    Row({ space: 2 }) {
      if (this.useKeyboard) {
        FmtBtn({ icon: $r('sys.symbol.pencil_tip'), text: '书写', onTap: () => this.setKeyboard(false) })
      } else {
        FmtBtn({ icon: $r('sys.symbol.keyboard'), text: '键盘', onTap: () => this.setKeyboard(true) })
      }
      FmtBtn({ icon: $r('sys.symbol.square_root'), text: '公式', onTap: () => this.session.onFormulaTap('') })
      FmtBtn({ icon: $r('sys.symbol.checkmark'), text: '完成', primary: true, onTap: () => this.onDone() })
    }
    .height(CARD_BAR_H)
    .padding({ left: 4, right: 5 })
    .borderRadius(Radius.pill)
    .backgroundColor(Colors.bgContent)
    .shadow({ radius: 14, color: Colors.shadowPop, offsetY: 3 })
  }

  build() {
    Column({ space: CARD_BAR_GAP }) {
      if (this.hasSel) {
        this.formatBar()
      } else {
        this.miniBar()
      }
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
        .customKeyboard(this.useKeyboard ? undefined : this.padBuilder(), { supportAvoidance: true })
        .onReady(() => {
          this.load();
        })
        .onSelectionChange((r: RichEditorRange) => {
          const s: CardTextSession = this.session;
          let a: number = r.start ?? 0;
          let b: number = r.end ?? a;
          if (b < a) {
            const t: number = a;
            a = b;
            b = t;
          }
          // 位置没变（重新获焦、弹出颜色面板后回来等）不跟随光标：否则刚点的“粗体 / 颜色”会被光标前那个字的样式盖掉
          const moved: boolean = a !== s.selStart || b !== s.selEnd;
          s.selStart = a;
          s.selEnd = b;
          this.hasSel = b > a;
          if (moved) {
            this.syncFromCaret();
          }
        })
    }
    .alignItems(HorizontalAlign.Start)
  }
}
