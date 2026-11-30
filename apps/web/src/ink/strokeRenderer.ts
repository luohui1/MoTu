/**
 * 浏览器压感手写笔迹渲染、擦除命中与导出工具（支持钢笔动态笔锋 / 圆珠笔 / 荧光笔）。
 */
import { InkPage, InkStroke } from '../types';

export function drawInkStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.tool === 'laser' ? '#EF4444' : stroke.color;
  ctx.fillStyle = stroke.tool === 'laser' ? '#EF4444' : stroke.color;
  ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.34 : stroke.tool === 'pencil' ? 0.72 : 1;
  if (stroke.tool === 'laser') {
    ctx.shadowColor = 'rgba(239, 68, 68, 0.75)';
    ctx.shadowBlur = 10;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(1, stroke.width * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'fountain') {
    // 钢笔：分段按压感平滑变宽
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const pressure = Math.max(0.25, Math.min(1.3, (prev.p + cur.p) * 0.72));
      ctx.lineWidth = Math.max(1, stroke.width * pressure);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // 圆珠笔与荧光笔：二次贝塞尔中点平滑曲线
  ctx.lineWidth = stroke.width;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function hitTestStroke(stroke: InkStroke, x: number, y: number, threshold = 14): boolean {
  const thr = Math.max(threshold, stroke.width * 0.7);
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

  // 辅助底纹横线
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
