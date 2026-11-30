import { InkShapeItem, ParametricFaceColors, ParametricKind, ParametricShapeSpec, ProjectionView, ShapeCatalogItem } from '../types';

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
      rotX: 22,
      rotY: -32,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#DBEAFE', front: '#EFF6FF', side: '#BFDBFE', base: '#E5E7EB', back: '#E0E7FF', left: '#C7D2FE' },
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
      rotX: 22,
      rotY: -32,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#D1FAE5', front: '#ECFDF5', side: '#A7F3D0', base: '#E5E7EB', back: '#D1FAE5', left: '#A7F3D0' },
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
      length: 84,
      width: 64,
      height: 98,
      rotX: 20,
      rotY: -28,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { top: '#DBEAFE', front: '#EFF6FF', side: '#BFDBFE', base: '#E5E7EB' },
      faceOpacity: 0.92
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
      width: 68,
      height: 98,
      apexRatio: 0.5,
      rotX: 20,
      rotY: -28,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#FEF3C7', base: '#FDE68A' },
      faceOpacity: 0.92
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
      width: 72,
      height: 86,
      rotX: 22,
      rotY: -32,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#EDE9FE', side: '#DDD6FE', base: '#E5E7EB', back: '#E0E7FF', left: '#C4B5FD' },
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
      width: 76,
      height: 96,
      apexRatio: 0.5,
      rotX: 22,
      rotY: -32,
      unfold: 0,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#FCE7F3', side: '#FBCFE8', base: '#F3F4F6', back: '#FCE7F3', left: '#FBCFE8' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-sphere',
    kind: 'sphere',
    name: '球体',
    category: '3d',
    defaultSpec: {
      kind: 'sphere',
      view: '3d',
      length: 92,
      width: 92,
      height: 92,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#E0F2FE' },
      faceOpacity: 0.88
    }
  },
  {
    id: 'para-axes3d',
    kind: 'axes3d',
    name: '三维坐标系',
    category: '3d',
    defaultSpec: {
      kind: 'axes3d',
      view: '3d',
      length: 110,
      width: 80,
      height: 100,
      rotX: 20,
      rotY: -34,
      showHiddenEdges: false,
      showDimensions: true,
      faceColors: {},
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-axes2d',
    kind: 'axes2d',
    name: '平面直角坐标系',
    category: '2d',
    defaultSpec: {
      kind: 'axes2d',
      view: '3d',
      length: 132,
      width: 110,
      height: 110,
      showHiddenEdges: false,
      showDimensions: true,
      faceColors: {},
      faceOpacity: 0.9
    }
  },
  {
    id: 'para-triangle',
    kind: 'triangle',
    name: '可调三角形',
    category: '2d',
    defaultSpec: {
      kind: 'triangle',
      view: '3d',
      length: 120,
      width: 80,
      height: 88,
      apexRatio: 0.35,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#EFF6FF' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-parallelogram',
    kind: 'parallelogram',
    name: '平行四边形',
    category: '2d',
    defaultSpec: {
      kind: 'parallelogram',
      view: '3d',
      length: 120,
      width: 72,
      height: 76,
      angleDeg: 66,
      showHiddenEdges: true,
      showDimensions: false,
      faceColors: { front: '#ECFDF5' },
      faceOpacity: 0.92
    }
  },
  {
    id: 'para-sector',
    kind: 'sector',
    name: '圆弧扇形',
    category: '2d',
    defaultSpec: {
      kind: 'sector',
      view: '3d',
      length: 96,
      width: 96,
      height: 96,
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

export interface ParametricAxisHandle {
  id: 'L' | 'W' | 'H' | 'apex';
  x: number;
  y: number;
  color: string;
  label: string;
}

export interface ParametricRenderOutput {
  vw: number;
  vh: number;
  faces: ParametricFacePolygon[];
  solidPaths: string[];
  dashedPaths: string[];
  labels: ParametricLabelItem[];
  axisHandles?: ParametricAxisHandle[];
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

export function supportsUnfold(kind: ParametricKind): boolean {
  return (
    kind === 'cuboid' ||
    kind === 'cube' ||
    kind === 'cylinder' ||
    kind === 'cone' ||
    kind === 'prism3' ||
    kind === 'pyramid4'
  );
}

type Vec3 = [number, number, number];

function rotXAround(p: Vec3, pivotY: number, pivotZ: number, rad: number): Vec3 {
  const dy = p[1] - pivotY;
  const dz = p[2] - pivotZ;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [p[0], pivotY + dy * c - dz * s, pivotZ + dy * s + dz * c];
}

function rotZAround(p: Vec3, pivotX: number, pivotY: number, rad: number): Vec3 {
  const dx = p[0] - pivotX;
  const dy = p[1] - pivotY;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [pivotX + dx * c - dy * s, pivotY + dx * s + dy * c, p[2]];
}

function rotAroundAxis3(p: Vec3, origin: Vec3, axisUnit: Vec3, rad: number): Vec3 {
  const ux = axisUnit[0];
  const uy = axisUnit[1];
  const uz = axisUnit[2];
  const vx = p[0] - origin[0];
  const vy = p[1] - origin[1];
  const vz = p[2] - origin[2];
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dot = ux * vx + uy * vy + uz * vz;
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  return [
    origin[0] + vx * c + cx * s + ux * dot * (1 - c),
    origin[1] + vy * c + cy * s + uy * dot * (1 - c),
    origin[2] + vz * c + cz * s + uz * dot * (1 - c)
  ];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function projectPoint(p: Vec3, rxRad: number, ryRad: number): Vec3 {
  const cy = Math.cos(ryRad);
  const sy = Math.sin(ryRad);
  const x1 = p[0] * cy + p[2] * sy;
  const y1 = p[1];
  const z1 = -p[0] * sy + p[2] * cy;

  const cx = Math.cos(rxRad);
  const sx = Math.sin(rxRad);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;
  return [x1, -y2, z2]; // [screenX, screenY, cameraDepthZ (+ toward viewer)]
}

function faceNormalZ(pts3: Vec3[]): number {
  if (pts3.length < 3) return 1;
  const p0 = pts3[0];
  const p1 = pts3[1];
  const p2 = pts3[2];
  // Screen y points down, so cross product (p1-p0) x (p2-p0) z-component matches camera view if vertices are CCW in 3D right-hand coords.
  // Because screenY = -modelY, compute 2D signed area: if CCW on screen (<0 in y-down), front-facing; let's just transform explicit outward normals cleanly!
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  return ax * by - ay * bx;
}

function polyPath(pts: Vec3[]): string {
  return (
    pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
      .join(' ') + ' Z'
  );
}

interface PolyFaceDef {
  id: keyof ParametricFaceColors;
  label: string;
  verts: Vec3[];
  normal: Vec3;
  fill: string;
}

function packPolyhedron(
  faceDefs: PolyFaceDef[],
  rxDeg: number,
  ryDeg: number,
  unfold: number,
  showHiddenEdges: boolean,
  op: number,
  extraPoints: Vec3[] = [],
  extraLabels: Array<{ pt: Vec3; text: string }> = [],
  rawHandles: Array<{ id: 'L' | 'W' | 'H' | 'apex'; pt: Vec3; color: string; label: string }> = []
): ParametricRenderOutput {
  const rxRad = (rxDeg * Math.PI) / 180;
  const ryRad = (ryDeg * Math.PI) / 180;

  const projectedFaces = faceDefs.map((f) => {
    const pPts = f.verts.map((v) => projectPoint(v, rxRad, ryRad));
    const pNorm = projectPoint(f.normal, rxRad, ryRad);
    const depth = pPts.reduce((acc, p) => acc + p[2], 0) / pPts.length;
    // Transform normal only (without inversion note: in projectPoint screenY = -y2, z2 = depth toward viewer)
    return {
      ...f,
      pPts,
      visible: unfold > 0.02 || pNorm[2] >= -0.02,
      depth
    };
  });

  // Collect tight bounds
  const allPts: Vec3[] = projectedFaces.flatMap((f) => f.pPts);
  const pExtras = extraPoints.map((pt) => projectPoint(pt, rxRad, ryRad));
  const pLabels = extraLabels.map((l) => ({ p: projectPoint(l.pt, rxRad, ryRad), text: l.text }));
  const pHandles = rawHandles.map((h) => ({ ...h, p: projectPoint(h.pt, rxRad, ryRad) }));
  pExtras.forEach((p) => allPts.push(p));
  pLabels.forEach((l) => allPts.push(l.p));
  pHandles.forEach((h) => allPts.push(h.p));

  const xs = allPts.map((p) => p[0]);
  const ys = allPts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const pad = 38;
  const ox = pad - minX;
  const oy = pad - minY;
  const vw = Math.max(100, maxX - minX + pad * 2);
  const vh = Math.max(90, maxY - minY + pad * 2);

  const shift = (p: Vec3): Vec3 => [p[0] + ox, p[1] + oy, p[2]];

  const sortedFaces = projectedFaces
    .filter((f) => f.visible)
    .sort((a, b) => a.depth - b.depth);

  const faces: ParametricFacePolygon[] = sortedFaces.map((f) => ({
    id: f.id,
    label: f.label,
    d: polyPath(f.pPts.map(shift)),
    fill: f.fill,
    opacity: op
  }));

  // Deduplicate edges across closed polyhedron faces to determine solid vs hidden dashed cleanly
  const edgeMap = new Map<string, { a: Vec3; b: Vec3; visible: boolean }>();
  const quantKey = (v: Vec3) => `${Math.round(v[0] * 10)}_${Math.round(v[1] * 10)}_${Math.round(v[2] * 10)}`;

  for (const f of projectedFaces) {
    for (let i = 0; i < f.verts.length; i++) {
      const va = f.verts[i];
      const vb = f.verts[(i + 1) % f.verts.length];
      const ka = quantKey(va);
      const kb = quantKey(vb);
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const sa = shift(f.pPts[i]);
      const sb = shift(f.pPts[(i + 1) % f.pPts.length]);
      const prev = edgeMap.get(key);
      if (prev) {
        prev.visible = prev.visible || f.visible;
      } else {
        edgeMap.set(key, { a: sa, b: sb, visible: f.visible });
      }
    }
  }

  const solidPaths: string[] = [];
  const dashedPaths: string[] = [];
  for (const ed of edgeMap.values()) {
    const d = `M ${ed.a[0].toFixed(1)} ${ed.a[1].toFixed(1)} L ${ed.b[0].toFixed(1)} ${ed.b[1].toFixed(1)}`;
    if (ed.visible || unfold > 0.02) {
      solidPaths.push(d);
    } else if (showHiddenEdges) {
      dashedPaths.push(d);
    }
  }

  const labels: ParametricLabelItem[] = pLabels.map((l) => {
    const sp = shift(l.p);
    return { x: sp[0], y: sp[1], text: l.text };
  });

  const axisHandles: ParametricAxisHandle[] | undefined =
    unfold <= 0.02 && rawHandles.length > 0
      ? pHandles.map((h) => {
          const sp = shift(h.p);
          return { id: h.id, x: sp[0], y: sp[1], color: h.color, label: h.label };
        })
      : undefined;

  return {
    vw,
    vh,
    faces,
    solidPaths,
    dashedPaths,
    labels,
    axisHandles,
    handlePoint: axisHandles?.[0] ? { x: axisHandles[0].x, y: axisHandles[0].y } : undefined
  };
}

function computeResolvedAngles(spec: ParametricShapeSpec): { rx: number; ry: number; unfold: number } {
  const view: ProjectionView = supportsProjectionViews(spec.kind) ? spec.view : '3d';
  if (view === 'front') return { rx: 0, ry: 0, unfold: 0 };
  if (view === 'side') return { rx: 0, ry: -90, unfold: 0 };
  if (view === 'top') return { rx: 90, ry: 0, unfold: 0 };
  if (view === 'net') return { rx: 68, ry: -18, unfold: 1 };
  return {
    rx: spec.rotX ?? 22,
    ry: spec.rotY ?? -32,
    unfold: Math.max(0, Math.min(1, spec.unfold ?? 0))
  };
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
  const fBack = fc.back || fFront;
  const fLeft = fc.left || fSide;

  const { rx, ry, unfold } = computeResolvedAngles(spec);

  // ==================== 1. 长方体 / 正方体（支持真三维旋转 + 连续折纸展开） ====================
  if (spec.kind === 'cuboid' || spec.kind === 'cube') {
    const hl = L / 2;
    const hh = H / 2;
    const hw = W / 2;
    const a = (unfold * Math.PI) / 2;

    const rotNormal = (v: Vec3) => v;
    const rotN_X = (n: Vec3, rad: number) => rotXAround(n, 0, 0, rad);
    const rotN_Z = (n: Vec3, rad: number) => rotZAround(n, 0, 0, rad);

    // 6 faces in 3D with hinge transforms around base y = -hh
    const faceBase: PolyFaceDef = {
      id: 'base',
      label: '底面',
      verts: [[-hl, -hh, hw], [-hl, -hh, -hw], [hl, -hh, -hw], [hl, -hh, hw]],
      normal: [0, -1, 0],
      fill: fBase
    };

    const frontRaw: Vec3[] = [[-hl, hh, hw], [-hl, -hh, hw], [hl, -hh, hw], [hl, hh, hw]];
    const faceFront: PolyFaceDef = {
      id: 'front',
      label: '正面',
      verts: frontRaw.map((p) => rotXAround(p, -hh, hw, a)),
      normal: rotN_X([0, 0, 1], a),
      fill: fFront
    };

    const backRaw: Vec3[] = [[hl, hh, -hw], [hl, -hh, -hw], [-hl, -hh, -hw], [-hl, hh, -hw]];
    const faceBack: PolyFaceDef = {
      id: 'back',
      label: '背面',
      verts: backRaw.map((p) => rotXAround(p, -hh, -hw, -a)),
      normal: rotN_X([0, 0, -1], -a),
      fill: fBack
    };

    const leftRaw: Vec3[] = [[-hl, hh, -hw], [-hl, -hh, -hw], [-hl, -hh, hw], [-hl, hh, hw]];
    const faceLeft: PolyFaceDef = {
      id: 'left',
      label: '左面',
      verts: leftRaw.map((p) => rotZAround(p, -hl, -hh, a)),
      normal: rotN_Z([-1, 0, 0], a),
      fill: fLeft
    };

    const sideRaw: Vec3[] = [[hl, hh, hw], [hl, -hh, hw], [hl, -hh, -hw], [hl, hh, -hw]];
    const faceSide: PolyFaceDef = {
      id: 'side',
      label: '侧面',
      verts: sideRaw.map((p) => rotZAround(p, hl, -hh, -a)),
      normal: rotN_Z([1, 0, 0], -a),
      fill: fSide
    };

    // Top attaches to back's top edge (y = hh, z = -hw)
    const topRaw: Vec3[] = [[-hl, hh, hw], [hl, hh, hw], [hl, hh, -hw], [-hl, hh, -hw]];
    const faceTop: PolyFaceDef = {
      id: 'top',
      label: '上面',
      verts: topRaw
        .map((p) => rotXAround(p, hh, -hw, -a))
        .map((p) => rotXAround(p, -hh, -hw, -a)),
      normal: rotN_X(rotN_X(rotNormal([0, 1, 0]), -a), -a),
      fill: fTop
    };

    const extraLabels: Array<{ pt: Vec3; text: string }> = spec.showDimensions
      ? [
          { pt: [0, -hh - 16, hw + 8], text: `L=${Math.round(L)}` },
          { pt: [-hl - 20, 0, hw + 4], text: `H=${Math.round(H)}` },
          { pt: [hl + 20, -hh - 10, 0], text: `W=${Math.round(W)}` }
        ]
      : [];

    const rawHandles: Array<{ id: 'L' | 'W' | 'H' | 'apex'; pt: Vec3; color: string; label: string }> = [
      { id: 'L', pt: [hl, -hh, hw], color: '#2563EB', label: '拖拽调长 L' },
      { id: 'H', pt: [-hl, hh, hw], color: '#10B981', label: '拖拽调高 H' },
      { id: 'W', pt: [hl, -hh, -hw], color: '#F59E0B', label: '拖拽调宽 W' }
    ];

    return packPolyhedron(
      [faceBase, faceBack, faceLeft, faceFront, faceSide, faceTop],
      rx,
      ry,
      unfold,
      spec.showHiddenEdges,
      op,
      [],
      extraLabels,
      rawHandles
    );
  }

  // ==================== 2. 四棱锥（支持真三维旋转 + 四瓣连续展开） ====================
  if (spec.kind === 'pyramid4') {
    const hl = L / 2;
    const hh = H / 2;
    const hw = W / 2;
    const apex: Vec3 = [L * ((spec.apexRatio ?? 0.5) - 0.5), hh, 0];

    const fl: Vec3 = [-hl, -hh, hw];
    const fr: Vec3 = [hl, -hh, hw];
    const br: Vec3 = [hl, -hh, -hw];
    const bl: Vec3 = [-hl, -hh, -hw];

    const openFace = (a: Vec3, b: Vec3, edgeCenter: Vec3, outDir: Vec3, foldFlip: number): { verts: Vec3[]; normal: Vec3 } => {
      const axis = normalize3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const toApex = [apex[0] - edgeCenter[0], apex[1] - edgeCenter[1], apex[2] - edgeCenter[2]];
      const horiz = Math.hypot(edgeCenter[0] - apex[0], edgeCenter[2] - apex[2]) || 0.01;
      const tiltFromFloor = Math.atan2(H, horiz);
      const totalRot = unfold * (Math.PI - tiltFromFloor) * foldFlip;
      const rotV = (v: Vec3) => rotAroundAxis3(v, a, axis, totalRot);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const nRaw: Vec3 = normalize3([
        e1[1] * toApex[2] - e1[2] * toApex[1],
        e1[2] * toApex[0] - e1[0] * toApex[2],
        e1[0] * toApex[1] - e1[1] * toApex[0]
      ]);
      const alignDot = nRaw[0] * outDir[0] + nRaw[2] * outDir[2];
      const baseN: Vec3 = alignDot >= 0 ? nRaw : [-nRaw[0], -nRaw[1], -nRaw[2]];
      return {
        verts: [a, b, rotV(apex)],
        normal: rotAroundAxis3(baseN, [0, 0, 0], axis, totalRot)
      };
    };

    const geoFront = openFace(fl, fr, [0, -hh, hw], [0, 0, 1], 1);
    const geoRight = openFace(fr, br, [hl, -hh, 0], [1, 0, 0], 1);
    const geoBack = openFace(br, bl, [0, -hh, -hw], [0, 0, -1], 1);
    const geoLeft = openFace(bl, fl, [-hl, -hh, 0], [-1, 0, 0], 1);

    const facesDef: PolyFaceDef[] = [
      { id: 'base', label: '底面', verts: [fl, bl, br, fr], normal: [0, -1, 0], fill: fBase },
      { id: 'front', label: '正面', verts: geoFront.verts, normal: geoFront.normal, fill: fFront },
      { id: 'side', label: '侧面', verts: geoRight.verts, normal: geoRight.normal, fill: fSide },
      { id: 'back', label: '背面', verts: geoBack.verts, normal: geoBack.normal, fill: fBack },
      { id: 'left', label: '左面', verts: geoLeft.verts, normal: geoLeft.normal, fill: fLeft }
    ];

    const extraLabels: Array<{ pt: Vec3; text: string }> = spec.showDimensions
      ? [
          { pt: [0, -hh - 14, hw + 6], text: `L=${Math.round(L)}` },
          { pt: [apex[0], apex[1] + 14, apex[2]], text: `H=${Math.round(H)}` }
        ]
      : [];
    const rawHandles: Array<{ id: 'L' | 'W' | 'H' | 'apex'; pt: Vec3; color: string; label: string }> = [
      { id: 'L', pt: fr, color: '#2563EB', label: '拖拽调底长 L' },
      { id: 'H', pt: apex, color: '#10B981', label: '拖拽调高 H' },
      { id: 'W', pt: br, color: '#F59E0B', label: '拖拽调底宽 W' }
    ];

    return packPolyhedron(facesDef, rx, ry, unfold, spec.showHiddenEdges, op, [], extraLabels, rawHandles);
  }

  // ==================== 3. 三棱柱（真三维旋转 + 连续展开） ====================
  if (spec.kind === 'prism3') {
    const hl = L / 2;
    const hh = H / 2;
    const hw = W / 2;

    const fl: Vec3 = [-hl, -hh, hw];
    const fr: Vec3 = [hl, -hh, hw];
    const ft: Vec3 = [0, hh, hw];
    const bl: Vec3 = [-hl, -hh, -hw];
    const br: Vec3 = [hl, -hh, -hw];
    const bt: Vec3 = [0, hh, -hw];

    const wallSlope = Math.atan2(H, hl);
    const openSideAngle = unfold * (Math.PI - wallSlope);
    const openCapAngle = (unfold * Math.PI) / 2;

    const rSideAxis = normalize3([br[0] - fr[0], br[1] - fr[1], br[2] - fr[2]]);
    const lSideAxis = normalize3([fl[0] - bl[0], fl[1] - bl[1], fl[2] - bl[2]]);

    const rightVerts: Vec3[] = [
      fr,
      br,
      rotAroundAxis3(bt, fr, rSideAxis, -openSideAngle),
      rotAroundAxis3(ft, fr, rSideAxis, -openSideAngle)
    ];
    const leftVerts: Vec3[] = [
      bl,
      fl,
      rotAroundAxis3(ft, bl, lSideAxis, -openSideAngle),
      rotAroundAxis3(bt, bl, lSideAxis, -openSideAngle)
    ];
    const frontVerts: Vec3[] = [fl, fr, rotXAround(ft, -hh, hw, openCapAngle)];
    const backVerts: Vec3[] = [br, bl, rotXAround(bt, -hh, -hw, -openCapAngle)];

    const rNormBase = normalize3([H, hl, 0]);
    const lNormBase = normalize3([-H, hl, 0]);

    const facesDef: PolyFaceDef[] = [
      { id: 'base', label: '底面', verts: [fl, bl, br, fr], normal: [0, -1, 0], fill: fBase },
      { id: 'front', label: '正面', verts: frontVerts, normal: rotXAround([0, 0, 1], 0, 0, openCapAngle), fill: fFront },
      { id: 'back', label: '背面', verts: backVerts, normal: rotXAround([0, 0, -1], 0, 0, -openCapAngle), fill: fBack },
      { id: 'side', label: '侧面', verts: rightVerts, normal: rotAroundAxis3(rNormBase, [0, 0, 0], rSideAxis, -openSideAngle), fill: fSide },
      { id: 'left', label: '左面', verts: leftVerts, normal: rotAroundAxis3(lNormBase, [0, 0, 0], lSideAxis, -openSideAngle), fill: fLeft }
    ];

    const extraLabels: Array<{ pt: Vec3; text: string }> = spec.showDimensions
      ? [
          { pt: [0, -hh - 14, hw + 6], text: `L=${Math.round(L)}` },
          { pt: [0, hh + 12, hw], text: `H=${Math.round(H)}` }
        ]
      : [];
    const rawHandles: Array<{ id: 'L' | 'W' | 'H' | 'apex'; pt: Vec3; color: string; label: string }> = [
      { id: 'L', pt: fr, color: '#2563EB', label: '拖拽调底宽 L' },
      { id: 'H', pt: ft, color: '#10B981', label: '拖拽调高 H' },
      { id: 'W', pt: br, color: '#F59E0B', label: '拖拽调棱长 W' }
    ];

    return packPolyhedron(facesDef, rx, ry, unfold, spec.showHiddenEdges, op, [], extraLabels, rawHandles);
  }

  // ==================== 4. 三维坐标系 axes3d ====================
  if (spec.kind === 'axes3d') {
    const rxRad = ((spec.rotX ?? 20) * Math.PI) / 180;
    const ryRad = ((spec.rotY ?? -34) * Math.PI) / 180;
    const o3 = projectPoint([0, 0, 0], rxRad, ryRad);
    const x3 = projectPoint([0, 0, W], rxRad, ryRad);
    const y3 = projectPoint([L, 0, 0], rxRad, ryRad);
    const z3 = projectPoint([0, H, 0], rxRad, ryRad);
    const all = [o3, x3, y3, z3];
    const minX = Math.min(...all.map((p) => p[0]));
    const maxX = Math.max(...all.map((p) => p[0]));
    const minY = Math.min(...all.map((p) => p[1]));
    const maxY = Math.max(...all.map((p) => p[1]));
    const pad = 34;
    const ox = pad - minX;
    const oy = pad - minY;
    const vw = maxX - minX + pad * 2;
    const vh = maxY - minY + pad * 2;
    const mv = (p: Vec3): [number, number] => [p[0] + ox, p[1] + oy];
    const [oX, oY] = mv(o3);
    const [xx, xy] = mv(x3);
    const [yx, yy] = mv(y3);
    const [zx, zy] = mv(z3);
    const solidPaths = [
      `M ${oX.toFixed(1)} ${oY.toFixed(1)} L ${xx.toFixed(1)} ${xy.toFixed(1)}`,
      `M ${oX.toFixed(1)} ${oY.toFixed(1)} L ${yx.toFixed(1)} ${yy.toFixed(1)}`,
      `M ${oX.toFixed(1)} ${oY.toFixed(1)} L ${zx.toFixed(1)} ${zy.toFixed(1)}`
    ];
    const labels: ParametricLabelItem[] = [
      { x: xx, y: xy + 12, text: 'x' },
      { x: yx + 12, y: yy, text: 'y' },
      { x: zx, y: zy - 12, text: 'z' },
      { x: oX - 10, y: oY - 6, text: 'O' }
    ];
    return {
      vw,
      vh,
      faces: [],
      solidPaths,
      dashedPaths: [],
      labels,
      axisHandles: [
        { id: 'L', x: yx, y: yy, color: '#2563EB', label: '延长 y 轴' },
        { id: 'H', x: zx, y: zy, color: '#10B981', label: '延长 z 轴' },
        { id: 'W', x: xx, y: xy, color: '#F59E0B', label: '延长 x 轴' }
      ]
    };
  }

  // ==================== 5. 圆柱体 & 圆锥体（投影透视 + 展开图平滑切换） ====================
  const pad = 38;
  const faces: ParametricFacePolygon[] = [];
  const solidPaths: string[] = [];
  const dashedPaths: string[] = [];
  const labels: ParametricLabelItem[] = [];

  if (spec.kind === 'cylinder') {
    if (unfold > 0.35) {
      // 圆柱展开图：矩形侧面 + 上下圆底（随 unfold 平滑张开宽度）
      const R = L / 2;
      const circ = Math.max(L, (L * Math.PI * 0.62) * unfold + L * (1 - unfold));
      const rectW = Math.min(220, circ);
      const rSmall = Math.max(14, Math.min(28, R * 0.58));
      const vw = rectW + pad * 2;
      const vh = H + rSmall * 4 + pad * 2;
      const x0 = pad;
      const yTopC = pad + rSmall;
      const yRect0 = yTopC + rSmall + 4;
      const yRect1 = yRect0 + H;
      const yBotC = yRect1 + rSmall + 4;
      const cx = x0 + rectW / 2;
      const rectD = `M ${x0} ${yRect0} H ${x0 + rectW} V ${yRect1} H ${x0} Z`;
      const c1 = `M ${cx - rSmall} ${yTopC} A ${rSmall} ${rSmall} 0 1 0 ${cx + rSmall} ${yTopC} A ${rSmall} ${rSmall} 0 1 0 ${cx - rSmall} ${yTopC} Z`;
      const c2 = `M ${cx - rSmall} ${yBotC} A ${rSmall} ${rSmall} 0 1 0 ${cx + rSmall} ${yBotC} A ${rSmall} ${rSmall} 0 1 0 ${cx - rSmall} ${yBotC} Z`;
      faces.push(
        { id: 'top', label: '上面', d: c1, fill: fTop, opacity: op },
        { id: 'front', label: '侧面', d: rectD, fill: fFront, opacity: op },
        { id: 'base', label: '底面', d: c2, fill: fBase, opacity: op }
      );
      solidPaths.push(c1, rectD, c2);
      if (spec.showDimensions) {
        labels.push(
          { x: cx, y: yRect0 + H / 2, text: `C=${Math.round(Math.PI * L)}` },
          { x: x0 + rectW + 18, y: (yRect0 + yRect1) / 2, text: `H=${Math.round(H)}` }
        );
      }
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }

    const rxR = (rx * Math.PI) / 180;
    const tiltFactor = Math.abs(Math.sin(rxR));
    const radX = L / 2;
    const ellY = Math.max(0, Math.min(radX * 0.65, (W / 2) * tiltFactor));
    const projH = H * Math.max(0.08, Math.cos(rxR));
    const vw = L + pad * 2;
    const vh = projH + ellY * 2 + pad * 2;
    const cx = pad + radX;
    const topY = pad + ellY;
    const botY = topY + projH;

    if (tiltFactor > 0.94) {
      const topC = `M ${cx - radX} ${vh / 2} A ${radX} ${radX} 0 1 0 ${cx + radX} ${vh / 2} A ${radX} ${radX} 0 1 0 ${cx - radX} ${vh / 2} Z`;
      faces.push({ id: 'top', label: '上面', d: topC, fill: fTop, opacity: op });
      solidPaths.push(topC);
      return { vw, vh: L + pad * 2, faces, solidPaths, dashedPaths, labels };
    }

    if (ellY < 2) {
      const rectD = `M ${cx - radX} ${topY} H ${cx + radX} V ${botY} H ${cx - radX} Z`;
      faces.push({ id: 'front', label: '正面', d: rectD, fill: fFront, opacity: op });
      solidPaths.push(rectD);
      if (spec.showHiddenEdges) dashedPaths.push(`M ${cx} ${topY} V ${botY}`);
    } else {
      const topEll = `M ${cx - radX} ${topY} A ${radX} ${ellY} 0 1 0 ${cx + radX} ${topY} A ${radX} ${ellY} 0 1 0 ${cx - radX} ${topY} Z`;
      const bodyD = `M ${cx - radX} ${topY} V ${botY} A ${radX} ${ellY} 0 0 0 ${cx + radX} ${botY} V ${topY} A ${radX} ${ellY} 0 0 1 ${cx - radX} ${topY} Z`;
      faces.push(
        { id: 'front', label: '侧面', d: bodyD, fill: fFront, opacity: op },
        { id: 'top', label: '上面', d: topEll, fill: fTop, opacity: op }
      );
      solidPaths.push(topEll, `M ${cx - radX} ${topY} V ${botY} A ${radX} ${ellY} 0 0 0 ${cx + radX} ${botY} V ${topY}`);
      if (spec.showHiddenEdges) {
        dashedPaths.push(
          `M ${cx - radX} ${botY} A ${radX} ${ellY} 0 0 1 ${cx + radX} ${botY}`,
          `M ${cx} ${topY} V ${botY}`
        );
      }
    }
    if (spec.showDimensions) {
      labels.push(
        { x: cx + radX + 18, y: (topY + botY) / 2, text: `H=${Math.round(H)}` },
        { x: cx, y: botY + ellY + 14, text: `R=${Math.round(radX)}` }
      );
    }
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [
        { id: 'L', x: cx + radX, y: (topY + botY) / 2, color: '#2563EB', label: '拖拽调直径 L' },
        { id: 'H', x: cx, y: topY, color: '#10B981', label: '拖拽调高 H' }
      ],
      handlePoint: { x: cx + radX, y: topY }
    };
  }

  if (spec.kind === 'cone') {
    if (unfold > 0.35) {
      const rSec = Math.max(54, Math.min(100, Math.hypot(L / 2, H) * 0.82));
      const rBase = Math.max(16, Math.min(30, L * 0.25));
      const sweep = ((60 + unfold * 60) * Math.PI) / 180;
      const vw = rSec * 1.9 + pad * 2;
      const vh = rSec + rBase * 2.2 + pad * 2;
      const ox = pad + rSec * 0.25;
      const oy = pad + rSec * 0.72;
      const x1 = ox + rSec * Math.cos(-sweep * 0.35);
      const y1 = oy + rSec * Math.sin(-sweep * 0.35);
      const x2 = ox + rSec * Math.cos(sweep * 0.65);
      const y2 = oy + rSec * Math.sin(sweep * 0.65);
      const sectorD = `M ${ox} ${oy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rSec} ${rSec} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
      const cxB = ox + rSec * 0.68;
      const cyB = y2 + rBase * 0.6;
      const baseCircle = `M ${cxB - rBase} ${cyB} A ${rBase} ${rBase} 0 1 0 ${cxB + rBase} ${cyB} A ${rBase} ${rBase} 0 1 0 ${cxB - rBase} ${cyB} Z`;
      faces.push(
        { id: 'front', label: '扇面', d: sectorD, fill: fFront, opacity: op },
        { id: 'base', label: '底面', d: baseCircle, fill: fBase, opacity: op }
      );
      solidPaths.push(sectorD, baseCircle);
      return { vw, vh, faces, solidPaths, dashedPaths, labels };
    }

    const rxR = (rx * Math.PI) / 180;
    const tiltFactor = Math.abs(Math.sin(rxR));
    const radX = L / 2;
    const ellY = Math.max(0, Math.min(radX * 0.62, (W / 2) * tiltFactor));
    const projH = H * Math.max(0.08, Math.cos(rxR));
    const vw = L + pad * 2;
    const vh = projH + ellY + pad * 2;
    const cx = pad + radX;
    const apexX = pad + L * (spec.apexRatio ?? 0.5);
    const apexY = pad;
    const botY = pad + projH;

    if (ellY < 2) {
      const triD = `M ${apexX} ${apexY} L ${cx + radX} ${botY} H ${cx - radX} Z`;
      faces.push({ id: 'front', label: '锥面', d: triD, fill: fFront, opacity: op });
      solidPaths.push(triD);
      if (spec.showHiddenEdges) dashedPaths.push(`M ${apexX} ${apexY} L ${cx} ${botY}`);
    } else {
      const frontD = `M ${apexX} ${apexY} L ${cx + radX} ${botY} A ${radX} ${ellY} 0 0 1 ${cx - radX} ${botY} Z`;
      const baseD = `M ${cx - radX} ${botY} A ${radX} ${ellY} 0 1 0 ${cx + radX} ${botY} A ${radX} ${ellY} 0 1 0 ${cx - radX} ${botY} Z`;
      faces.push(
        { id: 'base', label: '底面', d: baseD, fill: fBase, opacity: op * 0.72 },
        { id: 'front', label: '锥面', d: frontD, fill: fFront, opacity: op }
      );
      solidPaths.push(`M ${apexX} ${apexY} L ${cx - radX} ${botY} A ${radX} ${ellY} 0 0 0 ${cx + radX} ${botY} Z`);
      if (spec.showHiddenEdges) {
        dashedPaths.push(
          `M ${cx - radX} ${botY} A ${radX} ${ellY} 0 0 1 ${cx + radX} ${botY}`,
          `M ${apexX} ${apexY} L ${cx} ${botY}`
        );
      }
    }
    if (spec.showDimensions) {
      labels.push(
        { x: cx + radX + 18, y: (apexY + botY) / 2, text: `H=${Math.round(H)}` },
        { x: cx, y: botY + ellY + 14, text: `R=${Math.round(radX)}` }
      );
    }
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [
        { id: 'L', x: cx + radX, y: botY, color: '#2563EB', label: '拖拽调底径 L' },
        { id: 'H', x: apexX, y: apexY, color: '#10B981', label: '拖拽调顶点高 H' }
      ],
      handlePoint: { x: apexX, y: apexY }
    };
  }

  // ==================== 6. 球体 & 2D 参数图形 ====================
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
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [{ id: 'L', x: cx + r, y: cy, color: '#2563EB', label: '拖拽调半径' }],
      handlePoint: { x: cx + r, y: cy }
    };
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
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [
        { id: 'L', x: pad + L, y: oy, color: '#2563EB', label: '调 x 轴宽' },
        { id: 'H', x: ox, y: pad, color: '#10B981', label: '调 y 轴高' }
      ]
    };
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
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [
        { id: 'L', x: x0 + L, y: y0 + H, color: '#2563EB', label: '调底边长' },
        { id: 'H', x: ax, y: y0, color: '#10B981', label: '调顶点高' }
      ],
      handlePoint: { x: ax, y: y0 }
    };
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
    return {
      vw,
      vh,
      faces,
      solidPaths,
      dashedPaths,
      labels,
      axisHandles: [
        { id: 'L', x: x0 + L, y: y0 + H, color: '#2563EB', label: '调底边长' },
        { id: 'H', x: x0 + skew + L, y: y0, color: '#10B981', label: '调高与斜角' }
      ],
      handlePoint: { x: x0 + skew + L, y: y0 }
    };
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
  return {
    vw,
    vh,
    faces,
    solidPaths,
    dashedPaths,
    labels,
    axisHandles: [{ id: 'L', x: x2, y: y2, color: '#2563EB', label: '调半径 r' }],
    handlePoint: { x: x2, y: y2 }
  };
}

// Keep helper exported cleanly to satisfy type safety if callers reference normal calc
void faceNormalZ;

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
      ...(filled
        ? {}
        : { top: 'transparent', front: 'transparent', side: 'transparent', base: 'transparent', back: 'transparent', left: 'transparent' })
    }
  };
  const out = buildParametricSvg(spec, strokeColor);
  return {
    id: preset.id,
    name: preset.name,
    category: preset.category,
    viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
    defaultSize: { w: Math.round(Math.max(122, out.vw * 1.05)), h: Math.round(Math.max(100, out.vh * 1.05)) },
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
      unfold: 0,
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
