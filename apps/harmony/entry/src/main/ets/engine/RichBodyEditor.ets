/*
 * 卡片正文编辑器（“卡片内容”面板）：系统富文本组件 RichEditor，文字和行内公式混排。
 *   - 选中文字后点格式栏改字号 / 颜色 / 字体 / 粗体 / 斜体 / 下划线（updateSpanStyle）；没选中时设成接着输入的样式
 *     （setTypingStyle）；光标挪到哪，格式栏就显示哪里的样式；
 *   - “公式”：在光标处插入行内公式（MathLive 编辑 → MathJax 渲染成 PNG，cacheDir/formula/<key>.png 作图片段）；
 *     点正文里的公式 = 修改 / 删除它；
 *   - 面板关闭时外层用 RichBodySession.collect() 读回所有段（getSpans）交给引擎 set_card {rich}，
 *     引擎按系统排版（Native Drawing 文字样式段 + 公式占位）画在卡片上。
 * 依据（用到的接口都不高于 API 12）：
 *   RichEditor https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 *   addImageSpan 的图片源支持 file:// 沙箱 URI（同 ImageSpan）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-imagespan
 */
import { common } from '@kit.AbilityKit';
import { FormulaEditor } from './FormulaEditor';
import { FormulaImage, FormulaService } from './FormulaService';
import { RichRun } from './CanvasState';
import { BODY_DEFAULT_SIZE, BODY_SIZES, ColorChoice, DEFAULT_FAMILY, FontChoice, TEXT_COLORS, TextStyles } from './TextStyles';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';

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

/** 一次编辑：控制器和公式表放在外层，面板关闭（onWillDisappear）时外层读回内容 */
export class RichBodySession {
  controller: RichEditorController = new RichEditorController();
  formulas: Map<string, InlineFormula> = new Map<string, InlineFormula>();
  /** 初始内容已全部放进编辑器（没放完不回写，免得把内容写丢） */
  loaded: boolean = false;
  /** 放完初始内容时读回的结果（关闭时一样就不回写） */
  initialJson: string = '';
  /** 默认文字色（主题 text_primary 解析出的 "#RRGGBB"），读回时等于它的存成“默认” */
  defaultColor: string = '#0F172A';

  /** 字重读回：可能是 100–900，也可能是枚举序号（W100…W900 = 0…8、BOLD 9、BOLDER 11） */
  static isBold(w: number | undefined): boolean {
    if (w === undefined) {
      return false;
    }
    return w >= 600 || (w >= 5 && w <= 9) || w === 11;
  }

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
    if (RichBodySession.isBold(st.fontWeight)) {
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
    // URI 读回时可能被规范化：按文件名里的 key 再找
    const name: string = uri.substring(uri.lastIndexOf('/') + 1).replace('.png', '');
    for (const v of this.formulas.values()) {
      if (v.key === name) {
        return v;
      }
    }
    return undefined;
  }

  /** 读回所有段 */
  collect(): RichRun[] {
    const out: RichRun[] = [];
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = this.controller.getSpans();
    for (const sp of spans) {
      const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (t.textStyle !== undefined && typeof t.value === 'string') {
        out.push(this.textRun(t.value, t.textStyle));
        continue;
      }
      const im: RichEditorImageSpanResult = sp as RichEditorImageSpanResult;
      const uri: string = typeof im.valueResourceStr === 'string' ? im.valueResourceStr as string : '';
      const f: InlineFormula | undefined = this.formulaOf(uri);
      if (f === undefined) {
        Log.w(`正文里认不出的图片段 ${uri}`);
        continue;
      }
      const r: RichRun = new RichRun();
      r.t = 'math';
      r.tex = f.tex;
      r.key = f.key;
      r.w = f.w;
      r.h = f.h;
      out.push(r);
    }
    return out;
  }
}

/** 格式栏的一个按钮（子组件：@Builder 按值传的参数在状态变化后不会刷新） */
@Component
struct FmtBtn {
  @Prop icon: Resource;
  @Prop text: string = '';
  @Prop active: boolean = false;
  @Prop textColor: string = '';
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 3 }) {
      SymbolGlyph(this.icon)
        .fontSize(20)
        .fontColor([this.active ? Colors.accent : Colors.textPrimary])
      if (this.text.length > 0) {
        Text(this.text)
          .fontSize(14)
          .maxLines(1)
          .fontColor(this.textColor.length > 0 ? this.textColor : (this.active ? Colors.accent : Colors.textPrimary))
      }
    }
    .height(36)
    .padding({ left: 9, right: 9 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .focusable(false)
    .accessibilityText(this.text)
    .onClick(() => this.onTap())
  }
}

const BAR_H: number = 48;

@Component
export struct RichBodyEditor {
  session: RichBodySession = new RichBodySession();
  initial: RichRun[] = [];
  @Prop contentHeight: number = 480;
  assetsRoot: string = '';
  /** 点“完成”：外层关面板（关的时候读回内容） */
  onDone: () => void = () => {
  };
  @State private fontPx: number = BODY_DEFAULT_SIZE;
  @State private color: string = '';
  @State private family: string = '';
  @State private bold: boolean = false;
  @State private italic: boolean = false;
  @State private underline: boolean = false;
  @State private colorPop: boolean = false;
  @State private fontMenu: boolean = false;
  @State private formulaOpen: boolean = false;
  @State private formulaInit: string = '';
  /** 正在改的公式（图片段 URI）；空 = 插入新公式 */
  private editUri: string = '';
  private selStart: number = 0;
  private selEnd: number = 0;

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

  /** 把初始内容放进编辑器：文字段带样式，公式段换成图片段（PNG 不在缓存里就先渲染） */
  private async load(): Promise<void> {
    const c: RichEditorController = this.session.controller;
    let lastSize: number = BODY_DEFAULT_SIZE;
    for (const r of this.initial) {
      if (r.t === 'math') {
        const img: FormulaImage | undefined = await FormulaService.ensureFile(r.tex ?? '');
        if (img === undefined) {
          Log.e(`正文公式渲染失败，不回写以免丢内容：${r.tex}`);
          return;
        }
        this.addFormula(img, r.tex ?? '', -1, lastSize);
        continue;
      }
      const size: number = r.size !== undefined && r.size > 0 ? r.size : BODY_DEFAULT_SIZE;
      lastSize = size;
      c.addTextSpan(r.s ?? '', {
        style: this.styleOf(size, r.color ?? '', r.font ?? '', r.bold === true, r.italic === true, r.underline === true)
      });
    }
    this.session.initialJson = JSON.stringify(this.session.collect());
    this.session.loaded = true;
    // 光标放到最后
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = c.getSpans();
    const end: number = spans.length > 0 ? (spans[spans.length - 1] as RichEditorTextSpanResult).spanPosition.spanRange[1] : 0;
    c.setCaretOffset(end);
    this.selStart = end;
    this.selEnd = end;
    this.syncFromCaret();
  }

  private styleOf(size: number, color: string, family: string, bold: boolean, italic: boolean,
    underline: boolean): RichEditorTextStyle {
    return {
      fontSize: size,
      fontColor: color.length > 0 ? color : this.session.defaultColor,
      fontFamily: family.length > 0 ? family : DEFAULT_FAMILY,
      fontWeight: bold ? 700 : 400,
      fontStyle: italic ? FontStyle.Italic : FontStyle.Normal,
      decoration: { type: underline ? TextDecorationType.Underline : TextDecorationType.None }
    };
  }

  private typingStyle(): RichEditorTextStyle {
    return this.styleOf(this.fontPx, this.color, this.family, this.bold, this.italic, this.underline);
  }

  /** 行内公式的图片段；offset < 0 = 加到最后；按所在文字字号缩放（公式图按 15 号字渲染） */
  private addFormula(img: FormulaImage, tex: string, offset: number, fontSize: number): void {
    const uri: string = FormulaService.fileUriOf(img.key);
    if (uri.length === 0) {
      return;
    }
    this.session.formulas.set(uri, new InlineFormula(tex, img.key, img.w, img.h));
    const k: number = fontSize / 15;
    const opt: RichEditorImageSpanOptions = {
      imageStyle: {
        size: [img.w * k, img.h * k],
        verticalAlign: ImageSpanAlignment.CENTER,
        objectFit: ImageFit.Contain
      },
      gesture: {
        onClick: () => this.openFormula(uri)
      }
    };
    if (offset >= 0) {
      opt.offset = offset;
    }
    this.session.controller.addImageSpan(uri, opt);
  }

  /** 选区 / 光标处的样式 → 格式栏，并设成接着输入的样式 */
  private syncFromCaret(): void {
    if (!this.session.loaded) {
      return;
    }
    const c: RichEditorController = this.session.controller;
    const at: number = this.selEnd > this.selStart ? this.selStart : Math.max(0, this.selStart - 1);
    const spans: Array<RichEditorImageSpanResult | RichEditorTextSpanResult> = c.getSpans({ start: at, end: at + 1 });
    for (const sp of spans) {
      const t: RichEditorTextSpanResult = sp as RichEditorTextSpanResult;
      if (t.textStyle === undefined) {
        continue;
      }
      const r: RichRun = this.session.textRun(t.value, t.textStyle);
      this.fontPx = r.size ?? BODY_DEFAULT_SIZE;
      this.color = r.color ?? '';
      this.family = r.font ?? '';
      this.bold = r.bold === true;
      this.italic = r.italic === true;
      this.underline = r.underline === true;
      break;
    }
    c.setTypingStyle(this.typingStyle());
  }

  /** 改样式：有选区改选区，同时设成接着输入的样式 */
  private applyStyle(style: RichEditorTextStyle): void {
    const c: RichEditorController = this.session.controller;
    if (this.selEnd > this.selStart) {
      c.updateSpanStyle({ start: this.selStart, end: this.selEnd, textStyle: style });
    }
    c.setTypingStyle(this.typingStyle());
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
    this.applyStyle({ fontSize: this.fontPx });
  }

  // ---------------- 公式 ----------------

  private openFormula(uri: string): void {
    const f: InlineFormula | undefined = uri.length > 0 ? this.session.formulaOf(uri) : undefined;
    this.editUri = f !== undefined ? uri : '';
    this.formulaInit = f !== undefined ? f.tex : '';
    try {
      this.session.controller.stopEditing();
    } catch (e) {
      Log.w('收起键盘失败');
    }
    this.formulaOpen = true;
  }

  /** 正在改的那个公式图片段的位置（同一公式出现多次时取离光标最近的），找不到为 -1 */
  private findImage(uri: string): number {
    let best: number = -1;
    let bestD: number = Number.MAX_VALUE;
    for (const sp of this.session.controller.getSpans()) {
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

  private async insertFormula(tex: string, r: FormulaImage): Promise<void> {
    this.formulaOpen = false;
    const img: FormulaImage | undefined = await FormulaService.ensureFile(tex);
    if (img === undefined) {
      return;
    }
    const c: RichEditorController = this.session.controller;
    let offset: number = this.selEnd;
    if (this.editUri.length > 0) {
      const pos: number = this.findImage(this.editUri);
      if (pos >= 0) {
        c.deleteSpans({ start: pos, end: pos + 1 });
        offset = pos;
      }
    } else if (this.selEnd > this.selStart) {
      // 选中了一段文字再点公式：用公式替换它
      c.deleteSpans({ start: this.selStart, end: this.selEnd });
      offset = this.selStart;
    }
    this.addFormula(img.key === r.key ? r : img, tex, offset, this.fontPx);
    c.setCaretOffset(offset + 1);
    this.editUri = '';
  }

  private removeFormula(): void {
    this.formulaOpen = false;
    if (this.editUri.length > 0) {
      const pos: number = this.findImage(this.editUri);
      if (pos >= 0) {
        this.session.controller.deleteSpans({ start: pos, end: pos + 1 });
      }
    }
    this.editUri = '';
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

  @Builder
  formatBar() {
    Scroll() {
      Row({ space: 2 }) {
        FmtBtn({ icon: $r('sys.symbol.character_upper_minus'), onTap: () => this.stepSize(-1) })
        Text(`${this.fontPx}`)
          .fontSize(14)
          .width(30)
          .textAlign(TextAlign.Center)
          .fontColor(Colors.textPrimary)
        FmtBtn({ icon: $r('sys.symbol.character_upper_plus'), onTap: () => this.stepSize(1) })
        Column() {
          FmtBtn({
            icon: $r('sys.symbol.paintpalette'), text: '颜色', active: this.color.length > 0,
            textColor: this.color,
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
            this.applyStyle({
              decoration: { type: this.underline ? TextDecorationType.Underline : TextDecorationType.None }
            });
          }
        })
        Divider()
          .vertical(true)
          .height(24)
          .margin({ left: 4, right: 4 })
          .color(Colors.lineSubtle)
        FmtBtn({ icon: $r('sys.symbol.square_root'), text: '公式', onTap: () => this.openFormula('') })
      }
      .padding({ left: 8, right: 8 })
    }
    .scrollable(ScrollDirection.Horizontal)
    .scrollBar(BarState.Off)
    .height(BAR_H)
    .layoutWeight(1)
  }

  build() {
    Column() {
      if (!this.formulaOpen) {
        Row() {
          this.formatBar()
          Button('完成', { type: ButtonType.Capsule, stateEffect: true })
            .fontSize(14)
            .height(34)
            .margin({ left: 6, right: 12 })
            .onClick(() => this.onDone())
        }
        .width('100%')
        .height(BAR_H)
        Divider()
          .color(Colors.lineSubtle)
      }
      Stack() {
        RichEditor({ controller: this.session.controller })
          .placeholder('写内容……文字和公式可以混排；选中文字后用上面的按钮改样式，点公式可修改', {
            fontColor: Colors.textTertiary
          })
          .width('100%')
          .height('100%')
          .padding({ left: 16, right: 16, top: 10, bottom: 10 })
          .visibility(this.formulaOpen ? Visibility.Hidden : Visibility.Visible)
          .onReady(() => {
            this.load();
          })
          .onSelectionChange((r: RichEditorRange) => {
            this.selStart = r.start ?? 0;
            this.selEnd = r.end ?? this.selStart;
            if (this.selEnd < this.selStart) {
              const t: number = this.selStart;
              this.selStart = this.selEnd;
              this.selEnd = t;
            }
            this.syncFromCaret();
          })
        if (this.formulaOpen) {
          FormulaEditor({
            initial: this.formulaInit,
            contentHeight: this.contentHeight,
            assetsRoot: this.assetsRoot,
            onInsert: (tex: string, r: FormulaImage) => {
              this.insertFormula(tex, r);
            },
            onRemove: () => this.removeFormula(),
            onCancel: () => {
              this.formulaOpen = false;
              this.editUri = '';
            }
          })
        }
      }
      .width('100%')
      .layoutWeight(1)
    }
    .width('100%')
    .height(this.contentHeight)
  }
}
