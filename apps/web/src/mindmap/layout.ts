/**
 * 思维导图测量、贝塞尔连线计算、折叠隐藏、自动排版与 2x PNG 导出。
 */
import { MapDocument, MindNode, semanticSpec, ThemeCatalogItem, ThemeVariant } from '../types';

export interface NodeBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const CHAR_WIDTH_CN = 15.8;
const CHAR_WIDTH_EN = 9.0;

export function estimateTextWidth(text: string, fontSize: number): number {
  const scale = fontSize / 15;
  let total = 0;
  for (const ch of text) {
    total += ch.charCodeAt(0) > 127 ? CHAR_WIDTH_CN : CHAR_WIDTH_EN;
  }
  return total * scale;
}

export function measureNodeBox(node: MindNode): NodeBox {
  const isRoot = node.parentId === null;
  const fs = node.fontSize ?? (isRoot ? 17 : 14.5);
  const minW = isRoot ? 148 : 112;
  const minH = isRoot ? 48 : 42;
  const maxW = 340;
  // 空标题保持简约空白框尺寸（不塞占位词长度）
  const rawW = node.title.length > 0 ? estimateTextWidth(node.title, fs) + (isRoot ? 54 : 46) : minW;
  const w = node.w ?? Math.max(minW, Math.min(maxW, Math.round(rawW)));
  const lines = node.title.length > 0 ? Math.max(1, Math.ceil(rawW / maxW)) : 1;
  let h = node.h ?? Math.max(minH, lines * Math.round(fs * 1.4) + (isRoot ? 20 : 16));
  if (node.body && node.body.trim().length > 0) {
    h += 22;
  }
  if (node.imageUrl) {
    h += 92;
  }
  return { id: node.id, x: node.x, y: node.y, w, h };
}

/** 计算可见节点集合与每个折叠节点下的隐含子孙数 */
export function computeVisibility(nodes: MindNode[]): {
  visibleIds: Set<string>;
  hiddenCounts: Map<string, number>;
} {
  const childrenMap = new Map<string, MindNode[]>();
  for (const n of nodes) {
    if (n.parentId) {
      const list = childrenMap.get(n.parentId) ?? [];
      list.push(n);
      childrenMap.set(n.parentId, list);
    }
  }
  const hiddenCounts = new Map<string, number>();
  const countDescendants = (id: string): number => {
    const kids = childrenMap.get(id) ?? [];
    let c = kids.length;
    for (const k of kids) {
      c += countDescendants(k.id);
    }
    return c;
  };

  const visibleIds = new Set<string>();
  const walk = (node: MindNode, blocked: boolean) => {
    if (!blocked) {
      visibleIds.add(node.id);
    }
    const nowBlocked = blocked || node.collapsed === true;
    if (node.collapsed === true && !blocked) {
      hiddenCounts.set(node.id, countDescendants(node.id));
    }
    for (const kid of childrenMap.get(node.id) ?? []) {
      walk(kid, nowBlocked);
    }
  };

  const byId = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    if (!n.parentId || !byId.has(n.parentId)) {
      walk(n, false);
    }
  }
  return { visibleIds, hiddenCounts };
}

/** 返回整洁分层自动排版后的节点数组 */
export function autoLayoutNodes(nodes: MindNode[]): MindNode[] {
  const childrenMap = new Map<string, MindNode[]>();
  const roots: MindNode[] = [];
  const idSet = new Set(nodes.map((n) => n.id));

  for (const n of nodes) {
    if (!n.parentId || !idSet.has(n.parentId)) {
      roots.push(n);
    } else {
      const arr = childrenMap.get(n.parentId) ?? [];
      arr.push(n);
      childrenMap.set(n.parentId, arr);
    }
  }

  const boxMap = new Map<string, NodeBox>();
  for (const n of nodes) {
    boxMap.set(n.id, measureNodeBox(n));
  }

  const gapX = 68;
  const gapY = 20;
  const subtreeH = new Map<string, number>();

  const calcH = (node: MindNode): number => {
    const selfH = boxMap.get(node.id)?.h ?? 44;
    if (node.collapsed) {
      subtreeH.set(node.id, selfH);
      return selfH;
    }
    const kids = childrenMap.get(node.id) ?? [];
    if (kids.length === 0) {
      subtreeH.set(node.id, selfH);
      return selfH;
    }
    let sum = 0;
    kids.forEach((k, i) => {
      if (i > 0) sum += gapY;
      sum += calcH(k);
    });
    const h = Math.max(selfH, sum);
    subtreeH.set(node.id, h);
    return h;
  };

  roots.forEach((r) => calcH(r));

  const nextPos = new Map<string, { x: number; y: number }>();
  const place = (node: MindNode, x: number, topY: number) => {
    const box = boxMap.get(node.id)!;
    const totalH = subtreeH.get(node.id) ?? box.h;
    const cy = topY + totalH / 2 - box.h / 2;
    nextPos.set(node.id, { x: Math.round(x), y: Math.round(cy) });
    if (node.collapsed) return;
    const kids = childrenMap.get(node.id) ?? [];
    let curY = topY;
    for (const k of kids) {
      const kh = subtreeH.get(k.id) ?? (boxMap.get(k.id)?.h ?? 44);
      place(k, x + box.w + gapX, curY);
      curY += kh + gapY;
    }
  };

  let cursorY = 80;
  for (const r of roots) {
    const rh = subtreeH.get(r.id) ?? 60;
    place(r, 90, cursorY);
    cursorY += rh + 72;
  }

  return nodes.map((n) => {
    const p = nextPos.get(n.id);
    return p ? { ...n, x: p.x, y: p.y } : n;
  });
}

export function resolveThemeVariant(
  themes: ThemeCatalogItem[],
  themeId: string,
  appearance: 'light' | 'dark'
): ThemeVariant | undefined {
  const found = themes.find((t) => t.id === themeId) ?? themes[0];
  return found ? (appearance === 'dark' ? found.variants.dark : found.variants.light) : undefined;
}

export function nodeAccentHex(node: MindNode, variant: ThemeVariant | undefined, dark: boolean): string {
  const fromTheme = variant?.branchColors?.[node.color];
  if (fromTheme) return fromTheme;
  const sp = semanticSpec(node.color);
  return dark ? sp.darkHex : sp.hex;
}

export function nodeSoftHex(node: MindNode, variant: ThemeVariant | undefined, dark: boolean): string {
  const fromTheme = variant?.branchSoftColors?.[node.color];
  if (fromTheme) return fromTheme;
  const sp = semanticSpec(node.color);
  return dark ? sp.darkSoft : sp.soft;
}

/** 根据两个矩形左右相对位置选择最近水平/垂直连接点并生成三次贝塞尔路径 */
export function buildTreeBezierPath(a: NodeBox, b: NodeBox): { d: string; mx: number; my: number } {
  const acx = a.x + a.w / 2;
  const bcx = b.x + b.w / 2;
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
  const dx = Math.max(36, Math.abs(x2 - x1) * 0.48);
  const cx1 = x1 + dir * dx;
  const cx2 = x2 - dir * dx;
  const d = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
  return { d, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
}

export function buildRelationPath(a: NodeBox, b: NodeBox): {
  d: string;
  lx: number;
  ly: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
} {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const verticalDom = Math.abs(bcy - acy) > Math.abs(bcx - acx);

  let x1 = acx;
  let y1 = acy;
  let x2 = bcx;
  let y2 = bcy;
  let c1x = acx;
  let c1y = acy;
  let c2x = bcx;
  let c2y = bcy;

  if (verticalDom) {
    if (bcy >= acy) {
      y1 = a.y + a.h;
      y2 = b.y;
    } else {
      y1 = a.y;
      y2 = b.y + b.h;
    }
    const bend = Math.max(36, Math.abs(y2 - y1) * 0.45);
    c1y = y1 + (bcy >= acy ? bend : -bend);
    c2y = y2 + (bcy >= acy ? -bend : bend);
    if (Math.abs(bcx - acx) < 60) {
      x1 = a.x + a.w * 0.78;
      x2 = b.x + b.w * 0.78;
      c1x = x1 + 92;
      c2x = x2 + 92;
    }
  } else {
    if (bcx >= acx) {
      x1 = a.x + a.w;
      x2 = b.x;
    } else {
      x1 = a.x;
      x2 = b.x + b.w;
    }
    const bend = Math.max(36, Math.abs(x2 - x1) * 0.45);
    c1x = x1 + (bcx >= acx ? bend : -bend);
    c2x = x2 + (bcx >= acx ? -bend : bend);
  }
  const d = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
  const lx = (x1 + 3 * c1x + 3 * c2x + x2) / 8;
  const ly = (y1 + 3 * c1y + 3 * c2y + y2) / 8;
  return { d, lx, ly, x1, y1, x2, y2 };
}

/** 导出高清 2x PNG 图片（带画布底色、贝塞尔曲线、卡片和批注墨迹） */
export function exportMindMapPng(
  title: string,
  doc: MapDocument,
  variant: ThemeVariant | undefined,
  dark: boolean
): void {
  const { visibleIds } = computeVisibility(doc.nodes);
  const visNodes = doc.nodes.filter((n) => visibleIds.has(n.id));
  if (visNodes.length === 0) return;

  const boxes = visNodes.map((n) => ({ node: n, box: measureNodeBox(n) }));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const { box } of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.w);
    maxY = Math.max(maxY, box.y + box.h);
  }
  for (const f of doc.frames) {
    minX = Math.min(minX, f.x);
    minY = Math.min(minY, f.y);
    maxX = Math.max(maxX, f.x + f.w);
    maxY = Math.max(maxY, f.y + f.h);
  }

  const pad = 64;
  const w = Math.max(400, Math.round(maxX - minX + pad * 2));
  const h = Math.max(300, Math.round(maxY - minY + pad * 2));
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);
  ctx.fillStyle = variant?.canvas.background ?? (dark ? '#151820' : '#F7F6F2');
  ctx.fillRect(0, 0, w, h);
  ctx.translate(pad - minX, pad - minY);

  const boxLookup = new Map<string, NodeBox>();
  boxes.forEach(({ box }) => boxLookup.set(box.id, box));

  // 容器
  for (const f of doc.frames) {
    const hex = semanticSpec(f.color).hex;
    ctx.save();
    ctx.strokeStyle = hex;
    ctx.fillStyle = dark ? 'rgba(96,165,250,0.08)' : 'rgba(36,91,219,0.06)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, f.x, f.y, f.w, f.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hex;
    ctx.font = '600 13px sans-serif';
    ctx.fillText(f.title || '分组容器', f.x + 14, f.y + 22);
    ctx.restore();
  }

  // 分支曲线
  for (const n of visNodes) {
    if (!n.parentId) continue;
    const pb = boxLookup.get(n.parentId);
    const cb = boxLookup.get(n.id);
    if (!pb || !cb) continue;
    const color = nodeAccentHex(n, variant, dark);
    const x1 = pb.x + pb.w;
    const y1 = pb.y + pb.h / 2;
    const x2 = cb.x;
    const y2 = cb.y + cb.h / 2;
    const dx = Math.max(36, Math.abs(x2 - x1) * 0.48);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = n.lineW ?? (n.parentId === 'root' ? 2.6 : 2);
    if (n.lineDash) ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // 卡片
  for (const { node, box } of boxes) {
    const isRoot = node.parentId === null;
    const accent = nodeAccentHex(node, variant, dark);
    const soft = nodeSoftHex(node, variant, dark);
    const solid = node.fill === 'solid' || isRoot;
    const bg = solid ? accent : node.fill === 'none' ? 'transparent' : soft;
    const fg = node.textColor ?? (solid ? '#FFFFFF' : dark ? '#EDF0F5' : '#17191E');

    ctx.save();
    if (node.shape !== 'underline' && node.shape !== 'none') {
      roundRectPath(ctx, box.x, box.y, box.w, box.h, node.shape === 'pill' ? box.h / 2 : node.shape === 'rect' ? 4 : 12);
      if (bg !== 'transparent') {
        ctx.fillStyle = bg;
        ctx.fill();
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = node.borderW ?? (isRoot ? 0 : 1.5);
      if (ctx.lineWidth > 0) ctx.stroke();
    } else if (node.shape === 'underline') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(box.x, box.y + box.h - 2);
      ctx.lineTo(box.x + box.w, box.y + box.h - 2);
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.font = `${node.bold || isRoot ? '700' : '500'} ${node.fontSize ?? (isRoot ? 17 : 14.5)}px sans-serif`;
    ctx.textBaseline = 'middle';
    if (node.title) {
      ctx.fillText(node.title, box.x + (isRoot ? 20 : 16), box.y + box.h / 2);
    }
    ctx.restore();
  }

  // 批注笔迹
  for (const s of doc.strokes) {
    if (s.points.length === 0) continue;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = s.tool === 'highlighter' ? 0.36 : 1;
    ctx.lineWidth = s.width;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${title.trim() || '墨图导图'}.png`;
  a.click();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
