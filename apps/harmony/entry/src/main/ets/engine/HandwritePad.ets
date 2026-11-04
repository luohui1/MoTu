/*
 * 书写板：卡片就地编辑时默认代替系统键盘（RichEditor.customKeyboard），用笔直接写，停笔自动识别成文字插到光标处。
 *   - 文字：华为端侧文字识别 Core Vision Kit textRecognition（API 10，不联网、不收费）；停笔 0.7 秒自动识别；
 *   - 公式：切到“公式”后写完点“识别”，走端侧公式识别（Pix2Text-MFR + MindSpore Lite，见 FormulaRecognizer）；
 *   - 一行按键：空格 / 换行 / 退格 / 撤销（板上最后一笔）/ 键盘（换系统键盘）/ 完成；
 *   - 用过笔之后板上不认手指（防手掌误触）。识别时板上的字立刻清掉，可以接着写，结果按书写顺序插入。
 * 依据：
 *   textRecognition.recognizeText https://developer.huawei.com/consumer/cn/doc/harmonyos-references/core-vision-text-recognition-api
 *   RichEditor.customKeyboard https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-richeditor
 */
import { textRecognition } from '@kit.CoreVisionKit';
import { image } from '@kit.ImageKit';
import { common } from '@kit.AbilityKit';
import { FormulaRecognizer, PadPoint, RecognizeResult } from './FormulaRecognizer';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';

const LINE: number = 4;
/** 停笔多久自动识别（文字） */
const TEXT_DELAY_MS: number = 700;

/** 书写板的一个键（子组件：@Builder 按值传参不刷新） */
@Component
struct PadKey {
  @Prop icon: Resource;
  @Prop text: string = '';
  @Prop active: boolean = false;
  @Prop primary: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 4 }) {
      SymbolGlyph(this.icon)
        .fontSize(19)
        .fontColor([this.primary ? Color.White : (this.active ? Colors.accent : Colors.textPrimary)])
      if (this.text.length > 0) {
        Text(this.text)
          .fontSize(14)
          .maxLines(1)
          .fontColor(this.primary ? Color.White : (this.active ? Colors.accent : Colors.textPrimary))
      }
    }
    .height(38)
    .padding({ left: 11, right: 11 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.primary ? Colors.accent : (this.active ? Colors.accentSoft : Colors.bgContent))
    .accessibilityText(this.text)
    .onClick(() => this.onTap())
  }
}

@Component
export struct HandwritePad {
  @Prop padH: number = 300;
  /** 识别出的文字 */
  onText: (s: string) => void = (s: string) => {
  };
  /** 识别出的公式 LaTeX */
  onLatex: (tex: string) => void = (tex: string) => {
  };
  /** space | enter | backspace | keyboard | formula（打开公式面板）| done */
  onKey: (k: string) => void = (k: string) => {
  };
  @State private math: boolean = false;
  @State private hint: string = '';
  @State private padEmpty: boolean = true;
  private g: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private strokes: PadPoint[][] = [];
  private cur: PadPoint[] = [];
  private curId: number = -1;
  private sawPen: boolean = false;
  private timer: number = -1;
  private chain: Promise<void> = Promise.resolve();

  aboutToDisappear(): void {
    clearTimeout(this.timer);
  }

  private style(): void {
    this.g.strokeStyle = '#1F2933';
    this.g.fillStyle = '#1F2933';
    this.g.lineWidth = LINE;
    this.g.lineCap = 'round';
    this.g.lineJoin = 'round';
  }

  private onPadTouch(e: TouchEvent): void {
    if (e.sourceTool === SourceTool.Pen) {
      this.sawPen = true;
    } else if (this.sawPen) {
      return;  // 用过笔之后不认手指（手掌）
    }
    if (e.touches.length > 1) {
      return;
    }
    const t: TouchObject = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0];
    if (e.type === TouchType.Down) {
      clearTimeout(this.timer);
      this.curId = t.id;
      this.cur = [new PadPoint(t.x, t.y)];
      this.style();
      this.g.beginPath();
      this.g.arc(t.x, t.y, LINE / 2, 0, Math.PI * 2);
      this.g.fill();
      return;
    }
    if (t.id !== this.curId || this.cur.length === 0) {
      return;
    }
    if (e.type === TouchType.Move) {
      this.style();
      this.g.beginPath();
      const last: PadPoint = this.cur[this.cur.length - 1];
      this.g.moveTo(last.x, last.y);
      for (const h of e.getHistoricalPoints()) {
        const p: PadPoint = new PadPoint(h.touchObject.x, h.touchObject.y);
        this.g.lineTo(p.x, p.y);
        this.cur.push(p);
      }
      this.g.lineTo(t.x, t.y);
      this.cur.push(new PadPoint(t.x, t.y));
      this.g.stroke();
    } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
      this.strokes.push(this.cur);
      this.cur = [];
      this.curId = -1;
      this.padEmpty = false;
      if (!this.math) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.flush(), TEXT_DELAY_MS);
      }
    }
  }

  private redraw(): void {
    this.g.clearRect(0, 0, this.g.width, this.g.height);
    this.style();
    for (const s of this.strokes) {
      this.g.beginPath();
      this.g.moveTo(s[0].x, s[0].y);
      for (const p of s) {
        this.g.lineTo(p.x, p.y);
      }
      this.g.stroke();
    }
  }

  /** 板上的字交去识别并清掉（可以接着写），结果按顺序插入 */
  private flush(): void {
    clearTimeout(this.timer);
    if (this.strokes.length === 0) {
      return;
    }
    const snap: PadPoint[][] = this.strokes;
    const math: boolean = this.math;
    this.strokes = [];
    this.padEmpty = true;
    this.g.clearRect(0, 0, this.g.width, this.g.height);
    this.chain = this.chain.then(() => this.recognize(snap, math));
  }

  private async recognize(snap: PadPoint[][], math: boolean): Promise<void> {
    const pm: image.PixelMap | undefined = FormulaRecognizer.strokesToPixelMap(snap, LINE, 24);
    if (pm === undefined) {
      return;
    }
    this.hint = '正在识别…';
    try {
      if (math) {
        const ctx: common.Context = this.getUIContext().getHostContext() as common.Context;
        const r: RecognizeResult = await FormulaRecognizer.recognize(ctx, pm);
        if (r.ok && r.latex.length > 0) {
          this.onLatex(r.latex);
          this.hint = '';
        } else {
          this.hint = r.error.length > 0 ? r.error : '没认出来，再写一次';
        }
      } else {
        const t0: number = Date.now();
        const r: textRecognition.TextRecognitionResult =
          await textRecognition.recognizeText({ pixelMap: pm }, { isDirectionDetectionSupported: false });
        const s: string = HandwritePad.clean(r.value);
        Log.i(`手写识别 ${Date.now() - t0} ms：${s}`);
        if (s.length > 0) {
          this.onText(s);
          this.hint = '';
        } else {
          this.hint = '没认出来，再写一次';
        }
      }
    } catch (e) {
      Log.w(`手写识别失败 ${JSON.stringify(e)}`);
      this.hint = '识别失败，再写一次';
    } finally {
      pm.release();
    }
  }

  /** 去掉识别结果里的换行和汉字之间的空格 */
  static clean(v: string): string {
    return v.replace(/\s*\n\s*/g, '')
      .replace(/([　-鿿＀-￯])\s+/g, '$1')
      .replace(/\s+([　-鿿＀-￯])/g, '$1')
      .trim();
  }

  private undo(): void {
    if (this.strokes.length > 0) {
      clearTimeout(this.timer);
      this.strokes.pop();
      this.padEmpty = this.strokes.length === 0;
      this.redraw();
      if (!this.math && this.strokes.length > 0) {
        this.timer = setTimeout(() => this.flush(), TEXT_DELAY_MS);
      }
    } else {
      this.onKey('backspace');
    }
  }

  private setMode(math: boolean): void {
    if (this.math === math) {
      return;
    }
    this.flush();
    this.math = math;
    this.hint = math ? '写完公式点“识别”' : '';
    if (math) {
      // 第一次切到公式就开始加载识别模型（约 2 秒，只加载一次）
      FormulaRecognizer.ensure(this.getUIContext().getHostContext() as common.Context);
    }
  }

  build() {
    Column() {
      Row({ space: 6 }) {
        PadKey({ icon: $r('sys.symbol.textformat'), text: '文字', active: !this.math, onTap: () => this.setMode(false) })
        PadKey({ icon: $r('sys.symbol.square_root'), text: '公式', active: this.math, onTap: () => this.setMode(true) })
        Text(this.hint)
          .fontSize(13)
          .fontColor(Colors.textSecondary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
          .margin({ left: 6 })
        if (this.math) {
          PadKey({ icon: $r('sys.symbol.checkmark'), text: '识别', primary: true, onTap: () => this.flush() })
        }
        PadKey({ icon: $r('sys.symbol.undo'), text: '撤销', onTap: () => this.undo() })
        PadKey({ icon: $r('sys.symbol.delete_left'), onTap: () => this.onKey('backspace') })
        PadKey({ icon: $r('sys.symbol.space_1'), text: '空格', onTap: () => this.onKey('space') })
        PadKey({ icon: $r('sys.symbol.return_down_left'), onTap: () => this.onKey('enter') })
        PadKey({ icon: $r('sys.symbol.keyboard'), text: '键盘', onTap: () => this.onKey('keyboard') })
        PadKey({ icon: $r('sys.symbol.checkmark'), text: '完成', primary: true, onTap: () => this.onKey('done') })
      }
      .width('100%')
      .height(50)
      .padding({ left: 10, right: 10 })

      Stack() {
        if (this.padEmpty) {
          Text(this.math ? '在这里写公式，写完点“识别”' : '用笔在这里写字，停笔自动转成文字')
            .fontSize(16)
            .fontColor(Colors.textTertiary)
        }
        Canvas(this.g)
          .width('100%')
          .height('100%')
          .onTouch((e: TouchEvent) => this.onPadTouch(e))
      }
      .width('100%')
      .layoutWeight(1)
      .margin({ left: 10, right: 10, bottom: 10 })
      .borderRadius(14)
      .backgroundColor(Colors.bgContent)
    }
    .width('100%')
    .height(this.padH)
    .backgroundColor(Colors.bgMap)
  }
}
