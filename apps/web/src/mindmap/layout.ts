/**
 * 思维导图测量、贝塞尔连线计算、折叠隐藏、自动排版与 2x PNG 导出。
 */
import { LineRouteStyle, MapDocument, MapLayout, MindNode, RelationLink, semanticSpec, ThemeCatalogItem, ThemeVariant } from '../types';
import { downloadText } from '../store/storage';
import { buildArrowheadPath, buildCleanTreePath, buildSmartConnection, resolveDashArray } from './connectionRouting';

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
  const parts = text.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g);
  let total = 0;
  for (const part of parts) {
    if (!part) continue;
    if ((part.startsWith('$') && part.endsWith('$')) || (part.startsWith('$$') && part.endsWith('$$'))) {
      const inner = part.replace(/^\$\$?|\$\$?$/g, '');
      const stripped = inner
        .replace(/\\(frac|sqrt|sum|int|lim|prod|binom|text|left|right)/g, '')
        .replace(/[{}^_]/g, '');
      const est = Math.min(180, Math.max(38, stripped.length * 8.5 + 18));
      total += est * scale;
      continue;
    }
    for (const ch of part) {
      total += ch.charCodeAt(0) > 127 ? CHAR_WIDTH_CN : CHAR_WIDTH_EN;
    }
  }
  return total * scale;
}

export function measureNodeBox(node: MindNode): NodeBox {
  const isRoot = node.parentId === null;
  const fs = node.fontSize ?? (isRoot ? 17 : 14.5);
  const minW = node.videoUrl ? 228 : node.imageUrl ? 200 : node.formula ? 186 : isRoot ? 148 : 112;
  const minH = isRoot ? 48 : 42;
  const maxW = 350;
  // 空标题保持简约空白框尺寸（不塞占位词长度）
  const rawW = node.title.length > 0 ? estimateTextWidth(node.title, fs) + (isRoot ? 54 : 46) : minW;
  const formulaW = node.formula ? Math.min(350, node.formula.length * 7.8 + 64) : 0;
  const w = node.w ?? Math.max(minW, Math.min(maxW, Math.round(Math.max(rawW, formulaW))));
  const lines = node.title.length > 0 ? Math.max(1, Math.ceil(rawW / maxW)) : 1;
  let h = Math.max(minH, lines * Math.round(fs * 1.4) + (isRoot ? 20 : 16));
  if (/\\frac|\\sqrt|\\int|\\sum|\\begin/.test(node.title)) {
    h += 24;
  }
  if (node.formula && node.formula.trim().length > 0) {
    const fracMatches = node.formula.match(/\\frac/g)?.length ?? 0;
    const extraH =
      fracMatches >= 2 ? 86 : fracMatches === 1 || /\\sqrt|\\int|\\sum|\\begin/.test(node.formula) ? 58 : 38;
    h += extraH;
  }
  if (node.body && node.body.trim().length > 0) {
    h += 22;
  }
  if (node.tags && node.tags.length > 0) {
    h += 22;
  }
  if (node.todos && node.todos.length > 0) {
    h += node.todos.length * 22 + 6;
  }
  if (node.priority || node.progress !== undefined || node.pdfPage) {
    h += 20;
  }
  if (node.imageUrl) {
    h += 92;
  }
  if (node.videoUrl) {
    h += 132;
  }
  return { id: node.id, x: node.x, y: node.y, w, h: Math.max(node.h ?? 0, h) };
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

/** 返回整洁分层自动排版后的节点数组（支持右向逻辑图 / 双侧脑图 / 向下组织图 / 自由画布） */
export function autoLayoutNodes(nodes: MindNode[], layoutMode: MapLayout = 'logic-right'): MindNode[] {
  if (layoutMode === 'free') return nodes;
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
  const gapY = 22;
  const subtreeH = new Map<string, number>();
  const subtreeW = new Map<string, number>();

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

  const calcW = (node: MindNode): number => {
    const selfW = boxMap.get(node.id)?.w ?? 120;
    if (node.collapsed) {
      subtreeW.set(node.id, selfW);
      return selfW;
    }
    const kids = childrenMap.get(node.id) ?? [];
    if (kids.length === 0) {
      subtreeW.set(node.id, selfW);
      return selfW;
    }
    let sum = 0;
    kids.forEach((k, i) => {
      if (i > 0) sum += 28;
      sum += calcW(k);
    });
    const w = Math.max(selfW, sum);
    subtreeW.set(node.id, w);
    return w;
  };

  roots.forEach((r) => {
    calcH(r);
    calcW(r);
  });

  const nextPos = new Map<string, { x: number; y: number }>();

  if (layoutMode === 'timeline') {
    let cursorY = 120;
    for (const r of roots) {
      const rBox = boxMap.get(r.id)!;
      const spineY = cursorY + 170;
      const rootX = 80;
      nextPos.set(r.id, { x: rootX, y: Math.round(spineY - rBox.h / 2) });
      const kids = r.collapsed ? [] : childrenMap.get(r.id) ?? [];
      let curX = rootX + rBox.w + 76;
      kids.forEach((k, idx) => {
        const kBox = boxMap.get(k.id)!;
        const side = idx % 2 === 0 ? -1 : 1;
        const ky = side === -1 ? spineY - 125 - kBox.h / 2 : spineY + 125 - kBox.h / 2;
        nextPos.set(k.id, { x: Math.round(curX), y: Math.round(ky) });
        const grand = k.collapsed ? [] : childrenMap.get(k.id) ?? [];
        grand.forEach((g, gi) => {
          const gBox = boxMap.get(g.id)!;
          const gx = curX + 26;
          const gy = side === -1 ? ky - (gi + 1) * (gBox.h + 18) : ky + kBox.h + 18 + gi * (gBox.h + 18);
          nextPos.set(g.id, { x: Math.round(gx), y: Math.round(gy) });
        });
        curX += Math.max(150, kBox.w) + 52;
      });
      cursorY += 460;
    }
  } else if (layoutMode === 'fishbone') {
    let cursorY = 100;
    for (const r of roots) {
      const rBox = boxMap.get(r.id)!;
      const spineY = cursorY + 185;
      const kids = r.collapsed ? [] : childrenMap.get(r.id) ?? [];
      const pairCount = Math.max(1, Math.ceil(kids.length / 2));
      const rootX = 140 + pairCount * 220;
      nextPos.set(r.id, { x: rootX, y: Math.round(spineY - rBox.h / 2) });
      kids.forEach((k, idx) => {
        const kBox = boxMap.get(k.id)!;
        const col = Math.floor(idx / 2);
        const topSide = idx % 2 === 0;
        const kx = rootX - 170 - col * 215 - kBox.w / 2;
        const ky = topSide ? spineY - 155 : spineY + 155 - kBox.h;
        nextPos.set(k.id, { x: Math.round(kx), y: Math.round(ky) });
        const grand = k.collapsed ? [] : childrenMap.get(k.id) ?? [];
        grand.forEach((g, gi) => {
          const gBox = boxMap.get(g.id)!;
          nextPos.set(g.id, {
            x: Math.round(kx - 28 - gBox.w),
            y: Math.round(ky + gi * (gBox.h + 14))
          });
        });
      });
      cursorY += 440;
    }
  } else if (layoutMode === 'org-down') {
    const placeDown = (node: MindNode, leftX: number, topY: number) => {
      const box = boxMap.get(node.id)!;
      const totalW = subtreeW.get(node.id) ?? box.w;
      const cx = leftX + totalW / 2 - box.w / 2;
      nextPos.set(node.id, { x: Math.round(cx), y: Math.round(topY) });
      if (node.collapsed) return;
      const kids = childrenMap.get(node.id) ?? [];
      let curX = leftX;
      for (const k of kids) {
        const kw = subtreeW.get(k.id) ?? (boxMap.get(k.id)?.w ?? 120);
        placeDown(k, curX, topY + box.h + 56);
        curX += kw + 28;
      }
    };
    let cursorX = 80;
    for (const r of roots) {
      const rw = subtreeW.get(r.id) ?? 160;
      placeDown(r, cursorX, 90);
      cursorX += rw + 64;
    }
  } else if (layoutMode === 'mind-bi') {
    const placeDir = (node: MindNode, x: number, topY: number, dir: 1 | -1) => {
      const box = boxMap.get(node.id)!;
      const totalH = subtreeH.get(node.id) ?? box.h;
      const cy = topY + totalH / 2 - box.h / 2;
      const actualX = dir === 1 ? x : x - box.w;
      nextPos.set(node.id, { x: Math.round(actualX), y: Math.round(cy) });
      if (node.collapsed) return;
      const kids = childrenMap.get(node.id) ?? [];
      let curY = topY;
      for (const k of kids) {
        const kh = subtreeH.get(k.id) ?? (boxMap.get(k.id)?.h ?? 44);
        placeDir(k, dir === 1 ? actualX + box.w + gapX : actualX - gapX, curY, dir);
        curY += kh + gapY;
      }
    };
    let cursorY = 120;
    for (const r of roots) {
      const rBox = boxMap.get(r.id)!;
      const kids = r.collapsed ? [] : childrenMap.get(r.id) ?? [];
      const rightKids = kids.filter((_, idx) => idx % 2 === 0);
      const leftKids = kids.filter((_, idx) => idx % 2 === 1);
      const rightH = rightKids.reduce((acc, k, idx) => acc + (subtreeH.get(k.id) ?? 44) + (idx > 0 ? gapY : 0), 0);
      const leftH = leftKids.reduce((acc, k, idx) => acc + (subtreeH.get(k.id) ?? 44) + (idx > 0 ? gapY : 0), 0);
      const blockH = Math.max(rBox.h, rightH, leftH);
      const rootX = 520;
      const rootY = cursorY + blockH / 2 - rBox.h / 2;
      nextPos.set(r.id, { x: rootX, y: Math.round(rootY) });

      let ry = cursorY + (blockH - rightH) / 2;
      for (const k of rightKids) {
        const kh = subtreeH.get(k.id) ?? 44;
        placeDir(k, rootX + rBox.w + gapX, ry, 1);
        ry += kh + gapY;
      }
      let ly = cursorY + (blockH - leftH) / 2;
      for (const k of leftKids) {
        const kh = subtreeH.get(k.id) ?? 44;
        placeDir(k, rootX - gapX, ly, -1);
        ly += kh + gapY;
      }
      cursorY += blockH + 80;
    }
  } else {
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

/** 根据两个矩形相对位置与分支样式生成整洁主干曲线 / 圆角正交折线 / 直线 */
export function buildTreeBezierPath(
  a: NodeBox,
  b: NodeBox,
  layoutMode?: MapLayout,
  lineStyle: LineRouteStyle = 'curve'
): { d: string; mx: number; my: number } {
  return buildCleanTreePath(a, b, layoutMode, lineStyle);
}

export function buildRelationPath(
  a: NodeBox,
  b: NodeBox,
  rel?: Partial<Pick<RelationLink, 'fromPort' | 'toPort' | 'style' | 'bendOffset'>>
): {
  d: string;
  lx: number;
  ly: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  startAngleDeg: number;
  endAngleDeg: number;
} {
  const routed = buildSmartConnection(a, b, rel);
  return {
    d: routed.d,
    lx: routed.mx,
    ly: routed.my,
    x1: routed.x1,
    y1: routed.y1,
    x2: routed.x2,
    y2: routed.y2,
    startAngleDeg: routed.startAngleDeg,
    endAngleDeg: routed.endAngleDeg
  };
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
  if (visNodes.length === 0 && (doc.shapes?.length ?? 0) === 0 && doc.frames.length === 0) return;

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
  for (const s of doc.shapes ?? []) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x + s.w);
    maxY = Math.max(maxY, s.y + s.h);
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
  for (const f of doc.frames ?? []) boxLookup.set(f.id, { id: f.id, x: f.x, y: f.y, w: f.w, h: f.h });
  for (const s of doc.shapes ?? []) boxLookup.set(s.id, { id: s.id, x: s.x, y: s.y, w: s.w, h: s.h });
  for (const st of doc.stickies ?? []) boxLookup.set(st.id, { id: st.id, x: st.x, y: st.y, w: st.w, h: st.h });
  for (const md of doc.mediaItems ?? []) boxLookup.set(md.id, { id: md.id, x: md.x, y: md.y, w: md.w, h: md.h });

  // 容器
  for (const f of doc.frames) {
    const hex = semanticSpec(f.color).hex;
    ctx.save();
    ctx.strokeStyle = hex;
    ctx.fillStyle = dark ? 'rgba(96,165,250,0.08)' : 'rgba(36,91,219,0.06)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    roundRectPath(ctx, f.x, f.y, f.w, f.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = hex;
    ctx.font = '600 13px sans-serif';
    ctx.fillText(f.title || '分组容器', f.x + 14, f.y + 22);
    ctx.restore();
  }

  // 树分支（支持曲线 / 圆角折线 / 直线）
  for (const n of visNodes) {
    if (!n.parentId) continue;
    const pb = boxLookup.get(n.parentId);
    const cb = boxLookup.get(n.id);
    if (!pb || !cb) continue;
    const color = nodeAccentHex(n, variant, dark);
    const { d } = buildTreeBezierPath(pb, cb, doc.layout, n.lineStyle ?? doc.treeLineStyle ?? 'curve');
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = n.lineW ?? (n.parentId === 'root' ? 2.6 : 2);
    if (n.lineDash) ctx.setLineDash([7, 5]);
    ctx.stroke(new Path2D(d));
    ctx.restore();
  }

  // 自由关联连线（含曲线 / 圆角折线 / 直线、实虚点线、单双向箭头与标签）
  for (const rel of doc.relations ?? []) {
    const a = boxLookup.get(rel.fromId);
    const b = boxLookup.get(rel.toId);
    if (!a || !b) continue;
    const routed = buildRelationPath(a, b, rel);
    const col = rel.color ?? (dark ? '#93C5FD' : '#2563EB');
    const dash = rel.dash ?? 'dashed';
    const arrow = rel.arrow ?? 'to';
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = rel.width ?? 2.1;
    if (dash === 'dashed') ctx.setLineDash([7, 5]);
    else if (dash === 'dotted') ctx.setLineDash([2.2, 4.5]);
    ctx.stroke(new Path2D(routed.d));
    ctx.setLineDash([]);
    if (arrow === 'to' || arrow === 'both') {
      ctx.stroke(new Path2D(buildArrowheadPath(routed.x2, routed.y2, routed.endAngleDeg, 9.5)));
    }
    if (arrow === 'both') {
      ctx.stroke(new Path2D(buildArrowheadPath(routed.x1, routed.y1, routed.startAngleDeg, 9.5)));
    }
    if (rel.label && rel.label.trim()) {
      ctx.font = '600 12px sans-serif';
      const tw = ctx.measureText(rel.label).width + 14;
      ctx.fillStyle = dark ? '#1E2430' : '#FFFFFF';
      roundRectPath(ctx, routed.lx - tw / 2, routed.ly - 11, tw, 22, 11);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rel.label, routed.lx, routed.ly);
    }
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

  // 矢量线框与学科图形
  for (const shp of doc.shapes ?? []) {
    const vb = (shp.viewBox || '0 0 140 84').trim().split(/[\s,]+/).map(Number);
    const vx = Number.isFinite(vb[0]) ? vb[0] : 0;
    const vy = Number.isFinite(vb[1]) ? vb[1] : 0;
    const vw = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : 140;
    const vh = Number.isFinite(vb[3]) && vb[3] > 0 ? vb[3] : 84;
    const sx = shp.w / vw;
    const sy = shp.h / vh;
    const fillCol = shp.fillColor ?? shp.fill ?? 'transparent';
    ctx.save();
    ctx.translate(shp.x - vx * sx, shp.y - vy * sy);
    ctx.scale(sx, sy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = shp.color || '#2563EB';
    ctx.lineWidth = (shp.strokeWidth ?? 2.2) / Math.max(0.25, Math.sqrt(sx * sy));
    if (shp.strokeStyle === 'dashed') ctx.setLineDash([6 / sx, 4 / sx]);
    for (const p of shp.paths ?? []) {
      const path2d = new Path2D(p.d);
      if (fillCol !== 'transparent' && fillCol !== 'none' && p.role !== 'line' && /[Zz]\s*$/.test(p.d)) {
        ctx.fillStyle = fillCol;
        ctx.fill(path2d);
      }
      ctx.stroke(path2d);
    }
    ctx.restore();
    if (shp.label && shp.label.trim()) {
      ctx.save();
      ctx.fillStyle =
        fillCol.toLowerCase() === (shp.color || '').toLowerCase()
          ? '#FFFFFF'
          : dark
            ? '#F1F5F9'
            : '#0F172A';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shp.label, shp.x + shp.w / 2, shp.y + shp.h / 2);
      ctx.restore();
    }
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

/** 导出导图层级大纲为标准 Markdown */
export function mindMapToMarkdown(title: string, nodes: MindNode[]): string {
  const childrenMap = new Map<string | null, MindNode[]>();
  for (const n of nodes) {
    const key = n.parentId ?? null;
    const list = childrenMap.get(key) ?? [];
    list.push(n);
    childrenMap.set(key, list);
  }
  const lines: string[] = [`# ${title || '墨图思维导图'}`, ''];
  const walk = (parentId: string | null, depth: number) => {
    for (const node of childrenMap.get(parentId) ?? []) {
      const indent = depth === 0 ? '' : '  '.repeat(depth - 1) + '- ';
      const formulaPart = node.formula ? ` \`$${node.formula}$\`` : '';
      const pagePart = node.pdfPage ? ` [P.${node.pdfPage}]` : '';
      lines.push(`${indent}${node.title || '(空白卡片)'}${formulaPart}${pagePart}`);
      if (node.body) {
        lines.push(`${'  '.repeat(depth)}  > ${node.body.replace(/\n/g, ' ')}`);
      }
      walk(node.id, depth + 1);
    }
  };
  walk(null, 0);
  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 导出标准 OPML 2.0 大纲文件（兼容 XMind / MarginNote /幕布互导） */
export function mindMapToOpml(title: string, nodes: MindNode[]): string {
  const childrenMap = new Map<string | null, MindNode[]>();
  for (const n of nodes) {
    const key = n.parentId ?? null;
    const list = childrenMap.get(key) ?? [];
    list.push(n);
    childrenMap.set(key, list);
  }
  const walk = (parentId: string | null, indent: string): string[] => {
    const out: string[] = [];
    for (const node of childrenMap.get(parentId) ?? []) {
      const noteAttr = [node.formula ? `$$${node.formula}$$` : '', node.body ?? '', node.pdfPage ? `[PDF P.${node.pdfPage}]` : '']
        .filter(Boolean)
        .join(' | ');
      const kids = childrenMap.get(node.id) ?? [];
      if (kids.length === 0) {
        out.push(`${indent}<outline text="${escapeXml(node.title)}"${noteAttr ? ` _note="${escapeXml(noteAttr)}"` : ''} />`);
      } else {
        out.push(`${indent}<outline text="${escapeXml(node.title)}"${noteAttr ? ` _note="${escapeXml(noteAttr)}"` : ''}>`);
        out.push(...walk(node.id, `${indent}  `));
        out.push(`${indent}</outline>`);
      }
    }
    return out;
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    `  <head><title>${escapeXml(title || '墨图思维导图')}</title></head>`,
    '  <body>',
    ...walk(null, '    '),
    '  </body>',
    '</opml>'
  ].join('\n');
}

/** 导出无损矢量 SVG 思维导图 */
export function exportMindMapSvg(
  title: string,
  doc: MapDocument,
  variant: ThemeVariant | undefined,
  dark: boolean
): void {
  const { visibleIds } = computeVisibility(doc.nodes);
  const visNodes = doc.nodes.filter((n) => visibleIds.has(n.id));
  if (visNodes.length === 0 && (doc.shapes?.length ?? 0) === 0 && doc.frames.length === 0) return;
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
  for (const s of doc.shapes ?? []) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x + s.w);
    maxY = Math.max(maxY, s.y + s.h);
  }
  const pad = 56;
  const w = Math.max(320, Math.round(maxX - minX + pad * 2));
  const h = Math.max(240, Math.round(maxY - minY + pad * 2));
  const ox = pad - minX;
  const oy = pad - minY;
  const boxMap = new Map<string, NodeBox>(boxes.map((b) => [b.box.id, b.box]));
  for (const f of doc.frames ?? []) boxMap.set(f.id, { id: f.id, x: f.x, y: f.y, w: f.w, h: f.h });
  for (const s of doc.shapes ?? []) boxMap.set(s.id, { id: s.id, x: s.x, y: s.y, w: s.w, h: s.h });
  for (const st of doc.stickies ?? []) boxMap.set(st.id, { id: st.id, x: st.x, y: st.y, w: st.w, h: st.h });
  for (const md of doc.mediaItems ?? []) boxMap.set(md.id, { id: md.id, x: md.x, y: md.y, w: md.w, h: md.h });
  const bg = variant?.canvas.background ?? (dark ? '#151820' : '#F7F6F2');

  const paths = visNodes
    .filter((n) => n.parentId && boxMap.has(n.parentId) && boxMap.has(n.id))
    .map((n) => {
      const { d } = buildTreeBezierPath(boxMap.get(n.parentId!)!, boxMap.get(n.id)!, doc.layout, n.lineStyle ?? doc.treeLineStyle ?? 'curve');
      const col = nodeAccentHex(n, variant, dark);
      const dash = n.lineDash ? ' stroke-dasharray="7 5"' : '';
      return `<path d="${d}" stroke="${col}" stroke-width="${n.lineW ?? 2.2}" fill="none" stroke-linecap="round" stroke-linejoin="round"${dash} />`;
    });

  const relPaths = (doc.relations ?? [])
    .filter((rel) => boxMap.has(rel.fromId) && boxMap.has(rel.toId))
    .map((rel) => {
      const routed = buildRelationPath(boxMap.get(rel.fromId)!, boxMap.get(rel.toId)!, rel);
      const col = rel.color ?? (dark ? '#93C5FD' : '#2563EB');
      const dashArr = resolveDashArray(rel.dash ?? 'dashed');
      const dashAttr = dashArr ? ` stroke-dasharray="${dashArr}"` : '';
      const arrow = rel.arrow ?? 'to';
      const headEnd =
        arrow === 'to' || arrow === 'both'
          ? `<path d="${buildArrowheadPath(routed.x2, routed.y2, routed.endAngleDeg, 9.5)}" stroke="${col}" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round" />`
          : '';
      const headStart =
        arrow === 'both'
          ? `<path d="${buildArrowheadPath(routed.x1, routed.y1, routed.startAngleDeg, 9.5)}" stroke="${col}" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round" />`
          : '';
      const lbl =
        rel.label && rel.label.trim()
          ? `<text x="${routed.lx}" y="${routed.ly - 6}" text-anchor="middle" font-size="12" font-family="sans-serif" font-weight="600" fill="${col}">${escapeXml(rel.label)}</text>`
          : '';
      return `<g><path d="${routed.d}" stroke="${col}" stroke-width="${rel.width ?? 2.1}" fill="none" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />${headEnd}${headStart}${lbl}</g>`;
    });

  const rects = boxes.map(({ node, box }) => {
    const isRoot = node.parentId === null;
    const accent = nodeAccentHex(node, variant, dark);
    const soft = nodeSoftHex(node, variant, dark);
    const solid = node.fill === 'solid' || isRoot;
    const fillCol = solid ? accent : soft;
    const txtCol = solid ? '#FFFFFF' : dark ? '#EDF0F5' : '#17191E';
    return `<g><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${node.shape === 'pill' ? box.h / 2 : 12}" fill="${fillCol}" stroke="${accent}" stroke-width="1.5" /><text x="${box.x + box.w / 2}" y="${box.y + box.h / 2 + 5}" text-anchor="middle" font-size="14" font-family="sans-serif" fill="${txtCol}">${escapeXml(node.title)}</text></g>`;
  });

  const shapeGroups = (doc.shapes ?? []).map((shp) => {
    const vb = (shp.viewBox || '0 0 140 84').trim().split(/[\s,]+/).map(Number);
    const vx = Number.isFinite(vb[0]) ? vb[0] : 0;
    const vy = Number.isFinite(vb[1]) ? vb[1] : 0;
    const vw = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : 140;
    const vh = Number.isFinite(vb[3]) && vb[3] > 0 ? vb[3] : 84;
    const fillCol = shp.fillColor ?? shp.fill ?? 'none';
    const dashAttr = shp.strokeStyle === 'dashed' ? ' stroke-dasharray="6 4"' : '';
    const innerPaths = (shp.paths ?? [])
      .map((p) => {
        const pf = p.role !== 'line' && /[Zz]\s*$/.test(p.d) ? fillCol : 'none';
        return `<path d="${p.d}" fill="${pf}" stroke="${shp.color || '#2563EB'}" stroke-width="${shp.strokeWidth ?? 2.2}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`;
      })
      .join('');
    const lbl =
      shp.label && shp.label.trim()
        ? `<text x="${shp.x + shp.w / 2}" y="${shp.y + shp.h / 2 + 4}" text-anchor="middle" font-size="13" font-family="sans-serif" font-weight="600" fill="${fillCol.toLowerCase() === (shp.color || '').toLowerCase() ? '#FFFFFF' : dark ? '#F1F5F9' : '#0F172A'}">${escapeXml(shp.label)}</text>`
        : '';
    return `<g><svg x="${shp.x}" y="${shp.y}" width="${shp.w}" height="${shp.h}" viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="none">${innerPaths}</svg>${lbl}</g>`;
  });

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect width="${w}" height="${h}" fill="${bg}" />`,
    `<g transform="translate(${ox}, ${oy})">`,
    ...paths,
    ...relPaths,
    ...shapeGroups,
    ...rects,
    '</g>',
    '</svg>'
  ].join('\n');

  downloadText(`${title.trim() || '墨图导图'}.svg`, svg, 'image/svg+xml;charset=utf-8');
}
