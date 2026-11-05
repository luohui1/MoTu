/*
 * 手写面板：双击卡片 / 工具栏“手写”“公式”时从画布下方升起（我们自己做，不用系统输入法，也不再有悬浮编辑框）。
 *   - 手写页：用笔写字。停笔 0.6 秒把板上整行一起识别（华为端侧文字识别 Core Vision Kit textRecognition，
 *     不联网、不收费），结果实时显示在卡片里；再写会连同前面的字重新识别（整行上下文比单字准得多）；
 *     停笔 1.5 秒或写满一板就定下来、清板接着写。
 *   - 公式页：写完手动点“插入”才识别（端侧 Pix2Text-MFR，见 FormulaRecognizer），插到卡片正文末尾。
 *   - 一行按键：退格（板上有字先撤最后一笔，没有就删卡片里最后一个字）/ 空格 / 换行 / 完成。
 *   - 用过笔之后板上不认手指（防手掌误触）。
 * 依据：
 *   textRecognition.recognizeText https://developer.huawei.com/consumer/cn/doc/harmonyos-references/core-vision-text-recognition-api
 *   SegmentButton（@kit.ArkUI 高级组件）https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-segmentbutton
 */
import { textRecognition } from '@kit.CoreVisionKit';
import { image } from '@kit.ImageKit';
import { common } from '@kit.AbilityKit';
import { SegmentButton, SegmentButtonOptions } from '@kit.ArkUI';
import { FormulaRecognizer, PadPoint, RecognizeResult } from './FormulaRecognizer';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';

const LINE: number = 4;
/** 停笔多久把整行识别一次（结果实时进卡片） */
const LIVE_MS: number = 600;
/** 停笔多久定下来、清板 */
const COMMIT_MS: number = 1500;
/** 写满一板（笔迹到了右边 / 底边）后多快定下来 */
const FULL_COMMIT_MS: number = 350;

export const MODE_TEXT: number = 0;
export const MODE_MATH: number = 1;

/** 面板上的一个键（子组件：@Builder 按值传参不刷新） */
@Component
struct PadKey {
  @Prop icon: Resource;
  @Prop text: string = '';
  @Prop primary: boolean = false;
  @Prop on: boolean = true;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 4 }) {
      SymbolGlyph(this.icon)
        .fontSize(18)
        .fontColor([this.primary ? Color.White : (this.on ? Colors.textPrimary : Colors.textTertiary)])
      if (this.text.length > 0) {
        Text(this.text)
          .fontSize(14)
          .maxLines(1)
          .fontColor(this.primary ? Color.White : (this.on ? Colors.textPrimary : Colors.textTertiary))
      }
    }
    .height(36)
    .padding({ left: 12, right: 12 })
    .borderRadius(Radius.pill)
    .backgroundColor(this.primary ? Colors.accent : Colors.bgContent)
    .enabled(this.on)
    .accessibilityText(this.text)
    .onClick(() => this.onTap())
  }
}

@Component
export struct HandwritePanel {
  @Prop panelH: number = 300;
  /** 外面要切的页（工具栏点“公式”直接打开公式页） */
  @Prop @Watch('onModeProp') mode: number = MODE_TEXT;
  /** 换了一张卡片：板上还没识别完的字属于上一张，丢掉 */
  @Prop @Watch('onSessionChange') session: number = 0;
  /** 板上整行的识别结果：final = 已定下来（板已清） */
  onText: (s: string, final: boolean) => void = (s: string, final: boolean) => {
  };
  /** 识别出的公式 LaTeX（点“插入”） */
  onFormula: (tex: string) => void = (tex: string) => {
  };
  /** backspace | space | enter | done */
  onKey: (k: string) => void = (k: string) => {
  };
  onMode: (m: number) => void = (m: number) => {
  };
  @State @Watch('onSegChange') private modeIdx: number[] = [MODE_TEXT];
  @State private modeOptions: SegmentButtonOptions = SegmentButtonOptions.tab({
    buttons: [{ text: '手写' }, { text: '公式' }]
  });
  @State private hint: string = '';
  @State private padEmpty: boolean = true;
  @State private busy: boolean = false;
  private g: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private strokes: PadPoint[][] = [];
  private cur: PadPoint[] = [];
  private curId: number = -1;
  private sawPen: boolean = false;
  private liveTimer: number = -1;
  private commitTimer: number = -1;
  /** 板上笔画每变一次 +1：识别回来时板已经变了就丢掉结果 */
  private seq: number = 0;
  private lastSeq: number = -1;
  private lastText: string = '';
  private chain: Promise<void> = Promise.resolve();
  private padW: number = 0;
  private padH: number = 0;

  aboutToAppear(): void {
    if (this.mode !== MODE_TEXT) {
      this.modeIdx = [this.mode];
      this.warmFormula();
    }
  }

  aboutToDisappear(): void {
    this.clearTimers();
  }

  private isMath(): boolean {
    return this.modeIdx.length > 0 && this.modeIdx[0] === MODE_MATH;
  }

  onSessionChange(): void {
    this.clearPad();
    this.lastSeq = -1;
    this.lastText = '';
    this.hint = '';
  }

  onModeProp(): void {
    if (this.modeIdx.length === 0 || this.modeIdx[0] !== this.mode) {
      this.modeIdx = [this.mode];
    }
  }

  /** 切页：手写页板上的字先定下来；公式页的笔迹丢掉 */
  onSegChange(): void {
    const m: number = this.isMath() ? MODE_MATH : MODE_TEXT;
    if (m === MODE_MATH) {
      this.commit();
      this.warmFormula();
      this.hint = '写完公式点“插入”';
    } else {
      this.clearPad();
      this.hint = '';
    }
    this.onMode(m);
  }

  /** 第一次切到公式就开始加载识别模型（约 2 秒，只加载一次） */
  private warmFormula(): void {
    FormulaRecognizer.ensure(this.getUIContext().getHostContext() as common.Context);
  }

  private clearTimers(): void {
    clearTimeout(this.liveTimer);
    clearTimeout(this.commitTimer);
    this.liveTimer = -1;
    this.commitTimer = -1;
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
    if (e.touches.length > 1 || this.busy) {
      return;
    }
    const t: TouchObject = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0];
    if (e.type === TouchType.Down) {
      this.clearTimers();
      this.curId = t.id;
      this.cur = [new PadPoint(t.x, t.y)];
      this.style();
      this.g.beginPath();
      this.g.arc(t.x, t.y, LINE / 2, 0, Math.PI * 2);
      this.g.fill();
      this.padEmpty = false;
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
      this.seq++;
      if (!this.isMath()) {
        this.schedule();
      }
    }
  }

  /** 手写页：停笔后先整行识别（实时进卡片），再停一会儿定下来；写满一板很快定下来 */
  private schedule(): void {
    this.clearTimers();
    if (this.strokes.length === 0) {
      return;
    }
    this.liveTimer = setTimeout(() => this.live(), LIVE_MS);
    this.commitTimer = setTimeout(() => {
      this.commit();
    }, this.full() ? FULL_COMMIT_MS : COMMIT_MS);
  }

  /** 笔迹到了板的右边 / 底边附近 = 写满了 */
  private full(): boolean {
    if (this.padW <= 0 || this.padH <= 0) {
      return false;
    }
    let x1: number = 0;
    let y1: number = 0;
    for (const s of this.strokes) {
      for (const p of s) {
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
    }
    return x1 > this.padW * 0.9 || y1 > this.padH * 0.85;
  }

  private redraw(): void {
    this.g.clearRect(0, 0, this.g.width, this.g.height);
    this.style();
    for (const s of this.strokes) {
      if (s.length === 1) {
        this.g.beginPath();
        this.g.arc(s[0].x, s[0].y, LINE / 2, 0, Math.PI * 2);
        this.g.fill();
        continue;
      }
      this.g.beginPath();
      this.g.moveTo(s[0].x, s[0].y);
      for (const p of s) {
        this.g.lineTo(p.x, p.y);
      }
      this.g.stroke();
    }
  }

  private clearPad(): void {
    this.clearTimers();
    this.strokes = [];
    this.cur = [];
    this.curId = -1;
    this.seq++;
    this.padEmpty = true;
    this.g.clearRect(0, 0, this.g.width, this.g.height);
  }

  /** 板上整行识别一次，结果实时交出去（不清板） */
  private live(): void {
    const seq: number = this.seq;
    const sess: number = this.session;
    const snap: PadPoint[][] = this.strokes.slice();
    this.chain = this.chain.then(async () => {
      if (seq !== this.seq || sess !== this.session || snap.length === 0) {
        return;  // 板又变了 / 换了卡片，等下一次
      }
      const s: string = await this.ocr(snap);
      if (seq !== this.seq || sess !== this.session) {
        return;
      }
      this.lastSeq = seq;
      this.lastText = s;
      this.hint = s.length > 0 ? `识别：${s}` : '没认出来，接着写或退格';
      this.onText(s, false);
    });
  }

  /** 板上的字定下来：清板（可以马上接着写），识别结果按顺序交出去 */
  private commit(): Promise<void> {
    this.clearTimers();
    if (this.isMath() || this.strokes.length === 0) {
      return this.chain;
    }
    const seq: number = this.seq;
    const sess: number = this.session;
    const snap: PadPoint[][] = this.strokes;
    this.clearPad();
    this.chain = this.chain.then(async () => {
      const s: string = this.lastSeq === seq ? this.lastText : await this.ocr(snap);
      this.lastSeq = -1;
      this.lastText = '';
      this.hint = '';
      if (sess === this.session) {
        this.onText(s, true);
      }
    });
    return this.chain;
  }

  private async ocr(snap: PadPoint[][]): Promise<string> {
    const pm: image.PixelMap | undefined = FormulaRecognizer.strokesToPixelMap(snap, LINE + 1, 24);
    if (pm === undefined) {
      return '';
    }
    try {
      const t0: number = Date.now();
      const r: textRecognition.TextRecognitionResult =
        await textRecognition.recognizeText({ pixelMap: pm }, { isDirectionDetectionSupported: false });
      const s: string = HandwritePanel.clean(r.value);
      Log.i(`[手写识别] ${snap.length} 笔 ${Date.now() - t0} ms：${s}`);
      return s;
    } catch (e) {
      Log.w(`[手写识别] 失败 ${JSON.stringify(e)}`);
      return '';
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

  /** 公式页“插入”：识别板上的公式交出去，清板 */
  private async insertFormula(): Promise<void> {
    if (this.strokes.length === 0 || this.busy) {
      this.hint = '先在板上写公式';
      return;
    }
    const pm: image.PixelMap | undefined = FormulaRecognizer.strokesToPixelMap(this.strokes, LINE, 24);
    if (pm === undefined) {
      return;
    }
    this.busy = true;
    this.hint = '正在识别…';
    try {
      const ctx: common.Context = this.getUIContext().getHostContext() as common.Context;
      const r: RecognizeResult = await FormulaRecognizer.recognize(ctx, pm);
      if (r.ok && r.latex.length > 0) {
        this.onFormula(r.latex);
        this.clearPad();
        this.hint = `已插入 ${r.latex}`;
      } else {
        this.hint = r.error.length > 0 ? r.error : '没认出来，再写一次';
      }
    } catch (e) {
      Log.w(`[公式识别] 失败 ${JSON.stringify(e)}`);
      this.hint = '识别失败，再写一次';
    } finally {
      pm.release();
      this.busy = false;
    }
  }

  /** 退格：板上有字先撤最后一笔；板空了删卡片里最后一个字 */
  private backspace(): void {
    if (this.strokes.length > 0) {
      this.strokes.pop();
      this.seq++;
      this.padEmpty = this.strokes.length === 0;
      this.redraw();
      if (!this.isMath()) {
        if (this.strokes.length === 0) {
          this.clearTimers();
          this.hint = '';
          this.chain = this.chain.then(() => this.onText('', false));
        } else {
          this.schedule();
        }
      }
      return;
    }
    this.chain = this.chain.then(() => this.onKey('backspace'));
  }

  /** 空格 / 换行 / 完成：板上的字先定下来再交键 */
  private pressKey(k: string): void {
    this.commit().then(() => this.onKey(k));
  }

  build() {
    Column() {
      Row({ space: 8 }) {
        SegmentButton({ options: this.modeOptions, selectedIndexes: $modeIdx })
          .width(168)
        Text(this.hint)
          .fontSize(13)
          .fontColor(Colors.textSecondary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.isMath()) {
          PadKey({ icon: $r('sys.symbol.trash'), text: '清除', on: !this.busy, onTap: () => {
            this.clearPad();
            this.hint = '写完公式点“插入”';
          } })
          PadKey({ icon: $r('sys.symbol.delete_left'), on: !this.busy, onTap: () => this.backspace() })
          PadKey({ icon: $r('sys.symbol.checkmark'), text: '插入', primary: true, on: !this.busy,
            onTap: () => {
              this.insertFormula();
            } })
        } else {
          PadKey({ icon: $r('sys.symbol.delete_left'), onTap: () => this.backspace() })
          PadKey({ icon: $r('sys.symbol.space_1'), text: '空格', onTap: () => this.pressKey('space') })
          PadKey({ icon: $r('sys.symbol.return_down_left'), text: '换行', onTap: () => this.pressKey('enter') })
        }
        PadKey({ icon: $r('sys.symbol.checkmark'), text: '完成', primary: !this.isMath(), onTap: () => this.pressKey('done') })
      }
      .width('100%')
      .height(52)
      .padding({ left: 12, right: 12 })

      Stack() {
        if (this.padEmpty) {
          Text(this.isMath() ? '在这里写公式，写完点“插入”' : '用笔在这里写字，停笔自动识别进卡片')
            .fontSize(16)
            .fontColor(Colors.textTertiary)
        }
        Canvas(this.g)
          .width('100%')
          .height('100%')
          .onAreaChange((o: Area, n: Area) => {
            this.padW = Number(n.width);
            this.padH = Number(n.height);
          })
          .onTouch((e: TouchEvent) => this.onPadTouch(e))
      }
      .width('100%')
      .layoutWeight(1)
      .margin({ left: 12, right: 12, bottom: 12 })
      .borderRadius(14)
      .backgroundColor(Colors.bgContent)
    }
    .width('100%')
    .height(this.panelH)
    .backgroundColor(Colors.bgMap)
    .borderRadius({ topLeft: 18, topRight: 18 })
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
  }
}
