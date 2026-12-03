import { LineDashStyle, LineRouteStyle, MapLayout, PortSide, RelationLink } from '../types';
import type { NodeBox } from './layout';

export interface AnchorPoint {
  x: number;
  y: number;
  side: Exclude<PortSide, 'auto'>;
  nx: number;
  ny: number;
}

export interface RoutedConnection {
  d: string;
  /** 标签与中点手柄坐标 */
  mx: number;
  my: number;
  /** 起点坐标与进入画布的切向角（度，用于绘制双向起点箭头） */
  x1: number;
  y1: number;
  startAngleDeg: number;
  /** 终点坐标与指向目标的切向角（度，用于绘制终点箭头） */
  x2: number;
  y2: number;
  endAngleDeg: number;
  fromSide: Exclude<PortSide, 'auto'>;
  toSide: Exclude<PortSide, 'auto'>;
}

const SIDE_NORMAL: Record<Exclude<PortSide, 'auto'>, { nx: number; ny: number }> = {
  n: { nx: 0, ny: -1 },
  s: { nx: 0, ny: 1 },
  w: { nx: -1, ny: 0 },
  e: { nx: 1, ny: 0 }
};

export function getBoxPortPoint(box: NodeBox, side: Exclude<PortSide, 'auto'>): AnchorPoint {
  const { nx, ny } = SIDE_NORMAL[side];
  switch (side) {
    case 'n':
      return { x: box.x + box.w / 2, y: box.y, side, nx, ny };
    case 's':
      return { x: box.x + box.w / 2, y: box.y + box.h, side, nx, ny };
    case 'w':
      return { x: box.x, y: box.y + box.h / 2, side, nx, ny };
    case 'e':
      return { x: box.x + box.w, y: box.y + box.h / 2, side, nx, ny };
  }
}

/** 根据某点坐标判断离矩形哪条边的端口最近 */
export function resolveNearestBoxPort(box: NodeBox, wx: number, wy: number): Exclude<PortSide, 'auto'> {
  const candidates: Array<Exclude<PortSide, 'auto'>> = ['n', 's', 'w', 'e'];
  let best: Exclude<PortSide, 'auto'> = 'e';
  let bestDist = Infinity;
  for (const s of candidates) {
    const pt = getBoxPortPoint(box, s);
    const d = Math.hypot(wx - pt.x, wy - pt.y);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

/** 自动为两个矩形挑选最自然、不绕圈的相对连接边 */
export function chooseAutoPorts(
  a: NodeBox,
  b: NodeBox,
  fromPort?: PortSide,
  toPort?: PortSide
): [Exclude<PortSide, 'auto'>, Exclude<PortSide, 'auto'>] {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;

  // 判断水平还是垂直间距更显著（结合各自宽高留白）
  const gapX = dx >= 0 ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
  const gapY = dy >= 0 ? b.y - (a.y + a.h) : a.y - (b.y + b.h);

  let autoFrom: Exclude<PortSide, 'auto'>;
  let autoTo: Exclude<PortSide, 'auto'>;

  if (gapY > gapX && Math.abs(dy) > 24) {
    autoFrom = dy >= 0 ? 's' : 'n';
    autoTo = dy >= 0 ? 'n' : 's';
  } else if (gapX >= gapY && Math.abs(dx) > 24) {
    autoFrom = dx >= 0 ? 'e' : 'w';
    autoTo = dx >= 0 ? 'w' : 'e';
  } else if (Math.abs(dx) >= Math.abs(dy)) {
    autoFrom = dx >= 0 ? 'e' : 'w';
    autoTo = dx >= 0 ? 'w' : 'e';
  } else {
    autoFrom = dy >= 0 ? 's' : 'n';
    autoTo = dy >= 0 ? 'n' : 's';
  }

  return [
    fromPort && fromPort !== 'auto' ? fromPort : autoFrom,
    toPort && toPort !== 'auto' ? toPort : autoTo
  ];
}

/** 将折线顶点序列转为圆角 SVG Path（横平竖直且拐角柔和） */
export function buildRoundedPolylinePath(pts: Array<{ x: number; y: number }>, radius = 10): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  // 剔除连续重合点
  const clean: Array<{ x: number; y: number }> = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) > 0.8) {
      clean.push(pts[i]);
    }
  }
  if (clean.length === 1) return `M ${clean[0].x} ${clean[0].y}`;
  if (clean.length === 2) return `M ${clean[0].x} ${clean[0].y} L ${clean[1].x} ${clean[1].y}`;

  const cmds: string[] = [`M ${Math.round(clean[0].x * 10) / 10} ${Math.round(clean[0].y * 10) / 10}`];
  for (let i = 1; i < clean.length - 1; i++) {
    const p0 = clean[i - 1];
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const v1x = p0.x - p1.x;
    const v1y = p0.y - p1.y;
    const v2x = p2.x - p1.x;
    const v2y = p2.y - p1.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    // 共线点直接跳过圆角
    const cross = Math.abs(v1x * v2y - v1y * v2x);
    if (len1 < 2 || len2 < 2 || cross < 0.01 * len1 * len2) {
      cmds.push(`L ${Math.round(p1.x * 10) / 10} ${Math.round(p1.y * 10) / 10}`);
      continue;
    }
    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    const s1x = p1.x + (v1x / len1) * r;
    const s1y = p1.y + (v1y / len1) * r;
    const s2x = p1.x + (v2x / len2) * r;
    const s2y = p1.y + (v2y / len2) * r;
    cmds.push(
      `L ${Math.round(s1x * 10) / 10} ${Math.round(s1y * 10) / 10}`,
      `Q ${Math.round(p1.x * 10) / 10} ${Math.round(p1.y * 10) / 10}, ${Math.round(s2x * 10) / 10} ${Math.round(s2y * 10) / 10}`
    );
  }
  const last = clean[clean.length - 1];
  cmds.push(`L ${Math.round(last.x * 10) / 10} ${Math.round(last.y * 10) / 10}`);
  return cmds.join(' ');
}

function angleDeg(dx: number, dy: number): number {
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** 计算正交折线顶点序列与中点坐标 */
function computeOrthogonalPoints(
  p1: AnchorPoint,
  p2: AnchorPoint,
  bendOffset?: { x: number; y: number }
): { pts: Array<{ x: number; y: number }>; mx: number; my: number } {
  const stub = 22;
  const s1 = { x: p1.x + p1.nx * stub, y: p1.y + p1.ny * stub };
  const s2 = { x: p2.x + p2.nx * stub, y: p2.y + p2.ny * stub };
  const bx = bendOffset?.x ?? 0;
  const by = bendOffset?.y ?? 0;

  const h1 = p1.nx !== 0;
  const h2 = p2.nx !== 0;

  if (h1 && h2) {
    // 两侧均为左右出线：共享竖直中段 midX
    const forward = (p2.x - p1.x) * p1.nx > 24 && p1.nx === -p2.nx;
    const baseMidX = forward ? (p1.x + p2.x) / 2 : (s1.x + s2.x) / 2;
    const midX = baseMidX + bx;
    const pts = [
      { x: p1.x, y: p1.y },
      { x: midX, y: p1.y },
      { x: midX, y: p2.y },
      { x: p2.x, y: p2.y }
    ];
    return { pts, mx: midX, my: (p1.y + p2.y) / 2 + by * 0.2 };
  }

  if (!h1 && !h2) {
    // 两侧均为上下出线：共享水平中段 midY
    const forward = (p2.y - p1.y) * p1.ny > 24 && p1.ny === -p2.ny;
    const baseMidY = forward ? (p1.y + p2.y) / 2 : (s1.y + s2.y) / 2;
    const midY = baseMidY + by;
    const pts = [
      { x: p1.x, y: p1.y },
      { x: p1.x, y: midY },
      { x: p2.x, y: midY },
      { x: p2.x, y: p2.y }
    ];
    return { pts, mx: (p1.x + p2.x) / 2 + bx * 0.2, my: midY };
  }

  if (h1 && !h2) {
    // 水平出 -> 垂直入：L 形或三段 Z 形
    const canSingleCorner = (p2.x - p1.x) * p1.nx >= 8 && (p1.y - p2.y) * p2.ny >= 8 && bx === 0 && by === 0;
    if (canSingleCorner) {
      const corner = { x: p2.x, y: p1.y };
      return {
        pts: [{ x: p1.x, y: p1.y }, corner, { x: p2.x, y: p2.y }],
        mx: (p1.x + corner.x + p2.x) / 3,
        my: (p1.y + corner.y + p2.y) / 3
      };
    }
    const midX = s1.x + bx;
    const midY = s2.y + by;
    return {
      pts: [
        { x: p1.x, y: p1.y },
        { x: midX, y: p1.y },
        { x: midX, y: midY },
        { x: p2.x, y: midY },
        { x: p2.x, y: p2.y }
      ],
      mx: (midX + p2.x) / 2,
      my: midY
    };
  }

  // 垂直出 -> 水平入
  const canSingleCorner = (p2.y - p1.y) * p1.ny >= 8 && (p1.x - p2.x) * p2.nx >= 8 && bx === 0 && by === 0;
  if (canSingleCorner) {
    const corner = { x: p1.x, y: p2.y };
    return {
      pts: [{ x: p1.x, y: p1.y }, corner, { x: p2.x, y: p2.y }],
      mx: (p1.x + corner.x + p2.x) / 3,
      my: (p1.y + corner.y + p2.y) / 3
    };
  }
  const midY = s1.y + by;
  const midX = s2.x + bx;
  return {
    pts: [
      { x: p1.x, y: p1.y },
      { x: p1.x, y: midY },
      { x: midX, y: midY },
      { x: midX, y: p2.y },
      { x: p2.x, y: p2.y }
    ],
    mx: midX,
    my: (midY + p2.y) / 2
  };
}

/**
 * 统一计算任意两个线框之间的连线路径（支持 curve / elbow / straight + 中点拖拽调弯度 + 真实切向箭头角）
 */
export function buildSmartConnection(
  a: NodeBox,
  b: NodeBox,
  rel?: Partial<Pick<RelationLink, 'fromPort' | 'toPort' | 'style' | 'bendOffset'>>
): RoutedConnection {
  const [fromSide, toSide] = chooseAutoPorts(a, b, rel?.fromPort, rel?.toPort);
  const p1 = getBoxPortPoint(a, fromSide);
  const p2 = getBoxPortPoint(b, toSide);
  const style: LineRouteStyle = rel?.style ?? 'curve';
  const bx = rel?.bendOffset?.x ?? 0;
  const by = rel?.bendOffset?.y ?? 0;

  if (style === 'straight') {
    if (bx === 0 && by === 0) {
      const ang = angleDeg(p2.x - p1.x, p2.y - p1.y);
      return {
        d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
        mx: (p1.x + p2.x) / 2,
        my: (p1.y + p2.y) / 2,
        x1: p1.x,
        y1: p1.y,
        startAngleDeg: ang + 180,
        x2: p2.x,
        y2: p2.y,
        endAngleDeg: ang,
        fromSide,
        toSide
      };
    }
    // 直线带手动折点时平滑过渡为折角双段线
    const mid = { x: (p1.x + p2.x) / 2 + bx, y: (p1.y + p2.y) / 2 + by };
    return {
      d: buildRoundedPolylinePath([{ x: p1.x, y: p1.y }, mid, { x: p2.x, y: p2.y }], 8),
      mx: mid.x,
      my: mid.y,
      x1: p1.x,
      y1: p1.y,
      startAngleDeg: angleDeg(p1.x - mid.x, p1.y - mid.y),
      x2: p2.x,
      y2: p2.y,
      endAngleDeg: angleDeg(p2.x - mid.x, p2.y - mid.y),
      fromSide,
      toSide
    };
  }

  if (style === 'elbow') {
    const { pts, mx, my } = computeOrthogonalPoints(p1, p2, rel?.bendOffset);
    const d = buildRoundedPolylinePath(pts, 10);
    const second = pts[1] ?? p2;
    const penult = pts[pts.length - 2] ?? p1;
    return {
      d,
      mx,
      my,
      x1: p1.x,
      y1: p1.y,
      startAngleDeg: angleDeg(p1.x - second.x, p1.y - second.y),
      x2: p2.x,
      y2: p2.y,
      endAngleDeg: angleDeg(p2.x - penult.x, p2.y - penult.y),
      fromSide,
      toSide
    };
  }

  // style === 'curve'：根据出线法向构造自然不缠绕的三次贝塞尔曲线，并叠加用户中点偏移量
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const tension = Math.min(160, Math.max(34, dist * 0.42));
  const c1x = p1.x + p1.nx * tension + bx * 1.33;
  const c1y = p1.y + p1.ny * tension + by * 1.33;
  const c2x = p2.x + p2.nx * tension + bx * 1.33;
  const c2y = p2.y + p2.ny * tension + by * 1.33;

  const d = `M ${p1.x} ${p1.y} C ${Math.round(c1x)} ${Math.round(c1y)}, ${Math.round(c2x)} ${Math.round(c2y)}, ${p2.x} ${p2.y}`;
  // 三次贝塞尔 t=0.5 精确点
  const mx = (p1.x + 3 * c1x + 3 * c2x + p2.x) / 8;
  const my = (p1.y + 3 * c1y + 3 * c2y + p2.y) / 8;
  const startTanX = p1.x - c1x;
  const startTanY = p1.y - c1y;
  const endTanX = p2.x - c2x;
  const endTanY = p2.y - c2y;

  return {
    d,
    mx,
    my,
    x1: p1.x,
    y1: p1.y,
    startAngleDeg: Math.hypot(startTanX, startTanY) > 0.5 ? angleDeg(startTanX, startTanY) : angleDeg(-p1.nx, -p1.ny),
    x2: p2.x,
    y2: p2.y,
    endAngleDeg: Math.hypot(endTanX, endTanY) > 0.5 ? angleDeg(endTanX, endTanY) : angleDeg(-p2.nx, -p2.ny),
    fromSide,
    toSide
  };
}

/** 构造以 (x, y) 为尖端、朝向 deg 度的锐利矢量箭头多边形路径 */
export function buildArrowheadPath(x: number, y: number, deg: number, size = 9): string {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const backX = x - cos * size;
  const backY = y - sin * size;
  const wing = size * 0.52;
  const lx = backX + sin * wing;
  const ly = backY - cos * wing;
  const rx = backX - sin * wing;
  const ry = backY + cos * wing;
  return `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)} L ${rx.toFixed(1)} ${ry.toFixed(1)}`;
}

export function resolveDashArray(dash?: LineDashStyle): string | undefined {
  if (dash === 'dashed') return '7 5';
  if (dash === 'dotted') return '2.2 4.5';
  return undefined;
}

/**
 * 导图树分支路径生成：
 * - curve：带主干出线短茎的平滑曲线（避免多个分支从同一点扇形交叉缠绕）
 * - elbow：共享竖直/水平汇流主干的圆角正交折线（结构最清爽）
 * - straight：主干短茎 + 利落直连
 */
export function buildCleanTreePath(
  a: NodeBox,
  b: NodeBox,
  layoutMode?: MapLayout,
  lineStyle: LineRouteStyle = 'curve'
): { d: string; mx: number; my: number } {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;

  if (layoutMode === 'fishbone') {
    const x1 = bcx < acx ? a.x : a.x + a.w;
    const y1 = acy;
    const x2 = bcx + b.w * 0.12;
    const y2 = bcy >= acy ? b.y : b.y + b.h;
    const d = lineStyle === 'straight'
      ? `M ${x1} ${y1} L ${x2} ${y2}`
      : `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${y1}, ${x2} ${y2}`;
    return { d, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
  }

  const verticalMode =
    layoutMode === 'org-down' ||
    ((layoutMode === 'timeline' || Math.abs(bcy - acy) > 40) &&
      Math.abs(bcx - acx) < Math.max(a.w, b.w) * 0.72 &&
      (b.y >= a.y + a.h + 8 || a.y >= b.y + b.h + 8));

  if (verticalMode) {
    const down = bcy >= acy;
    const x1 = acx;
    const y1 = down ? a.y + a.h : a.y;
    const x2 = bcx;
    const y2 = down ? b.y : b.y + b.h;
    const dir = down ? 1 : -1;

    if (lineStyle === 'elbow') {
      const trunkY = y1 + dir * Math.min(28, Math.max(14, Math.abs(y2 - y1) * 0.42));
      const d = buildRoundedPolylinePath(
        [{ x: x1, y: y1 }, { x: x1, y: trunkY }, { x: x2, y: trunkY }, { x: x2, y: y2 }],
        9
      );
      return { d, mx: (x1 + x2) / 2, my: trunkY };
    }
    if (lineStyle === 'straight') {
      return { d: `M ${x1} ${y1} L ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
    }
    const stem = Math.min(12, Math.abs(y2 - y1) * 0.2);
    const sy = y1 + dir * stem;
    const dy = Math.max(22, Math.abs(y2 - sy) * 0.5) * dir;
    const d = `M ${x1} ${y1} L ${x1} ${sy} C ${x1} ${sy + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
    return { d, mx: (x1 + x2) / 2, my: (sy + y2) / 2 };
  }

  let x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  let x2 = b.x;
  const y2 = b.y + b.h / 2;
  let dir = 1;
  if (bcx < acx - 16) {
    x1 = a.x;
    x2 = b.x + b.w;
    dir = -1;
  }

  const spanX = Math.abs(x2 - x1);
  if (lineStyle === 'elbow') {
    const trunkX = x1 + dir * Math.min(28, Math.max(14, spanX * 0.38));
    const d = buildRoundedPolylinePath(
      [{ x: x1, y: y1 }, { x: trunkX, y: y1 }, { x: trunkX, y: y2 }, { x: x2, y: y2 }],
      9
    );
    return { d, mx: (trunkX + x2) / 2, my: y2 };
  }
  if (lineStyle === 'straight') {
    const stem = Math.min(14, spanX * 0.22);
    const sx = x1 + dir * stem;
    const d = buildRoundedPolylinePath([{ x: x1, y: y1 }, { x: sx, y: y1 }, { x: x2, y: y2 }], 6);
    return { d, mx: (sx + x2) / 2, my: (y1 + y2) / 2 };
  }

  // 平滑主干曲线：先水平伸出短茎再进入三次贝塞尔，避免多分支在父卡片边缘挤成乱麻
  const stem = Math.min(14, spanX * 0.2);
  const sx = x1 + dir * stem;
  const dx = Math.max(30, Math.abs(x2 - sx) * 0.52);
  const cx1 = sx + dir * dx;
  const cx2 = x2 - dir * dx;
  const d = Math.abs(y2 - y1) < 1.5
    ? `M ${x1} ${y1} L ${x2} ${y2}`
    : `M ${x1} ${y1} L ${sx} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
  return { d, mx: (sx + x2) / 2, my: (y1 + y2) / 2 };
}
