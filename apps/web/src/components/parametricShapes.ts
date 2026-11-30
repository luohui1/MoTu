import {
  InkShapeItem,
  ParametricFaceColors,
  ParametricKind,
  ParametricShapeSpec,
  ProjectionView,
  ShapeCatalogItem
} from '../types';

export interface ParametricPreset {
  id: string;
  kind: ParametricKind;
  name: string;
  category: '3d' | '2d';
  defaultSpec: ParametricShapeSpec;
}

export const PARAMETRIC_FACE_PALETTE: Array<{ hex: string; name: string }> = [
  { hex: '#93C5FD', name: '晴空蓝' },
  { hex: '#60A5FA', name: '钴蓝' },
  { hex: '#6EE7B7', name: '翡翠绿' },
  { hex: '#FCD34D', name: '琥珀黄' },
  { hex: '#FDA4AF', name: '珊瑚粉' },
  { hex: '#C4B5FD', name: '紫罗兰' },
  { hex: '#CBD5E1', name: '石板灰' },
  { hex: '#FFFFFF', name: '纯白' }
];

export const PARAMETRIC_SHAPE_PRESETS: ParametricPreset[] = [
  {
    id: 'para-cuboid',
    kind: 'cuboid',
    name: '长方体',
    category: '3d',
    defaultSpec: {
      kind: 'cuboid',
      view: '3d',
      length: 112,
      width: 68,
      height: 82,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#DBEAFE', front: '#EFF6FF', side: '#BFDBFE', base: '#E5E7EB' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-cube',
    kind: 'cube',
    name: '正方体',
    category: '3d',
    defaultSpec: {
      kind: 'cube',
      view: '3d',
      length: 84,
      width: 84,
      height: 84,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#D1FAE5', front: '#ECFDF5', side: '#A7F3D0', base: '#E5E7EB' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-cylinder',
    kind: 'cylinder',
    name: '圆柱体',
    category: '3d',
    defaultSpec: {
      kind: 'cylinder',
      view: '3d',
      length: 86,
      width: 44,
      height: 98,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#E0E7FF', front: '#EEF2FF', side: '#C7D2FE', base: '#DBEAFE' },
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-cone',
    kind: 'cone',
    name: '圆锥体',
    category: '3d',
    defaultSpec: {
      kind: 'cone',
      view: '3d',
      length: 92,
      width: 46,
      height: 102,
      apexRatio: 0.5,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#FEF3C7', front: '#FFFBEB', side: '#FDE68A', base: '#FDE68A' },
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-prism3',
    kind: 'prism3',
    name: '三棱柱',
    category: '3d',
    defaultSpec: {
      kind: 'prism3',
      view: '3d',
      length: 92,
      width: 68,
      height: 88,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#EDE9FE', front: '#F5F3FF', side: '#DDD6FE', base: '#E5E7EB' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-pyramid4',
    kind: 'pyramid4',
    name: '四棱锥',
    category: '3d',
    defaultSpec: {
      kind: 'pyramid4',
      view: '3d',
      length: 96,
      width: 68,
      height: 98,
      apexRatio: 0.5,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#FCE7F3', front: '#FDF2F8', side: '#FBCFE8', base: '#F3E8FF' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-sphere',
    kind: 'sphere',
    name: '球体与截面',
    category: '3d',
    defaultSpec: {
      kind: 'sphere',
      view: '3d',
      length: 92,
      width: 92,
      height: 92,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#DBEAFE', front: '#EFF6FF', side: '#BFDBFE' },
      faceOpacity: 0.88
    }
  },
  {
    id: 'para-axes3d',
    kind: 'axes3d',
    name: '空间直角系',
    category: '3d',
    defaultSpec: {
      kind: 'axes3d',
      view: '3d',
      length: 108,
      width: 78,
      height: 96,
      showHiddenEdges: false,
      showDimensions: false,
      faceColors: { front: '#EFF6FF' },
      faceOpacity: 0.8
    }
  },
  {
    id: 'para-axes2d',
    kind: 'axes2d',
    name: '平面坐标系',
    category: '2d',
    defaultSpec: {
      kind: 'axes2d',
      view: 'front',
      length: 124,
      width: 70,
      height: 100,
      showHiddenEdges: false,
      showDimensions: false,
      faceColors: { front: '#EFF6FF' },
      faceOpacity: 0.85
    }
  },
  {
    id: 'para-triangle',
    kind: 'triangle',
    name: '可调三角形',
    category: '2d',
    defaultSpec: {
      kind: 'triangle',
      view: 'front',
      length: 118,
      width: 70,
      height: 86,
      apexRatio: 0.35,
      showHiddenEdges: true,
      showDimensions: true,
      faceColors: { front: '#DBEAFE' },
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-parallelogram',
    kind: 'parallelogram',
    name: '平行四边形',
    category: '2d',
    defaultSpec: {
      kind: 'parallelogram',
      view: 'front',
      length: 116,
      width: 60,
      height: 76,
      angleDeg: 66,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#D1FAE5' },
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-sector',
    kind: 'sector',
    name: '扇形与圆弧',
    category: '2d',
    defaultSpec: {
      kind: 'sector',
      view: 'front',
      length: 94,
      width: 94,
      height: 94,
      angleDeg: 75,
      showHiddenEdges: false,
      showDimensions: true,
      faceColors: { front: '#FEF3C7' },
      faceOpacity: 0.92
    }
  }
];

export interface ParametricFacePolygon {
  id: keyof ParametricFaceColors;
  label: string;
  d: string;
  fill: string;
  opacity: number;
}

export interface ParametricLabelItem {
  x: number;
  y: number;
  text: string;
}

export interface ParametricRenderOutput {
  vw: number;
  vh: number;
  faces: ParametricFacePolygon[];
  solidPaths: string[];
  dashedPaths: string[];
  labels: ParametricLabelItem[];
  handlePoint?: { x: number; y: number };
}

export function supportsProjectionViews(kind: ParametricKind): boolean {
  return (
    kind === 'cuboid' ||
    kind === 'cube' ||
    kind === 'cylinder' ||
    kind === 'cone' ||
    kind === 'prism3' ||
    kind === 'pyramid4'
  );
}

export function buildParametricSvg(spec: ParametricShapeSpec, _accentStroke = '#2563EB'): ParametricRenderOutput {
  const L = Math.max(36, Math.min(240, spec.length));
  const W = spec.kind === 'cube' ? L : Math.max(24, Math.min(200, spec.width));
  const H = spec.kind === 'cube' ? L : Math.max(36, Math.min(240, spec.height));
  const op = spec.faceOpacity ?? 0.92;
  const fc = spec.faceColors ?? {};
  const fTop = fc.top || '#DBEAFE';
  const fFront = fc.front || '#EFF6FF';
  const fSide = fc.side || '#BFDBFE';
  const fBase = fc.base || '#E5E7EB';

  const pad = 40;
  const faces: ParametricFacePolygon[] = [];
  const solidPaths: string[] = [];
  const dashedPaths: string[] = [];
  const labels: ParametricLabelItem[] = [];

  const view: ProjectionView = supportsProjectionViews(spec.kind) ? spec.view : '3d';

  // ==================== 三视图与展开图分支 ====================
  if (supportsProjectionViews(spec.kind) && view !== '3d') {
    if (view === 'front') {
      const vw = L + pad * 2;
      const vh = H + pad * 2;
      const x0 = pad;
      const y0 = pad;
      if (spec.kind === 'cone' || spec.kind === 'pyramid4') {
        const apexX = x0 + L * (spec.apexRatio ?? 0.5);
        const tri = `M ${apexX} ${y0} L ${x0 + L} ${y0 + H} L ${x0} ${y0 + H} Z`;
        faces.push({ id: 'front', label: '正面', d: tri, fill: fFront, opacity: op });
        solidPaths.push(tri);
        if (spec.showHiddenEdges) dashedPaths.push(`M ${apexX} ${y0} L ${x0 + L / 2} ${y0 + H}`);
      } else if (spec.kind === 'prism3') {
        const apexX = x0 + L * 0.5;
        const tri = `M ${apexX} ${y0} L ${x0 + L} ${y0 + H} L ${x0} ${y0 + H} Z`;
        faces.push({ id: 'front', label: '正面', d: tri, fill: fFront, opacity: op });
        solidPaths.push(tri);
      } else {
        const rect = `M ${x0} ${y0} H ${x0 + L} V ${y0 + H} H ${x0} Z`;
        faces.push({ id: 'front', label: '正面', d: rect, fill: fFront, opacity: op });
        solidPaths.push(rect);
        if (spec.kind === 'cylinder' && spec.showHiddenEdges) {
          dashedPaths.push(`M ${x0 + L / 2} ${y0} V ${y0 + H}`);
        }
      }
      if (spec.showDimensions) {
        labels.push({ x: x0 + L / 2, y: y0 + H + 15, text: spec.kind === 'cylinder' || spec.kind === 'cone' ? `D=${Math.round(L)}` : `长 ${Math.round(L)}` });
        labels.push({ x: x0 + L + 14, y: y0 + H / 2, text: `高 ${Math.round(H)}` });
      }
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }

    if (view === 'side') {
      const sideW = spec.kind === 'cylinder' || spec.kind === 'cone' ? L : W;
      const vw = sideW + pad * 2;
      const vh = H + pad * 2;
      const x0 = pad;
      const y0 = pad;
      if (spec.kind === 'cone' || spec.kind === 'pyramid4') {
        const tri = `M ${x0 + sideW / 2} ${y0} L ${x0 + sideW} ${y0 + H} L ${x0} ${y0 + H} Z`;
        faces.push({ id: 'side', label: '侧面', d: tri, fill: fSide, opacity: op });
        solidPaths.push(tri);
      } else {
        const rect = `M ${x0} ${y0} H ${x0 + sideW} V ${y0 + H} H ${x0} Z`;
        faces.push({ id: 'side', label: '侧面', d: rect, fill: fSide, opacity: op });
        solidPaths.push(rect);
        if (spec.kind === 'prism3' && spec.showHiddenEdges) {
          dashedPaths.push(`M ${x0} ${y0 + H} H ${x0 + sideW}`);
        }
      }
      if (spec.showDimensions) {
        labels.push({ x: x0 + sideW / 2, y: y0 + H + 15, text: `宽 ${Math.round(sideW)}` });
        labels.push({ x: x0 + sideW + 14, y: y0 + H / 2, text: `高 ${Math.round(H)}` });
      }
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }

    if (view === 'top') {
      const topH = spec.kind === 'cylinder' || spec.kind === 'cone' ? L : W;
      const vw = L + pad * 2;
      const vh = topH + pad * 2;
      const x0 = pad;
      const y0 = pad;
      if (spec.kind === 'cylinder' || spec.kind === 'cone') {
        const rx = L / 2;
        const cx = x0 + rx;
        const cy = y0 + rx;
        const circ = `M ${cx - rx} ${cy} A ${rx} ${rx} 0 1 0 ${cx + rx} ${cy} A ${rx} ${rx} 0 1 0 ${cx - rx} ${cy} Z`;
        faces.push({ id: 'top', label: '上面', d: circ, fill: fTop, opacity: op });
        solidPaths.push(circ);
        if (spec.kind === 'cone') {
          solidPaths.push(`M ${cx - 2} ${cy} A 2 2 0 1 0 ${cx + 2} ${cy} A 2 2 0 1 0 ${cx - 2} ${cy} Z`);
        }
      } else {
        const rect = `M ${x0} ${y0} H ${x0 + L} V ${y0 + topH} H ${x0} Z`;
        faces.push({ id: 'top', label: '上面', d: rect, fill: fTop, opacity: op });
        solidPaths.push(rect);
        if (spec.kind === 'pyramid4') {
          solidPaths.push(`M ${x0} ${y0} L ${x0 + L} ${y0 + topH}`, `M ${x0 + L} ${y0} L ${x0} ${y0 + topH}`);
        } else if (spec.kind === 'prism3') {
          solidPaths.push(`M ${x0 + L / 2} ${y0} V ${y0 + topH}`);
        }
      }
      if (spec.showDimensions) {
        labels.push({ x: x0 + L / 2, y: y0 + topH + 15, text: `长 ${Math.round(L)}` });
        labels.push({ x: x0 + L + 14, y: y0 + topH / 2, text: `宽 ${Math.round(topH)}` });
      }
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }

    if (view === 'net') {
      // 展开图（紧凑自适应）
      const sL = L * 0.52;
      const sW = W * 0.52;
      const sH = H * 0.52;
      if (spec.kind === 'cuboid' || spec.kind === 'cube') {
        const vw = sW * 2 + sL * 2 + pad * 2;
        const vh = sW * 2 + sH + pad * 2;
        const xLeft = pad;
        const xMid = pad + sW;
        const yTop = pad;
        const yMid = pad + sW;
        const dTop = `M ${xMid} ${yTop} H ${xMid + sL} V ${yMid} H ${xMid} Z`;
        const dFront = `M ${xMid} ${yMid} H ${xMid + sL} V ${yMid + sH} H ${xMid} Z`;
        const dBase = `M ${xMid} ${yMid + sH} H ${xMid + sL} V ${yMid + sH + sW} H ${xMid} Z`;
        const dSideL = `M ${xLeft} ${yMid} H ${xMid} V ${yMid + sH} H ${xLeft} Z`;
        const dSideR = `M ${xMid + sL} ${yMid} H ${xMid + sL + sW} V ${yMid + sH} H ${xMid + sL} Z`;
        const dBack = `M ${xMid + sL + sW} ${yMid} H ${xMid + sL * 2 + sW} V ${yMid + sH} H ${xMid + sL + sW} Z`;
        faces.push(
          { id: 'top', label: '上面', d: dTop, fill: fTop, opacity: op },
          { id: 'front', label: '正面', d: dFront, fill: fFront, opacity: op },
          { id: 'base', label: '底面', d: dBase, fill: fBase, opacity: op },
          { id: 'side', label: '左面', d: dSideL, fill: fSide, opacity: op },
          { id: 'side', label: '右面', d: dSideR, fill: fSide, opacity: op },
          { id: 'front', label: '背面', d: dBack, fill: fFront, opacity: op * 0.85 }
        );
        solidPaths.push(dTop, dFront, dBase, dSideL, dSideR, dBack);
        return { vw, vh, faces, solidPaths, dashedPaths, labels };
      }
      // 其他几何体简化展开图
      const vw = sL * 2.2 + pad * 2;
      const vh = sH + sL + pad * 2;
      const rect = `M ${pad} ${pad} H ${pad + sL * 2.1} V ${pad + sH} H ${pad} Z`;
      faces.push({ id: 'front', label: '侧面展开', d: rect, fill: fFront, opacity: op });
      solidPaths.push(rect);
      const r = sL * 0.4;
      const cx = pad + sL;
      const cy = pad + sH + r + 8;
      const cap = `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
      faces.push({ id: 'base', label: '底面', d: cap, fill: fBase, opacity: op });
      solidPaths.push(cap);
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }
  }

  // ==================== 立体直观图 & 平面几何 ====================
  if (spec.kind === 'cuboid' || spec.kind === 'cube') {
    const dx = Math.round(W * 0.46);
    const dy = Math.round(W * 0.34);
    const vw = L + dx + pad * 2;
    const vh = H + dy + pad * 2;
    const fx0 = pad;
    const fy0 = pad + dy;
    const fx1 = fx0 + L;
    const fy1 = fy0 + H;
    const bx0 = fx0 + dx;
    const by0 = fy0 - dy;
    const bx1 = fx1 + dx;
    const by1 = fy1 - dy;

    const dFront = `M ${fx0} ${fy0} H ${fx1} V ${fy1} H ${fx0} Z`;
    const dTop = `M ${fx0} ${fy0} L ${bx0} ${by0} H ${bx1} L ${fx1} ${fy0} Z`;
    const dSide = `M ${fx1} ${fy0} L ${bx1} ${by0} V ${by1} L ${fx1} ${fy1} Z`;

    faces.push(
      { id: 'top', label: '上面', d: dTop, fill: fTop, opacity: op },
      { id: 'front', label: '正面', d: dFront, fill: fFront, opacity: op },
      { id: 'side', label: '侧面', d: dSide, fill: fSide, opacity: op }
    );
    solidPaths.push(
      dFront,
      `M ${fx0} ${fy0} L ${bx0} ${by0} H ${bx1} V ${by1} L ${fx1} ${fy1}`,
      `M ${fx1} ${fy0} L ${bx1} ${by0}`
    );
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${bx0} ${by0} V ${by1}`,
        `M ${bx0} ${by1} H ${bx1}`,
        `M ${bx0} ${by1} L ${fx0} ${fy1}`
      );
    }
    if (spec.showDimensions) {
      labels.push(
        { x: (fx0 + fx1) / 2, y: fy1 + 14, text: `L=${Math.round(L)}` },
        { x: (fx1 + bx1) / 2 + 12, y: (fy1 + by1) / 2 + 10, text: `W=${Math.round(W)}` },
        { x: fx0 - 16, y: (fy0 + fy1) / 2, text: `H=${Math.round(H)}` }
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: bx1, y: by0 } };
  }

  if (spec.kind === 'cylinder') {
    const rx = L / 2;
    const ry = Math.max(10, Math.min(rx * 0.55, W * 0.34));
    const vw = L + pad * 2;
    const vh = H + ry * 2 + pad * 2;
    const cx = pad + rx;
    const topY = pad + ry;
    const botY = topY + H;

    const topEllipse = `M ${cx - rx} ${topY} A ${rx} ${ry} 0 1 0 ${cx + rx} ${topY} A ${rx} ${ry} 0 1 0 ${cx - rx} ${topY} Z`;
    const bodyPath = `M ${cx - rx} ${topY} V ${botY} A ${rx} ${ry} 0 0 0 ${cx + rx} ${botY} V ${topY} A ${rx} ${ry} 0 0 1 ${cx - rx} ${topY} Z`;
    faces.push(
      { id: 'front', label: '侧面', d: bodyPath, fill: fFront, opacity: op },
      { id: 'top', label: '上面', d: topEllipse, fill: fTop, opacity: op }
    );
    solidPaths.push(
      topEllipse,
      `M ${cx - rx} ${topY} V ${botY} A ${rx} ${ry} 0 0 0 ${cx + rx} ${botY} V ${topY}`
    );
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${cx - rx} ${botY} A ${rx} ${ry} 0 0 1 ${cx + rx} ${botY}`,
        `M ${cx} ${topY} V ${botY}`
      );
    }
    if (spec.showDimensions) {
      labels.push(
        { x: cx + rx + 14, y: (topY + botY) / 2, text: `H=${Math.round(H)}` },
        { x: cx, y: botY + ry + 13, text: `R=${Math.round(rx)}` }
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: cx + rx, y: topY } };
  }

  if (spec.kind === 'cone') {
    const rx = L / 2;
    const ry = Math.max(10, Math.min(rx * 0.52, W * 0.34));
    const vw = L + pad * 2;
    const vh = H + ry + pad * 2;
    const cx = pad + rx;
    const apexX = pad + L * (spec.apexRatio ?? 0.5);
    const apexY = pad;
    const botY = pad + H;

    const frontFace = `M ${apexX} ${apexY} L ${cx + rx} ${botY} A ${rx} ${ry} 0 0 1 ${cx - rx} ${botY} Z`;
    const baseFull = `M ${cx - rx} ${botY} A ${rx} ${ry} 0 1 0 ${cx + rx} ${botY} A ${rx} ${ry} 0 1 0 ${cx - rx} ${botY} Z`;
    faces.push(
      { id: 'base', label: '底面', d: baseFull, fill: fBase, opacity: op * 0.7 },
      { id: 'front', label: '锥面', d: frontFace, fill: fFront, opacity: op }
    );
    solidPaths.push(
      `M ${apexX} ${apexY} L ${cx - rx} ${botY} A ${rx} ${ry} 0 0 0 ${cx + rx} ${botY} Z`
    );
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${cx - rx} ${botY} A ${rx} ${ry} 0 0 1 ${cx + rx} ${botY}`,
        `M ${apexX} ${apexY} L ${cx} ${botY}`
      );
    }
    if (spec.showDimensions) {
      labels.push(
        { x: cx + rx + 14, y: (apexY + botY) / 2, text: `H=${Math.round(H)}` },
        { x: cx, y: botY + ry + 13, text: `R=${Math.round(rx)}` }
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: apexX, y: apexY } };
  }

  if (spec.kind === 'prism3') {
    const dx = Math.round(W * 0.42);
    const dy = Math.round(W * 0.3);
    const vw = L + dx + pad * 2;
    const vh = H + dy + pad * 2;
    const fx0 = pad;
    const fx1 = pad + L;
    const fxMid = (fx0 + fx1) / 2;
    const fyBot = pad + dy + H;
    const fyTop = fyBot - H;

    const dFront = `M ${fxMid} ${fyTop} L ${fx1} ${fyBot} H ${fx0} Z`;
    const dSide = `M ${fxMid} ${fyTop} L ${fxMid + dx} ${fyTop - dy} L ${fx1 + dx} ${fyBot - dy} L ${fx1} ${fyBot} Z`;
    faces.push(
      { id: 'front', label: '正面', d: dFront, fill: fFront, opacity: op },
      { id: 'side', label: '侧面', d: dSide, fill: fSide, opacity: op }
    );
    solidPaths.push(dFront, dSide);
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${fx0} ${fyBot} L ${fx0 + dx} ${fyBot - dy} L ${fx1 + dx} ${fyBot - dy}`,
        `M ${fx0 + dx} ${fyBot - dy} L ${fxMid + dx} ${fyTop - dy}`
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: fxMid + dx, y: fyTop - dy } };
  }

  if (spec.kind === 'pyramid4') {
    const dx = Math.round(W * 0.44);
    const dy = Math.round(W * 0.28);
    const vw = L + dx + pad * 2;
    const vh = H + dy + pad * 2;
    const fx0 = pad;
    const fx1 = pad + L;
    const fyBot = pad + H;
    const bx0 = fx0 + dx;
    const bx1 = fx1 + dx;
    const byBot = fyBot - dy;
    const apexX = (fx0 + bx1) / 2;
    const apexY = pad;

    const dBase = `M ${fx0} ${fyBot} H ${fx1} L ${bx1} ${byBot} H ${bx0} Z`;
    const dFront = `M ${apexX} ${apexY} L ${fx1} ${fyBot} H ${fx0} Z`;
    const dSide = `M ${apexX} ${apexY} L ${bx1} ${byBot} L ${fx1} ${fyBot} Z`;
    faces.push(
      { id: 'base', label: '底面', d: dBase, fill: fBase, opacity: op * 0.72 },
      { id: 'front', label: '正面', d: dFront, fill: fFront, opacity: op },
      { id: 'side', label: '侧面', d: dSide, fill: fSide, opacity: op }
    );
    solidPaths.push(dFront, `M ${apexX} ${apexY} L ${bx1} ${byBot} L ${fx1} ${fyBot}`);
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${fx0} ${fyBot} L ${bx0} ${byBot} H ${bx1}`,
        `M ${apexX} ${apexY} L ${bx0} ${byBot}`,
        `M ${apexX} ${apexY} L ${apexX} ${(fyBot + byBot) / 2}`
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: apexX, y: apexY } };
  }

  if (spec.kind === 'sphere') {
    const r = L / 2;
    const vw = L + pad * 2;
    const vh = L + pad * 2;
    const cx = pad + r;
    const cy = pad + r;
    const circle = `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
    faces.push({ id: 'front', label: '球面', d: circle, fill: fFront, opacity: op });
    solidPaths.push(circle, `M ${cx - r} ${cy} A ${r} ${r * 0.34} 0 0 0 ${cx + r} ${cy}`);
    if (spec.showHiddenEdges) {
      dashedPaths.push(
        `M ${cx - r} ${cy} A ${r} ${r * 0.34} 0 0 1 ${cx + r} ${cy}`,
        `M ${cx} ${cy - r} A ${r * 0.34} ${r} 0 1 0 ${cx} ${cy + r}`
      );
    }
    if (spec.showDimensions) labels.push({ x: cx, y: cy + r + 15, text: `R=${Math.round(r)}` });
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: cx + r, y: cy } };
  }

  if (spec.kind === 'axes3d') {
    const vw = L + W * 0.5 + pad * 2;
    const vh = H + W * 0.4 + pad * 2;
    const ox = pad + W * 0.45;
    const oy = pad + H;
    solidPaths.push(
      `M ${ox} ${oy} V ${pad}`, // z
      `M ${ox} ${oy} H ${ox + L}`, // y
      `M ${ox} ${oy} L ${ox - W * 0.42} ${oy + W * 0.34}`, // x
      `M ${ox - 5} ${pad + 7} L ${ox} ${pad} L ${ox + 5} ${pad + 7}`,
      `M ${ox + L - 7} ${oy - 5} L ${ox + L} ${oy} L ${ox + L - 7} ${oy + 5}`
    );
    labels.push(
      { x: ox, y: pad - 8, text: 'z' },
      { x: ox + L + 10, y: oy, text: 'y' },
      { x: ox - W * 0.46 - 8, y: oy + W * 0.38, text: 'x' },
      { x: ox + 8, y: oy - 6, text: 'O' }
    );
    return { vw, vh, faces, solidPaths, dashedPaths, labels };
  }

  if (spec.kind === 'axes2d') {
    const vw = L + pad * 2;
    const vh = H + pad * 2;
    const ox = pad + L / 2;
    const oy = pad + H / 2;
    solidPaths.push(
      `M ${pad} ${oy} H ${pad + L}`,
      `M ${ox} ${pad + H} V ${pad}`,
      `M ${pad + L - 7} ${oy - 5} L ${pad + L} ${oy} L ${pad + L - 7} ${oy + 5}`,
      `M ${ox - 5} ${pad + 7} L ${ox} ${pad} L ${ox + 5} ${pad + 7}`
    );
    labels.push(
      { x: pad + L + 10, y: oy, text: 'x' },
      { x: ox, y: pad - 8, text: 'y' },
      { x: ox - 10, y: oy + 12, text: 'O' }
    );
    return { vw, vh, faces, solidPaths, dashedPaths, labels };
  }

  if (spec.kind === 'triangle') {
    const vw = L + pad * 2;
    const vh = H + pad * 2;
    const x0 = pad;
    const y0 = pad;
    const ax = x0 + L * (spec.apexRatio ?? 0.35);
    const d = `M ${ax} ${y0} L ${x0 + L} ${y0 + H} H ${x0} Z`;
    faces.push({ id: 'front', label: '正面', d, fill: fFront, opacity: op });
    solidPaths.push(d);
    if (spec.showHiddenEdges) dashedPaths.push(`M ${ax} ${y0} V ${y0 + H}`);
    if (spec.showDimensions) {
      labels.push(
        { x: x0 + L / 2, y: y0 + H + 14, text: `底 ${Math.round(L)}` },
        { x: ax + 14, y: y0 + H / 2, text: `h=${Math.round(H)}` }
      );
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: ax, y: y0 } };
  }

  if (spec.kind === 'parallelogram') {
    const rad = ((spec.angleDeg ?? 66) * Math.PI) / 180;
    const skew = Math.round(H / Math.max(0.4, Math.tan(rad)));
    const vw = L + Math.abs(skew) + pad * 2;
    const vh = H + pad * 2;
    const x0 = pad + Math.max(0, -skew);
    const y0 = pad;
    const d = `M ${x0 + skew} ${y0} H ${x0 + skew + L} L ${x0 + L} ${y0 + H} H ${x0} Z`;
    faces.push({ id: 'front', label: '正面', d, fill: fFront, opacity: op });
    solidPaths.push(d);
    if (spec.showHiddenEdges) dashedPaths.push(`M ${x0 + skew} ${y0} V ${y0 + H}`);
    if (spec.showDimensions) {
      labels.push({ x: x0 + L / 2, y: y0 + H + 14, text: `a=${Math.round(L)}` });
    }
    return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: x0 + skew + L, y: y0 } };
  }

  // sector
  const r = L * 0.85;
  const deg = Math.max(20, Math.min(340, spec.angleDeg ?? 75));
  const rad = (deg * Math.PI) / 180;
  const vw = r * 1.4 + pad * 2;
  const vh = r + pad * 2;
  const ox = pad + 14;
  const oy = pad + r * 0.82;
  const x1 = ox + r;
  const y1 = oy;
  const x2 = ox + r * Math.cos(-rad);
  const y2 = oy + r * Math.sin(-rad);
  const large = deg > 180 ? 1 : 0;
  const d = `M ${ox} ${oy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 0 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
  faces.push({ id: 'front', label: '扇面', d, fill: fFront, opacity: op });
  solidPaths.push(d);
  if (spec.showDimensions) {
    labels.push({ x: ox + r * 0.5, y: oy + 14, text: `r=${Math.round(L)}, ${Math.round(deg)}°` });
  }
  return { vw, vh, faces, solidPaths, dashedPaths, labels, handlePoint: { x: x2, y: y2 } };
}

export function createParametricCatalogItem(
  preset: ParametricPreset,
  view: ProjectionView,
  strokeColor: string,
  filled: boolean
): ShapeCatalogItem & { parametric: ParametricShapeSpec } {
  const spec: ParametricShapeSpec = {
    ...preset.defaultSpec,
    view: supportsProjectionViews(preset.kind) ? view : preset.defaultSpec.view,
    faceColors: {
      ...preset.defaultSpec.faceColors,
      ...(filled ? {} : { top: 'transparent', front: 'transparent', side: 'transparent', base: 'transparent' })
    }
  };
  const out = buildParametricSvg(spec, strokeColor);
  return {
    id: preset.id,
    name: preset.name,
    category: preset.category,
    viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
    defaultSize: { w: Math.round(Math.max(118, out.vw * 1.05)), h: Math.round(Math.max(96, out.vh * 1.05)) },
    paths: out.solidPaths.map((d) => ({ d })),
    parametric: spec
  };
}

export function deriveOrthographicViews(baseShape: InkShapeItem): InkShapeItem[] {
  if (!baseShape.parametric) return [];
  const views: Array<{ view: ProjectionView; tag: string; ox: number; oy: number }> = [
    { view: 'front', tag: '正视图', ox: baseShape.w + 36, oy: 0 },
    { view: 'side', tag: '侧面图', ox: baseShape.w + 36, oy: baseShape.h * 0.8 + 30 },
    { view: 'top', tag: '上面俯视', ox: 0, oy: baseShape.h + 32 }
  ];
  return views.map((v, idx) => {
    const nextSpec: ParametricShapeSpec = {
      ...baseShape.parametric!,
      view: v.view,
      showDimensions: true
    };
    const out = buildParametricSvg(nextSpec, baseShape.color);
    return {
      ...baseShape,
      id: `${baseShape.id}_v_${v.view}_${Date.now()}_${idx}`,
      name: `${baseShape.name}·${v.tag}`,
      label: v.tag,
      x: Math.round(baseShape.x + v.ox),
      y: Math.round(baseShape.y + v.oy),
      w: Math.round(Math.max(88, out.vw * 0.96)),
      h: Math.round(Math.max(76, out.vh * 0.96)),
      viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
      paths: out.solidPaths.map((d) => ({ d })),
      parametric: nextSpec
    };
  });
}
