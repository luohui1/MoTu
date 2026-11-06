/*
 * 笔身（笔栏里的笔）：用户要“笔的样子”（2026-11-05：“笔刷没有笔的样子，就是需要那个笔的样子”；“你自己设计笔就行，不用完全照抄”）。
 * 墨图自己的笔：白色笔杆 + 柔和的圆柱高光；笔杆靠笔尖一端套一圈当前墨色的色环；笔尖按笔型各画各的：
 *   钢笔：金属笔尖 + 中缝 + 透气孔（墨色）；圆珠笔：锥形笔头 + 金属尖 + 墨色小珠；铅笔：削开的木头 + 墨色笔芯；
 *   荧光笔：斜切毡头（半透明墨色）；马克笔：圆头毡尖（墨色）；针管笔：细金属管 + 墨色针尖；
 *   毛笔：金属笔箍 + 墨色渐变的笔毫；书法笔：平头宽笔尖，尖端一道墨色；套索：锥形笔头 + 虚线圈；
 *   橡皮：一块方形橡皮（用户 2026-11-05：“橡皮擦做成方块”）——粉色橡皮块 + 蓝色纸套。
 * 画法：Canvas 2D，按“笔尖朝上”的坐标画（宽 W、长 L），朝左 / 朝右时整体旋转；笔杆比显示区长，由笔栏裁掉，
 * 看起来像笔从笔栏边缘伸出来（选中的笔伸得更多，由笔栏用 translate 控制）。
 * 依据：Canvas / CanvasRenderingContext2D https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-components-canvas-canvas
 */

/** 笔尖朝向 */
export enum PenDir {
  Up = 0,
  Left = 1,
  Right = 2
}

/** 笔的粗细方向尺寸 */
export const PEN_W: number = 36;
/** 笔的长度方向尺寸（比显示区长，多出的笔杆被笔栏裁掉） */
export const PEN_L: number = 84;
/** 橡皮 / 套索在笔身里的名字（不是 BrushKind） */
export const PEN_ERASER: string = 'eraser';
export const PEN_LASSO: string = 'lasso';
/** 激光笔：深色金属笔杆 + 红色发光笔头（演示用，笔迹不落盘） */
export const PEN_LASER: string = 'laser';

const CX: number = PEN_W / 2;

function clamp255(v: number): number {
  return Math.round(Math.min(255, Math.max(0, v)));
}

function parseHex(hex: string): number[] {
  let h: string = hex.replace('#', '');
  if (h.length === 8) {
    h = h.substring(2);  // #AARRGGBB → 只取颜色
  }
  if (h.length !== 6) {
    return [44, 47, 54];
  }
  return [parseInt(h.substring(0, 2), 16), parseInt(h.substring(2, 4), 16), parseInt(h.substring(4, 6), 16)];
}

function rgba(hex: string, a: number): string {
  const c: number[] = parseHex(hex);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

/** k > 0 变亮（向白），k < 0 变暗（向黑） */
function tint(hex: string, k: number, a: number = 1): string {
  const c: number[] = parseHex(hex);
  const f = (v: number): number => k >= 0 ? clamp255(v + (255 - v) * k) : clamp255(v * (1 + k));
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`;
}

@Component
export struct PenBody {
  /** BrushKind 的值（fountain / ballpoint / pencil / highlighter / marker / fineliner / brush / calligraphy），或 PEN_ERASER / PEN_LASSO */
  @Prop @Watch('redraw') kind: string = 'fountain';
  @Prop @Watch('redraw') ink: string = '#2C2F36';
  @Prop @Watch('redraw') inkAlpha: number = 1;
  @Prop @Watch('redraw') dir: number = PenDir.Up;
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private g: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private ready: boolean = false;

  private canvasW(): number {
    return this.dir === PenDir.Up ? PEN_W : PEN_L;
  }

  private canvasH(): number {
    return this.dir === PenDir.Up ? PEN_L : PEN_W;
  }

  // ---------------- 材质 ----------------

  /** 白色笔杆：横向圆柱高光 */
  private bodyFill(x0: number, x1: number): CanvasGradient {
    const gr: CanvasGradient = this.g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#CDD2D9');
    gr.addColorStop(0.16, '#EEF0F3');
    gr.addColorStop(0.4, '#FFFFFF');
    gr.addColorStop(0.72, '#F1F3F5');
    gr.addColorStop(1, '#C4CAD2');
    return gr;
  }

  private metalFill(x0: number, x1: number): CanvasGradient {
    const gr: CanvasGradient = this.g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#7E8590');
    gr.addColorStop(0.3, '#D9DDE2');
    gr.addColorStop(0.5, '#F4F5F7');
    gr.addColorStop(0.75, '#A9AFB8');
    gr.addColorStop(1, '#737A85');
    return gr;
  }

  private inkFill(x0: number, x1: number, a: number): CanvasGradient {
    const gr: CanvasGradient = this.g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, tint(this.ink, -0.25, a));
    gr.addColorStop(0.4, tint(this.ink, 0.25, a));
    gr.addColorStop(1, tint(this.ink, -0.3, a));
    return gr;
  }

  private woodFill(x0: number, x1: number): CanvasGradient {
    const gr: CanvasGradient = this.g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#D6A86E');
    gr.addColorStop(0.45, '#F6DDB6');
    gr.addColorStop(1, '#C99558');
    return gr;
  }

  // ---------------- 形状 ----------------

  private poly(pts: number[]): void {
    const g: CanvasRenderingContext2D = this.g;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i + 1 < pts.length; i += 2) {
      g.lineTo(pts[i], pts[i + 1]);
    }
    g.closePath();
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const g: CanvasRenderingContext2D = this.g;
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  private edge(): void {
    this.g.strokeStyle = 'rgba(0,0,0,0.10)';
    this.g.lineWidth = 0.6;
    this.g.stroke();
  }

  /** 笔杆（从 top 一直到画布末端）+ 墨色色环 */
  private body(top: number, half: number, band: boolean): void {
    const g: CanvasRenderingContext2D = this.g;
    this.poly([CX - half, top, CX + half, top, CX + half, PEN_L + 2, CX - half, PEN_L + 2]);
    g.fillStyle = this.bodyFill(CX - half, CX + half);
    g.fill();
    this.edge();
    if (band) {
      this.poly([CX - half, top + 5, CX + half, top + 5, CX + half, top + 9, CX - half, top + 9]);
      g.fillStyle = this.inkFill(CX - half, CX + half, 1);
      g.fill();
    }
  }

  /** 笔杆顶端收窄成锥形（白色），返回锥顶 y */
  private cone(top: number, half: number, tipY: number, tipHalf: number): void {
    const g: CanvasRenderingContext2D = this.g;
    this.poly([CX - half, top, CX - tipHalf, tipY, CX + tipHalf, tipY, CX + half, top]);
    g.fillStyle = this.bodyFill(CX - half, CX + half);
    g.fill();
    this.edge();
  }

  private drawFountain(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(36, 8, true);
    // 肩部 + 金属握位
    this.poly([CX - 8, 36, CX - 6, 29, CX + 6, 29, CX + 8, 36]);
    g.fillStyle = this.bodyFill(CX - 8, CX + 8);
    g.fill();
    this.edge();
    this.roundRect(CX - 5.5, 22, 11, 7.5, 1.5);
    g.fillStyle = this.metalFill(CX - 5.5, CX + 5.5);
    g.fill();
    // 笔尖
    g.beginPath();
    g.moveTo(CX - 5, 22.5);
    g.bezierCurveTo(CX - 5.2, 14, CX - 1.6, 7, CX, 1.5);
    g.bezierCurveTo(CX + 1.6, 7, CX + 5.2, 14, CX + 5, 22.5);
    g.closePath();
    g.fillStyle = this.metalFill(CX - 5, CX + 5);
    g.fill();
    this.edge();
    g.beginPath();
    g.moveTo(CX, 3.5);
    g.lineTo(CX, 14.5);
    g.strokeStyle = 'rgba(40,44,52,0.55)';
    g.lineWidth = 0.8;
    g.stroke();
    g.beginPath();
    g.arc(CX, 16, 1.4, 0, Math.PI * 2);
    g.fillStyle = this.ink;
    g.fill();
  }

  private drawBallpoint(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(36, 8, true);
    this.cone(36, 8, 12, 2.6);
    this.poly([CX - 2.6, 12, CX - 1, 4.2, CX + 1, 4.2, CX + 2.6, 12]);
    g.fillStyle = this.metalFill(CX - 2.6, CX + 2.6);
    g.fill();
    g.beginPath();
    g.arc(CX, 3.6, 1.1, 0, Math.PI * 2);
    g.fillStyle = this.ink;
    g.fill();
  }

  private drawPencil(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(38, 8, true);
    this.poly([CX - 8, 38.5, CX - 2.8, 12, CX + 2.8, 12, CX + 8, 38.5]);
    g.fillStyle = this.woodFill(CX - 8, CX + 8);
    g.fill();
    this.edge();
    // 削笔留下的波浪边
    g.fillStyle = this.bodyFill(CX - 8, CX + 8);
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.arc(CX + i * 5.33, 38.5, 2.67, Math.PI, 0);
      g.fill();
    }
    // 笔芯
    this.poly([CX - 2.8, 12, CX, 2.5, CX + 2.8, 12]);
    g.fillStyle = this.inkFill(CX - 2.8, CX + 2.8, 1);
    g.fill();
  }

  private drawHighlighter(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(34, 10, true);
    this.roundRect(CX - 7, 26, 14, 8.5, 1.5);
    g.fillStyle = '#E3E6EA';
    g.fill();
    this.edge();
    // 斜切毡头
    this.poly([CX - 6, 26.5, CX - 6, 13, CX + 6, 5, CX + 6, 26.5]);
    g.fillStyle = this.inkFill(CX - 6, CX + 6, 0.9);
    g.fill();
    this.edge();
    this.poly([CX - 4.5, 24, CX - 4.5, 14, CX - 2.5, 12.7, CX - 2.5, 24]);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fill();
  }

  private drawMarker(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(34, 10, true);
    this.roundRect(CX - 7, 26, 14, 8.5, 1.5);
    g.fillStyle = '#E3E6EA';
    g.fill();
    this.edge();
    g.beginPath();
    g.moveTo(CX - 5, 26.5);
    g.lineTo(CX - 5, 12);
    g.quadraticCurveTo(CX - 5, 4, CX, 4);
    g.quadraticCurveTo(CX + 5, 4, CX + 5, 12);
    g.lineTo(CX + 5, 26.5);
    g.closePath();
    g.fillStyle = this.inkFill(CX - 5, CX + 5, Math.max(0.5, this.inkAlpha));
    g.fill();
    this.edge();
  }

  private drawFineliner(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(36, 8, true);
    this.cone(36, 8, 20, 3);
    this.poly([CX - 1.3, 20, CX - 1.3, 5, CX + 1.3, 5, CX + 1.3, 20]);
    g.fillStyle = this.metalFill(CX - 1.3, CX + 1.3);
    g.fill();
    this.poly([CX - 0.8, 5, CX - 0.8, 1.8, CX + 0.8, 1.8, CX + 0.8, 5]);
    g.fillStyle = this.ink;
    g.fill();
  }

  private drawBrush(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(37, 8, true);
    this.roundRect(CX - 6.5, 27.5, 13, 10, 2);
    g.fillStyle = this.metalFill(CX - 6.5, CX + 6.5);
    g.fill();
    // 笔毫：上深下浅
    g.beginPath();
    g.moveTo(CX - 6.2, 28);
    g.bezierCurveTo(CX - 7, 18, CX - 2.2, 9, CX, 1);
    g.bezierCurveTo(CX + 2.2, 9, CX + 7, 18, CX + 6.2, 28);
    g.closePath();
    const gr: CanvasGradient = g.createLinearGradient(0, 1, 0, 28);
    gr.addColorStop(0, tint(this.ink, -0.1, 1));
    gr.addColorStop(0.55, tint(this.ink, 0.15, 0.85));
    gr.addColorStop(1, tint(this.ink, 0.55, 0.55));
    g.fillStyle = gr;
    g.fill();
    this.edge();
  }

  private drawCalligraphy(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(36, 8, true);
    this.poly([CX - 8, 36, CX - 6, 29, CX + 6, 29, CX + 8, 36]);
    g.fillStyle = this.bodyFill(CX - 8, CX + 8);
    g.fill();
    this.edge();
    this.roundRect(CX - 5.5, 22, 11, 7.5, 1.5);
    g.fillStyle = this.metalFill(CX - 5.5, CX + 5.5);
    g.fill();
    // 平头宽笔尖
    this.poly([CX - 5, 22.5, CX - 4.6, 7, CX + 4.6, 7, CX + 5, 22.5]);
    g.fillStyle = this.metalFill(CX - 5, CX + 5);
    g.fill();
    this.edge();
    this.poly([CX - 4.6, 7.2, CX - 4.6, 4.4, CX + 4.6, 4.4, CX + 4.6, 7.2]);
    g.fillStyle = this.ink;
    g.fill();
    g.beginPath();
    g.moveTo(CX, 7.5);
    g.lineTo(CX, 16);
    g.strokeStyle = 'rgba(40,44,52,0.55)';
    g.lineWidth = 0.8;
    g.stroke();
    g.beginPath();
    g.arc(CX, 17.4, 1.2, 0, Math.PI * 2);
    g.fillStyle = 'rgba(40,44,52,0.6)';
    g.fill();
  }

  /** 方形橡皮：宽的粉色橡皮块，后半截套着纸套（纸套延伸到画布末端，被笔栏裁掉） */
  private drawEraser(): void {
    const g: CanvasRenderingContext2D = this.g;
    const half: number = 13;
    // 橡皮块（略带倒角）
    this.roundRect(CX - half, 4, half * 2, PEN_L, 4);
    const rubber: CanvasGradient = g.createLinearGradient(CX - half, 0, CX + half, 0);
    rubber.addColorStop(0, '#EE9AA6');
    rubber.addColorStop(0.35, '#FBD6DC');
    rubber.addColorStop(1, '#E58A97');
    g.fillStyle = rubber;
    g.fill();
    this.edge();
    // 擦过的那一头：浅一点的斜面
    this.poly([CX - half + 1, 5, CX + half - 1, 5, CX + half - 1, 9, CX - half + 1, 9]);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fill();
    // 纸套
    this.poly([CX - half - 0.5, 24, CX + half + 0.5, 24, CX + half + 0.5, PEN_L + 2, CX - half - 0.5, PEN_L + 2]);
    const sleeve: CanvasGradient = g.createLinearGradient(CX - half, 0, CX + half, 0);
    sleeve.addColorStop(0, '#3E78D6');
    sleeve.addColorStop(0.4, '#6FA2F0');
    sleeve.addColorStop(1, '#3569C2');
    g.fillStyle = sleeve;
    g.fill();
    this.edge();
    // 纸套上的白色细条
    this.poly([CX - half - 0.5, 29, CX + half + 0.5, 29, CX + half + 0.5, 31, CX - half - 0.5, 31]);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fill();
  }

  private drawLasso(): void {
    const g: CanvasRenderingContext2D = this.g;
    this.body(36, 8, false);
    this.cone(36, 8, 16, 2.4);
    this.poly([CX - 2.4, 16, CX - 0.8, 9, CX + 0.8, 9, CX + 2.4, 16]);
    g.fillStyle = this.metalFill(CX - 2.4, CX + 2.4);
    g.fill();
    g.save();
    g.setLineDash([3, 2.2]);
    g.beginPath();
    g.ellipse(CX, 8.5, 12.5, 6, 0, 0, Math.PI * 2);
    g.strokeStyle = '#2F80ED';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }

  private drawLaser(): void {
    const g: CanvasRenderingContext2D = this.g;
    // 深灰金属笔杆 + 一圈红色按钮
    this.poly([CX - 7, 26, CX + 7, 26, CX + 7, PEN_L + 2, CX - 7, PEN_L + 2]);
    const gr: CanvasGradient = g.createLinearGradient(CX - 7, 0, CX + 7, 0);
    gr.addColorStop(0, '#3A3F48');
    gr.addColorStop(0.45, '#7A818C');
    gr.addColorStop(1, '#2E333B');
    g.fillStyle = gr;
    g.fill();
    this.edge();
    this.roundRect(CX - 2.6, 38, 5.2, 8, 2.6);
    g.fillStyle = '#FF3B30';
    g.fill();
    // 笔头：金属短锥 + 红色光点和光晕
    this.poly([CX - 7, 26, CX - 4, 14, CX + 4, 14, CX + 7, 26]);
    g.fillStyle = this.metalFill(CX - 7, CX + 7);
    g.fill();
    this.edge();
    const glow: CanvasGradient = g.createRadialGradient(CX, 9, 0.5, CX, 9, 9);
    glow.addColorStop(0, 'rgba(255,59,48,0.95)');
    glow.addColorStop(0.35, 'rgba(255,59,48,0.45)');
    glow.addColorStop(1, 'rgba(255,59,48,0)');
    g.beginPath();
    g.arc(CX, 9, 9, 0, Math.PI * 2);
    g.fillStyle = glow;
    g.fill();
    g.beginPath();
    g.arc(CX, 12.5, 2, 0, Math.PI * 2);
    g.fillStyle = '#FF3B30';
    g.fill();
  }

  redraw(): void {
    if (!this.ready) {
      return;
    }
    const g: CanvasRenderingContext2D = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, PEN_L + 4, PEN_L + 4);
    // 笔尖朝上画；朝左：(x, y) → (y, W − x)；朝右：(x, y) → (L − y, x)
    if (this.dir === PenDir.Left) {
      g.translate(0, PEN_W);
      g.rotate(-Math.PI / 2);
    } else if (this.dir === PenDir.Right) {
      g.translate(PEN_L, 0);
      g.rotate(Math.PI / 2);
    }
    switch (this.kind) {
      case 'ballpoint':
        this.drawBallpoint();
        break;
      case 'pencil':
        this.drawPencil();
        break;
      case 'highlighter':
        this.drawHighlighter();
        break;
      case 'marker':
        this.drawMarker();
        break;
      case 'fineliner':
        this.drawFineliner();
        break;
      case 'brush':
        this.drawBrush();
        break;
      case 'calligraphy':
        this.drawCalligraphy();
        break;
      case PEN_ERASER:
        this.drawEraser();
        break;
      case PEN_LASSO:
        this.drawLasso();
        break;
      case PEN_LASER:
        this.drawLaser();
        break;
      default:
        this.drawFountain();
        break;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  build() {
    Canvas(this.g)
      .width(this.canvasW())
      .height(this.canvasH())
      .onReady(() => {
        this.ready = true;
        this.redraw();
      })
      .onAreaChange(() => {
        // 朝向变了画布尺寸跟着变，尺寸生效后重画
        this.redraw();
      })
  }
}
