/*
 * 公式编辑面板（文档/04 3.2，放在 bindSheet 里）：
 *   上：实时预览（输入停 250ms 后用 FormulaService 渲染，失败显示原因）；
 *   中：LaTeX 输入（等宽字体）；
 *   下：符号面板 Tabs（常用 / 高数 / 希腊 / 运算 / 关系 / 箭头 / 矩阵，数据在 素材/公式/symbols.json），点一下插到光标处。
 * 依据：TextArea / TextAreaController.caretPosition、Tabs、Grid（系统组件）
 */
import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';
import { FormulaImage, FormulaService } from './FormulaService';

class SymbolItem {
  label: string = '';
  glyph: string = '';
  latex: string = '';
}

class SymbolGroup {
  id: string = '';
  name: string = '';
  items: SymbolItem[] = [];
}

class SymbolFile {
  version: number = 1;
  groups: SymbolGroup[] = [];
}

@Component
export struct FormulaEditor {
  /** 打开时的 LaTeX（空 = 新建） */
  @Prop initial: string = '';
  /** 沙盒素材目录（motu-assets） */
  assetsRoot: string = '';
  onInsert: (tex: string, img: FormulaImage) => void = (tex: string, img: FormulaImage) => {
  };
  onRemove: () => void = () => {
  };
  onCancel: () => void = () => {
  };
  @State private tex: string = '';
  @State private preview: image.PixelMap | undefined = undefined;
  @State private error: string = '';
  @State private busy: boolean = false;
  @State private groups: SymbolGroup[] = [];
  private last: FormulaImage | undefined = undefined;
  private lastTex: string = '';
  private caret: number = 0;
  private timer: number = -1;
  private seq: number = 0;
  private controller: TextAreaController = new TextAreaController();

  aboutToAppear(): void {
    this.tex = this.initial;
    this.caret = this.tex.length;
    this.groups = this.loadSymbols();
    if (this.tex.length > 0) {
      this.renderPreview();
    }
  }

  aboutToDisappear(): void {
    clearTimeout(this.timer);
    this.preview?.release();
    this.preview = undefined;
  }

  private loadSymbols(): SymbolGroup[] {
    const path: string = `${this.assetsRoot}/公式/symbols.json`;
    try {
      const f: SymbolFile = JSON.parse(fs.readTextSync(path)) as SymbolFile;
      return f.groups ?? [];
    } catch (e) {
      Log.w(`读符号面板 ${path} 失败 ${JSON.stringify(e)}`);
      return [];
    }
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.renderPreview(), 250);
  }

  private async renderPreview(): Promise<void> {
    const tex: string = this.tex.trim();
    this.seq++;
    const mine: number = this.seq;
    if (tex.length === 0) {
      this.error = '';
      this.preview?.release();
      this.preview = undefined;
      this.last = undefined;
      return;
    }
    this.busy = true;
    const r: FormulaImage = await FormulaService.render(tex);
    if (mine !== this.seq) {
      return;  // 又改过了，以最新的为准
    }
    this.busy = false;
    if (!r.ok) {
      this.error = r.error.length > 0 ? r.error : '公式有误';
      this.last = undefined;
      return;
    }
    const pm: image.PixelMap | undefined = await FormulaService.pixelMap(r);
    if (mine !== this.seq) {
      pm?.release();
      return;
    }
    this.preview?.release();
    this.preview = pm;
    this.error = '';
    this.last = r;
    this.lastTex = tex;
  }

  private insertSymbol(latex: string): void {
    const at: number = Math.max(0, Math.min(this.caret, this.tex.length));
    const before: string = this.tex.substring(0, at);
    // 紧跟在字母后面插字母开头的片段时补一个空格，免得和前面的命令名粘在一起（\alpha x → \alphax）
    const sep: string = before.length > 0 && /[A-Za-z]$/.test(before) && /^[A-Za-z]/.test(latex) ? ' ' : '';
    this.tex = before + sep + latex + this.tex.substring(at);
    this.caret = at + sep.length + latex.length;
    this.controller.caretPosition(this.caret);
    this.schedule();
  }

  private async submit(): Promise<void> {
    const tex: string = this.tex.trim();
    if (tex.length === 0) {
      this.onRemove();
      return;
    }
    let r: FormulaImage | undefined = this.last !== undefined && this.lastTex === tex ? this.last : undefined;
    if (r === undefined) {
      this.busy = true;
      r = await FormulaService.render(tex);
      this.busy = false;
    }
    if (!r.ok) {
      this.error = r.error.length > 0 ? r.error : '公式有误';
      return;
    }
    this.onInsert(tex, r);
  }

  @Builder
  symbolGrid(g: SymbolGroup) {
    Grid() {
      ForEach(g.items, (s: SymbolItem) => {
        GridItem() {
          Button({ type: ButtonType.Normal, stateEffect: true }) {
            Column({ space: 2 }) {
              // 长的（arctan、Taylor）自动缩小字号放进格子，不截断
              Text(s.glyph)
                .maxFontSize(18)
                .minFontSize(10)
                .maxLines(1)
                .width('100%')
                .padding({ left: 2, right: 2 })
                .textAlign(TextAlign.Center)
                .fontColor(Colors.textPrimary)
              Text(s.label)
                .fontSize(10)
                .fontColor(Colors.textTertiary)
                .maxLines(1)
            }
          }
          .width('100%')
          .height(52)
          .padding(0)
          .borderRadius(Radius.sm)
          .backgroundColor(Colors.glassFillStrong)
          .accessibilityText(s.label)
          .onClick(() => this.insertSymbol(s.latex))
        }
      }, (s: SymbolItem) => `${g.id}:${s.latex}`)
    }
    .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr')
    .columnsGap(6)
    .rowsGap(6)
    .padding({ top: 8 })
    .width('100%')
    .height('100%')
  }

  build() {
    Column({ space: 12 }) {
      // 预览
      Stack() {
        if (this.error.length > 0) {
          Text(this.error)
            .fontSize(14)
            .fontColor('#E5484D')
            .textAlign(TextAlign.Center)
            .padding(12)
        } else if (this.preview !== undefined) {
          Image(this.preview)
            .objectFit(ImageFit.Contain)
            .constraintSize({ maxWidth: '100%', maxHeight: 110 })
        } else {
          Text('输入 LaTeX 或点下面的符号，例如 \\int_0^1 x^2 \\, dx')
            .fontSize(13)
            .fontColor(Colors.textTertiary)
        }
        if (this.busy) {
          LoadingProgress()
            .width(24)
            .height(24)
            .position({ right: 8, top: 8 })
        }
      }
      .width('100%')
      .height(128)
      .borderRadius(Radius.md)
      .backgroundColor(Colors.bgContent)
      .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })

      TextArea({ text: this.tex, placeholder: 'LaTeX，例如 \\lim_{x \\to 0} \\frac{\\sin x}{x} = 1', controller: this.controller })
        .width('100%')
        .height(84)
        .fontSize(15)
        .fontFamily('monospace')
        .onChange((v: string) => {
          this.tex = v;
          this.schedule();
        })
        .onTextSelectionChange((start: number, end: number) => {
          this.caret = end;
        })

      Tabs({ barPosition: BarPosition.Start }) {
        ForEach(this.groups, (g: SymbolGroup) => {
          TabContent() {
            this.symbolGrid(g)
          }
          .tabBar(g.name)
        }, (g: SymbolGroup) => g.id)
      }
      .barMode(BarMode.Scrollable)
      .barHeight(40)
      .width('100%')
      .layoutWeight(1)

      Row({ space: 10 }) {
        if (this.initial.length > 0) {
          Button('删除公式', { type: ButtonType.Capsule, stateEffect: true })
            .fontColor('#E5484D')
            .backgroundColor(Colors.glassFillStrong)
            .onClick(() => this.onRemove())
        }
        Blank()
        Button('取消', { type: ButtonType.Capsule, stateEffect: true })
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.glassFillStrong)
          .onClick(() => this.onCancel())
        Button(this.initial.length > 0 ? '更新' : '插入', { type: ButtonType.Capsule, stateEffect: true })
          .backgroundColor(Colors.accent)
          .onClick(() => this.submit())
      }
      .width('100%')
    }
    .width('100%')
    .height('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 16 })
  }
}
