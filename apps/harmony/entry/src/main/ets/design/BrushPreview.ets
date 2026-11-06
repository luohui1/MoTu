/*
 * 笔样：绘图选项卡里每支笔画一小段它自己的笔迹（学 Concepts / Procreate 的笔刷预览），比一排长得差不多的笔尖图标好认。
 *   一段 S 形曲线，压力先轻后重再轻（像真实书写的一笔）；宽度规则照抄 cpp/stub/brush.h（毛笔起笔渐粗、书法笔随方向变宽…），
 *   粗细按笔型取一个固定的示意值（真实粗细看旁边的“粗细”档位），颜色 / 透明度跟笔刷槽。
 *   深色模式下很暗的墨色画成浅灰，免得在深色底上看不见。
 * 依据：Canvas / CanvasRenderingContext2D https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-components-canvas-canvas
 */
import { common, ConfigurationConstant } from '@kit.AbilityKit';
import { BrushKind } from './PenDock';

const PW: number = 46;
const PH: number = 22;
const N: number = 36;

/** 示意用的基础宽度（vp）：书写笔细、毛笔 / 书法笔粗一些、荧光笔 / 马克笔最粗 */
function previewBase(kind: BrushKind): number {
  switch (kind) {
    case BrushKind.Highlighter:
      return 9;
    case BrushKind.Marker:
      return 6;
    case BrushKind.Fineliner:
      return 1.1;
    case BrushKind.Ballpoint:
      return 1.7;
    case BrushKind.Pencil:
      return 2.0;
    case BrushKind.Brush:
      return 3.6;
    case BrushKind.Calligraphy:
      return 5.4;
    default:
      return 2.2;
  }
}

/** 与 cpp/stub/brush.h 的 BrushWalker 同一套规则（只用于预览） */
class PreviewWalker {
  private brush: string;
  private base: number;
  private has: boolean = false;
  private px: number = 0;
  private py: number = 0;
  private dist: number = 0;
  private spd: number = 0;
  private dir: boolean = false;
  private dx: number = 0;
  private dy: number = 0;

  constructor(brush: string, base: number) {
    this.brush = brush;
    this.base = base;
  }

  next(x: number, y: number, p: number): number {
    p = Math.min(1, Math.max(0, p));
    let seg: number = 0;
    let ux: number = 0;
    let uy: number = 0;
    if (this.has) {
      const ddx: number = x - this.px;
      const ddy: number = y - this.py;
      seg = Math.hypot(ddx, ddy);
      if (seg > 1e-4) {
        ux = ddx / seg;
        uy = ddy / seg;
      }
    }
    this.spd = this.has ? this.spd * 0.7 + seg * 0.3 : 0;
    this.dist += seg;
    if (seg > 0.3) {
      if (!this.dir) {
        this.dx = ux;
        this.dy = uy;
        this.dir = true;
      } else {
        this.dx = this.dx * 0.5 + ux * 0.5;
        this.dy = this.dy * 0.5 + uy * 0.5;
        const l: number = Math.hypot(this.dx, this.dy);
        if (l > 1e-4) {
          this.dx /= l;
          this.dy /= l;
        }
      }
    }
    this.has = true;
    this.px = x;
    this.py = y;
    return this.widthAt(p);
  }

  private widthAt(p: number): number {
    const b: number = this.base;
    switch (this.brush) {
      case 'ballpoint':
      case 'fineliner':
      case 'marker':
      case 'highlighter':
        return b;
      case 'pencil':
        return b * (0.7 + 0.5 * p);
      case 'brush': {
        const press: number = 0.15 + 1.9 * Math.pow(p, 1.3);
        const fast: number = Math.max(0.55, 1 / (1 + 0.06 * Math.max(0, this.spd - 1.5)));
        const start: number = 0.35 + 0.65 * Math.min(1, this.dist / (1.5 * b + 2));
        return b * press * fast * start;
      }
      case 'calligraphy': {
        let k: number = 0.6;
        if (this.dir) {
          k = 0.22 + 0.78 * Math.abs(Math.sin(Math.atan2(this.dy, this.dx) - Math.PI / 4));
        }
        return b * k * (0.75 + 0.5 * p);
      }
      default:
        return b * (0.45 + 1.1 * p);
    }
  }
}

/** 引擎笔型名（关掉压感的钢笔 / 铅笔按圆珠笔画，与 AppController 下发一致） */
function engineBrush(kind: BrushKind, pressureOn: boolean): string {
  if ((kind === BrushKind.Fountain || kind === BrushKind.Pencil) && !pressureOn) {
    return 'ballpoint';
  }
  return kind.toString();  // fountain 在 brush.h 里走默认（钢笔）规则
}

/** #RRGGBB 的相对亮度 0–1 */
function luminance(hex: string): number {
  const h: string = hex.replace('#', '');
  if (h.length < 6) {
    return 0;
  }
  const r: number = parseInt(h.substring(0, 2), 16) / 255;
  const g: number = parseInt(h.substring(2, 4), 16) / 255;
  const b: number = parseInt(h.substring(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

@Component
export struct BrushPreview {
  @Prop @Watch('redraw') kind: BrushKind = BrushKind.Fountain;
  @Prop @Watch('redraw') ink: string = '#2C2F36';
  @Prop @Watch('redraw') inkAlpha: number = 1;
  @Prop @Watch('redraw') pressureOn: boolean = true;
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private g: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private ready: boolean = false;

  private isDark(): boolean {
    try {
      const ctx: common.UIAbilityContext | undefined =
        this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      return ctx !== undefined && ctx.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    } catch (e) {
      return false;
    }
  }

  redraw(): void {
    if (!this.ready) {
      return;
    }
    const g: CanvasRenderingContext2D = this.g;
    g.clearRect(0, 0, PW, PH);
    const brush: string = engineBrush(this.kind, this.pressureOn);
    let col: string = this.ink;
    if (this.isDark() && luminance(col) < 0.3) {
      col = '#E6E8EE';
    }
    // 荧光笔整笔 0.35 透明（brush.h brushAlpha），其余跟笔刷槽的不透明度
    const alpha: number = brush === 'highlighter' ? 0.35 : this.inkAlpha;
    const base: number = previewBase(this.kind);
    const pad: number = Math.max(3, base * 0.6 + 1);
    const amp: number = Math.max(1.5, (PH - 2 * pad) / 2);
    const xs: number[] = [];
    const ys: number[] = [];
    const ws: number[] = [];
    const walker: PreviewWalker = new PreviewWalker(brush, base);
    for (let i = 0; i < N; ++i) {
      const t: number = i / (N - 1);
      const x: number = pad + t * (PW - 2 * pad);
      const y: number = PH / 2 - Math.sin(t * Math.PI * 2) * amp;
      // 先轻后重再轻：起笔 0.25，中段 0.95
      const p: number = 0.25 + 0.7 * Math.pow(Math.sin(t * Math.PI), 0.7);
      xs.push(x);
      ys.push(y);
      ws.push(walker.next(x, y, p));
    }
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.globalAlpha = alpha;
    let constant: boolean = true;
    for (let i = 1; i < N; ++i) {
      if (Math.abs(ws[i] - ws[0]) > 0.05) {
        constant = false;
        break;
      }
    }
    if (constant) {
      // 等宽笔：一条路径一次描完（半透明笔不会在接缝处叠深）
      g.lineWidth = ws[0];
      g.beginPath();
      g.moveTo(xs[0], ys[0]);
      for (let i = 1; i < N; ++i) {
        g.lineTo(xs[i], ys[i]);
      }
      g.stroke();
    } else {
      // 变宽笔：一段一段描，每段取两端宽度的平均
      for (let i = 1; i < N; ++i) {
        g.lineWidth = Math.max(0.4, (ws[i - 1] + ws[i]) / 2);
        g.beginPath();
        g.moveTo(xs[i - 1], ys[i - 1]);
        g.lineTo(xs[i], ys[i]);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  build() {
    Canvas(this.g)
      .width(PW)
      .height(PH)
      .onReady(() => {
        this.ready = true;
        this.redraw();
      })
  }
}
