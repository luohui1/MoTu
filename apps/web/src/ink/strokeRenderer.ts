/**
 * 墨图 Web 4.0 真实压感手写矢量笔迹引擎（基于开源 perfect-freehand）：
 *   - 铱金钢笔 (fountain)：起笔轻入 + 中段按压变化 + 收笔出锋
 *   - 东方秀丽笔 (brush)：强压感粗细反差 + 长出锋笔尖
 *   - 针管中性笔 (ballpoint)：低变化稳健书写手感
 *   - 木质素描铅笔 (pencil)：微哑光半透明质感
 *   - 斜头荧光笔 (highlighter)：宽幅低透明度平头高光带
 */
import getStroke, { StrokeOptions } from 'perfect-freehand';
import { InkPage, InkStroke, StrokeTool } from '../types';

function average(a: number, b: number): number {
  return (a + b) / 2;
}

/** 将 perfect-freehand 返回的轮廓点转为顺滑闭合二次贝塞尔 SVG Path */
export function getSvgPathFromStroke(points: number[][], closed = true): string {
  const len = points.length;
  if (len === 0) return '';
  if (len < 3) {
    const [x, y] = points[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} a 1 1 0 1 0 0.01 0 Z`;
  }

  let a = points[0];
  let b = points[1];
  const c = points[2];
  let result = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${average(b[0], c[0]).toFixed(2)},${average(b[1], c[1]).toFixed(2)} T`;

  for (let i = 2, max = len - 1; i < max; i += 1) {
    a = points[i];
    b = points[i + 1];
    result += `${average(a[0], b[0]).toFixed(2)},${average(a[1], b[1]).toFixed(2)} `;
  }
  if (closed) result += 'Z';
  return result;
}

function resolveStrokeOptions(
  tool: StrokeTool,
  baseWidth: number,
  thinning?: number,
  streamline?: number,
  hasRealPressure = false
): StrokeOptions {
  const w = Math.max(1.5, baseWidth);
  if (tool === 'highlighter') {
    return {
      size: Math.max(18, w * 4.2),
      thinning: 0,
      smoothing: 0.72,
      streamline: streamline ?? 0.68,
      simulatePressure: false,
      start: { cap: false },
      end: { cap: false }
    };
  }
  if (tool === 'brush') {
    return {
      size: w * 1.65,
      thinning: thinning ?? 0.84,
      smoothing: 0.65,
      streamline: streamline ?? 0.58,
      simulatePressure: !hasRealPressure,
      start: { taper: Math.min(36, w * 2.6), cap: true },
      end: { taper: Math.min(48, w * 4.2), cap: true }
    };
  }
  if (tool === 'ballpoint') {
    return {
      size: w,
      thinning: thinning ?? 0.14,
      smoothing: 0.48,
      streamline: streamline ?? 0.44,
      simulatePressure: !hasRealPressure,
      start: { cap: true },
      end: { cap: true }
    };
  }
  if (tool === 'pencil') {
    return {
      size: w,
      thinning: thinning ?? 0.36,
      smoothing: 0.32,
      streamline: streamline ?? 0.25,
      simulatePressure: !hasRealPressure,
      start: { taper: w * 0.8, cap: true },
      end: { taper: w * 1.1, cap: true }
    };
  }
  if (tool === 'laser') {
    return {
      size: 4.5,
      thinning: 0.25,
      smoothing: 0.65,
      streamline: 0.65,
      simulatePressure: false,
      start: { taper: 12 },
      end: { taper: 12 }
    };
  }
  // 默认 fountain 铱金钢笔
  return {
    size: w * 1.15,
    thinning: thinning ?? 0.62,
    smoothing: 0.58,
    streamline: streamline ?? 0.52,
    simulatePressure: !hasRealPressure,
    start: { taper: Math.min(20, w * 1.4), cap: true },
    end: { taper: Math.min(30, w * 2.4), cap: true }
  };
}

const finishedPaths = new WeakMap<InkStroke, Path2D>();

function buildInkPath(stroke: InkStroke, inProgress: boolean): Path2D | null {
  const pts = stroke.points;
  if (pts.length === 0) return null;

  const isUniformPressure = pts.every((pt) => Math.abs(pt.p - pts[0].p) < 0.03);
  const input = pts.map((pt) => [pt.x, pt.y, pt.p] as [number, number, number]);
  const opts = resolveStrokeOptions(
    stroke.tool,
    stroke.width,
    stroke.thinning,
    stroke.streamline,
    !isUniformPressure
  );
  opts.last = !inProgress;

  const outline = getStroke(input, opts);
  const d = getSvgPathFromStroke(outline);
  return d ? new Path2D(d) : null;
}

export function drawInkStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke, inProgress = false): void {
  let path = inProgress ? undefined : finishedPaths.get(stroke);
  if (!path) {
    const next = buildInkPath(stroke, inProgress);
    if (!next) return;
    path = next;
    if (!inProgress) finishedPaths.set(stroke, path);
  }

  ctx.save();
  const baseAlpha = stroke.opacity ?? (stroke.tool === 'highlighter' ? 0.32 : stroke.tool === 'pencil' ? 0.78 : 1);
  ctx.globalAlpha = stroke.tool === 'highlighter' ? Math.min(0.45, baseAlpha) : baseAlpha;
  ctx.fillStyle = stroke.tool === 'laser' ? '#EF4444' : stroke.color;

  if (stroke.tool === 'laser') {
    ctx.shadowColor = 'rgba(239, 68, 68, 0.72)';
    ctx.shadowBlur = 10;
  }

  ctx.fill(path);
  ctx.restore();
}

/** 生成 S 型手写样本预览 SVG Path，供笔盒参数面板实时反馈笔锋/压感/防抖曲线 */
export function buildPreviewStrokePath(
  widthPx: number,
  heightPx: number,
  settings: { tool: StrokeTool; size: number; thinning: number; streamline: number }
): string {
  const pts: Array<[number, number, number]> = [];
  const steps = 42;
  const padX = 18;
  const spanX = Math.max(40, widthPx - padX * 2);
  const midY = heightPx / 2;
  const ampY = Math.max(8, heightPx * 0.28);

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = padX + t * spanX;
    const y = midY - Math.sin(t * Math.PI * 2) * ampY;
    const p = 0.22 + 0.72 * Math.sin(t * Math.PI);
    pts.push([x, y, p]);
  }
  const opts = resolveStrokeOptions(
    settings.tool,
    settings.size,
    settings.thinning,
    settings.streamline,
    true
  );
  opts.last = true;
  return getSvgPathFromStroke(getStroke(pts, opts));
}

export function hitTestStroke(stroke: InkStroke, x: number, y: number, threshold = 14): boolean {
  const thr = Math.max(threshold, stroke.width * 0.75);
  for (const pt of stroke.points) {
    const dx = pt.x - x;
    const dy = pt.y - y;
    if (dx * dx + dy * dy <= thr * thr) {
      return true;
    }
  }
  return false;
}

export function exportInkPagePng(title: string, page: InkPage, dark: boolean): void {
  const width = 960;
  const height = 1280;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);
  ctx.fillStyle = dark ? '#1E222B' : '#FAF7F0';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = dark ? '#2D323E' : '#EAE3D4';
  ctx.lineWidth = 1;
  for (let y = 72; y < height - 40; y += 36) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(width - 40, y);
    ctx.stroke();
  }

  for (const s of page.strokes) {
    drawInkStroke(ctx, s);
  }

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${title.trim() || '手写笔记'}.png`;
  a.click();
}
