/*
 * 公式编辑面板（文档/04 3.2，放在 bindSheet 里）：
 *   顶：“键盘 / 手写”切换（高级组件 SegmentButton）；
 *   键盘：MathLive（MIT，主流的网页公式编辑器，rawfile/mathlive/editor.html）的所见即所得输入框 + 数学虚拟键盘，
 *         键盘里除了 MathLive 内置的数字 / 符号 / 字母 / 希腊，还有按 素材/公式/symbols.json 生成的“高数 / 变量函数 / 矩阵”；
 *   手写：上面留 MathLive 输入框（收起键盘），下面是写字板，点“识别”用端侧模型
 *         （FormulaRecognizer，Pix2Text-MFR + MindSpore Lite）认成 LaTeX 插进输入框，识别错了在输入框里改；
 *   底：删除公式 / 取消 / 插入（更新）。插入时用 FormulaService（MathJax）把 LaTeX 渲染成卡片上的图。
 * 写字板用系统 Canvas 自画线，不用 Pen Kit HandwriteComponent：它自带的大工具栏在这块小区域里会挡住大半写字的地方，
 *   导出笔迹图的 getContentRange / getThumbnail 又要 6.0.0(20)（工程最低兼容 API 12）。识别只要干净的线条图，
 *   这里直接记笔画坐标，识别时重画成白底黑线（FormulaRecognizer.strokesToPixelMap）。
 * 依据：Web / javaScriptProxy / WebviewController.runJavaScript（ArkWeb）；SegmentButton（@kit.ArkUI 高级组件，
 *   用 selectedIndexes 双向绑定 + @Watch，onItemClicked 要 API 13）；Canvas / TouchEvent.getHistoricalPoints / OffscreenCanvas
 */
import { webview } from '@kit.ArkWeb';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { image } from '@kit.ImageKit';
import { SegmentButton, SegmentButtonOptions } from '@kit.ArkUI';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';
import { FormulaImage, FormulaService } from './FormulaService';
import { FormulaRecognizer, PadPoint, RecognizeResult } from './FormulaRecognizer';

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

/** 做成 MathLive 键盘的分组（其余的 MathLive 内置键盘已有） */
const KEYBOARD_GROUPS: string[] = ['calculus', 'function', 'matrix'];
/** 手写模式下上面输入框那块 Web 的高度 */
const HAND_FIELD_H: number = 150;
/** 写字板线宽（vp），识别图也用这个线宽 */
const PAD_LINE: number = 3;

/** 编辑页 → 外壳：内容变化 */
class MathEditBridge {
  onChanged: (latex: string) => void = (latex: string) => {
  };

  changed(latex: string): void {
    this.onChanged(latex);
  }
}

@Component
export struct FormulaEditor {
  /** 打开时的 LaTeX（空 = 新建） */
  @Prop initial: string = '';
  /** 面板内容区高度（面板高度减标题栏）；用 height('100%') 会按整个面板算，多出标题栏那么高，按钮行被挤出去 */
  @Prop contentHeight: number = 520;
  /** 沙盒素材目录（motu-assets） */
  assetsRoot: string = '';
  onInsert: (tex: string, img: FormulaImage) => void = (tex: string, img: FormulaImage) => {
  };
  onRemove: () => void = () => {
  };
  onCancel: () => void = () => {
  };
  @State private tex: string = '';
  @State private error: string = '';
  @State private status: string = '';
  @State private busy: boolean = false;
  @State private loaded: boolean = false;
  @State private recognizing: boolean = false;
  /** 0 = 键盘，1 = 手写 */
  @State @Watch('onModeChange') private modeIdx: number[] = [0];
  @State private modeOptions: SegmentButtonOptions = SegmentButtonOptions.tab({
    buttons: [{ text: '键盘' }, { text: '手写' }]
  });
  @State private padEmpty: boolean = true;
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: MathEditBridge = new MathEditBridge();
  private padCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private strokes: PadPoint[][] = [];
  private cur: PadPoint[] = [];
  private curId: number = -1;

  aboutToAppear(): void {
    this.tex = this.initial;
    this.bridge.onChanged = (latex: string) => {
      this.tex = latex;
      this.error = '';
    };
  }

  private hand(): boolean {
    return this.modeIdx.length > 0 && this.modeIdx[0] === 1;
  }

  private onModeChange(): void {
    this.error = '';
    this.status = '';
    this.controller.runJavaScript(`setKeyboard(${this.hand() ? 'false' : 'true'})`).catch((e: BusinessError) => {
      Log.w(`切换键盘失败 ${e.code}`);
    });
    if (this.hand()) {
      // 第一次切到手写就开始加载识别模型（约 2 秒，只加载一次），点“识别”时不用再等
      FormulaRecognizer.ensure(this.getUIContext().getHostContext() as common.Context);
    }
  }

  // ---------------- 写字板 ----------------

  private padStyle(): void {
    this.padCtx.strokeStyle = '#1F2933';
    this.padCtx.fillStyle = '#1F2933';
    this.padCtx.lineWidth = PAD_LINE;
    this.padCtx.lineCap = 'round';
    this.padCtx.lineJoin = 'round';
  }

  private onPadTouch(e: TouchEvent): void {
    if (e.touches.length > 1) {
      return;  // 多指不写
    }
    const t: TouchObject = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0];
    if (e.type === TouchType.Down) {
      this.curId = t.id;
      this.cur = [new PadPoint(t.x, t.y)];
      this.padStyle();
      this.padCtx.beginPath();
      this.padCtx.arc(t.x, t.y, PAD_LINE / 2, 0, Math.PI * 2);
      this.padCtx.fill();
      return;
    }
    if (t.id !== this.curId || this.cur.length === 0) {
      return;
    }
    if (e.type === TouchType.Move) {
      const pts: PadPoint[] = [];
      for (const h of e.getHistoricalPoints()) {
        pts.push(new PadPoint(h.touchObject.x, h.touchObject.y));
      }
      pts.push(new PadPoint(t.x, t.y));
      this.padStyle();
      this.padCtx.beginPath();
      const last: PadPoint = this.cur[this.cur.length - 1];
      this.padCtx.moveTo(last.x, last.y);
      for (const p of pts) {
        this.padCtx.lineTo(p.x, p.y);
        this.cur.push(p);
      }
      this.padCtx.stroke();
    } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
      this.strokes.push(this.cur);
      this.cur = [];
      this.curId = -1;
      this.padEmpty = false;
    }
  }

  private redrawPad(): void {
    this.padCtx.clearRect(0, 0, this.padCtx.width, this.padCtx.height);
    this.padStyle();
    for (const s of this.strokes) {
      this.padCtx.beginPath();
      this.padCtx.moveTo(s[0].x, s[0].y);
      for (const p of s) {
        this.padCtx.lineTo(p.x, p.y);
      }
      this.padCtx.stroke();
    }
  }

  private clearPad(): void {
    this.strokes = [];
    this.cur = [];
    this.padEmpty = true;
    this.padCtx.clearRect(0, 0, this.padCtx.width, this.padCtx.height);
  }

  private undoPad(): void {
    this.strokes.pop();
    this.padEmpty = this.strokes.length === 0;
    this.redrawPad();
  }

  private async recognize(): Promise<void> {
    if (this.recognizing) {
      return;
    }
    if (this.strokes.length === 0) {
      this.error = '先在下面写公式';
      return;
    }
    this.recognizing = true;
    this.error = '';
    this.status = FormulaRecognizer.loadMs > 0 ? '正在识别…' : '第一次识别要加载模型，请稍等…';
    try {
      const pm: image.PixelMap | undefined = FormulaRecognizer.strokesToPixelMap(this.strokes, PAD_LINE);
      if (pm === undefined) {
        this.error = '先在下面写公式';
        this.status = '';
        return;
      }
      const ctx: common.Context = this.getUIContext().getHostContext() as common.Context;
      const r: RecognizeResult = await FormulaRecognizer.recognize(ctx, pm);
      pm.release();
      if (!r.ok) {
        this.error = r.error;
        this.status = '';
        return;
      }
      this.status = `识别用时 ${r.prepMs + r.encMs + r.decMs} ms，认错了可以在上面直接改`;
      await this.controller.runJavaScript(`insertLatex(${JSON.stringify(r.latex)})`);
      this.clearPad();
    } catch (e) {
      this.error = `识别失败 ${JSON.stringify(e)}`;
      this.status = '';
    } finally {
      this.recognizing = false;
    }
  }

  private keyboardGroups(): string {
    const path: string = `${this.assetsRoot}/公式/symbols.json`;
    try {
      const f: SymbolFile = JSON.parse(fs.readTextSync(path)) as SymbolFile;
      const groups: SymbolGroup[] = (f.groups ?? []).filter((g: SymbolGroup) => KEYBOARD_GROUPS.includes(g.id));
      return JSON.stringify(groups);
    } catch (e) {
      Log.w(`读符号数据 ${path} 失败 ${JSON.stringify(e)}`);
      return '[]';
    }
  }

  private onPageEnd(): void {
    const js: string = `init(${JSON.stringify(this.initial)}, ${JSON.stringify(this.keyboardGroups())})`;
    this.controller.runJavaScript(js).then(() => {
      this.loaded = true;
      if (this.hand()) {
        this.controller.runJavaScript('setKeyboard(false)');
      }
    }).catch((e: BusinessError) => {
      Log.w(`公式编辑页初始化失败 ${e.code}`);
      this.error = '公式编辑器没加载起来';
    });
  }

  private async submit(): Promise<void> {
    const tex: string = this.tex.trim();
    if (tex.length === 0) {
      this.onRemove();
      return;
    }
    this.busy = true;
    const r: FormulaImage = await FormulaService.render(tex);
    this.busy = false;
    if (!r.ok) {
      this.error = r.error.length > 0 ? r.error : '公式有误';
      return;
    }
    this.onInsert(tex, r);
  }

  @Builder
  handPad() {
    Stack({ alignContent: Alignment.TopEnd }) {
      Canvas(this.padCtx)
        .width('100%')
        .height('100%')
        .onReady(() => this.redrawPad())
        .onTouch((e: TouchEvent) => this.onPadTouch(e))
      if (this.padEmpty) {
        Text('在这里手写公式，写完点“识别”')
          .fontSize(14)
          .fontColor(Colors.textTertiary)
          .position({ left: 16, top: 16 })
          .hitTestBehavior(HitTestMode.Transparent)
      }
      Row({ space: 8 }) {
        Button('撤销', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(14)
          .height(34)
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.glassFillStrong)
          .enabled(!this.padEmpty)
          .onClick(() => this.undoPad())
        Button('清空', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(14)
          .height(34)
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.glassFillStrong)
          .enabled(!this.padEmpty)
          .onClick(() => this.clearPad())
        Button(this.recognizing ? '识别中…' : '识别', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(14)
          .height(34)
          .backgroundColor(Colors.accent)
          .enabled(!this.recognizing && !this.padEmpty)
          .onClick(() => this.recognize())
      }
      .padding(8)
    }
    .width('100%')
    .layoutWeight(1)
    .borderRadius(Radius.md)
    .backgroundColor('#FFFFFF')
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .clip(true)
  }

  build() {
    Column({ space: 10 }) {
      SegmentButton({ options: this.modeOptions, selectedIndexes: $modeIdx })
        .width(220)

      // Web 直接按 layoutWeight / 固定高度排（包一层 Stack + height 100% 时会把下面的按钮行挤出面板）
      Web({ src: $rawfile('mathlive/editor.html'), controller: this.controller })
        .width('100%')
        .height(this.hand() ? HAND_FIELD_H : 200)  // 键盘模式按 layoutWeight 占剩余高度，这里的 200 不起作用
        .layoutWeight(this.hand() ? 0 : 1)
        .backgroundColor(Color.Transparent)
        .javaScriptAccess(true)
        .javaScriptProxy({
          object: this.bridge,
          name: 'motuMathEdit',
          methodList: ['changed'],
          controller: this.controller
        })
        .onPageEnd(() => this.onPageEnd())

      if (this.hand()) {
        this.handPad()
      }

      if (this.error.length > 0) {
        Text(this.error)
          .fontSize(13)
          .fontColor('#E5484D')
          .width('100%')
          .maxLines(2)
      } else if (this.status.length > 0) {
        Text(this.status)
          .fontSize(13)
          .fontColor(Colors.textTertiary)
          .width('100%')
          .maxLines(2)
      }

      Row({ space: 10 }) {
        if (this.initial.length > 0) {
          Button('删除公式', { type: ButtonType.Capsule, stateEffect: true })
            .fontColor('#E5484D')
            .backgroundColor(Colors.glassFillStrong)
            .onClick(() => this.onRemove())
        }
        if (!this.loaded) {
          Text('正在打开公式编辑器…')
            .fontSize(13)
            .fontColor(Colors.textTertiary)
        }
        Blank()
        if (this.busy) {
          LoadingProgress()
            .width(24)
            .height(24)
        }
        Button('取消', { type: ButtonType.Capsule, stateEffect: true })
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.glassFillStrong)
          .onClick(() => this.onCancel())
        Button(this.initial.length > 0 ? '更新' : '插入', { type: ButtonType.Capsule, stateEffect: true })
          .backgroundColor(Colors.accent)
          .enabled(this.loaded && !this.busy)
          .onClick(() => this.submit())
      }
      .width('100%')
    }
    .width('100%')
    .height(this.contentHeight)
    .padding({ left: 16, right: 16, top: 4, bottom: 16 })
  }
}
