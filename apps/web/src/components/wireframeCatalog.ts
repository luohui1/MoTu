import { InkShapeItem, MindFrame, RelationLink, ShapeCatalogItem } from '../types';
import { uid } from '../store/storage';

/**
 * 墨图 5.0 · 深度扩充的线框原型、数学函数曲线与理化电路矢量图元库
 * 所有路径均基于精确几何坐标构造，配合 vectorEffect="non-scaling-stroke" 支持任意比例无损缩放。
 */
export const EXTRA_WIREFRAME_SHAPES: ShapeCatalogItem[] = [
  // ==================== 1. 常用线框与原型容器 (wireframe) ====================
  {
    id: 'wf-rect-clean',
    name: '直角矩形框',
    category: 'wireframe',
    viewBox: '0 0 140 84',
    defaultSize: { w: 148, h: 64 },
    paths: [{ d: 'M 2 2 H 138 V 82 H 2 Z' }]
  },
  {
    id: 'wf-rounded-clean',
    name: '圆角线框',
    category: 'wireframe',
    viewBox: '0 0 140 84',
    defaultSize: { w: 148, h: 64 },
    paths: [{ d: 'M 16 2 H 124 A 14 14 0 0 1 138 16 V 68 A 14 14 0 0 1 124 82 H 16 A 14 14 0 0 1 2 68 V 16 A 14 14 0 0 1 16 2 Z' }]
  },
  {
    id: 'wf-pill-clean',
    name: '胶囊起止框',
    category: 'wireframe',
    viewBox: '0 0 140 72',
    defaultSize: { w: 144, h: 56 },
    paths: [{ d: 'M 36 2 H 104 A 34 34 0 0 1 138 36 A 34 34 0 0 1 104 70 H 36 A 34 34 0 0 1 2 36 A 34 34 0 0 1 36 2 Z' }]
  },
  {
    id: 'wf-diamond-clean',
    name: '菱形判断框',
    category: 'wireframe',
    viewBox: '0 0 140 90',
    defaultSize: { w: 148, h: 88 },
    paths: [{ d: 'M 70 3 L 137 45 L 70 87 L 3 45 Z' }]
  },
  {
    id: 'wf-parallelogram',
    name: '平行四边形框',
    category: 'wireframe',
    viewBox: '0 0 148 84',
    defaultSize: { w: 152, h: 68 },
    paths: [{ d: 'M 24 3 H 145 L 124 81 H 3 Z' }]
  },
  {
    id: 'wf-trapezoid',
    name: '梯形线框',
    category: 'wireframe',
    viewBox: '0 0 148 84',
    defaultSize: { w: 148, h: 68 },
    paths: [{ d: 'M 26 3 H 122 L 145 81 H 3 Z' }]
  },
  {
    id: 'wf-hexagon',
    name: '六边形准备框',
    category: 'wireframe',
    viewBox: '0 0 148 84',
    defaultSize: { w: 148, h: 72 },
    paths: [{ d: 'M 26 3 H 122 L 145 42 L 122 81 H 26 L 3 42 Z' }]
  },
  {
    id: 'wf-card-header',
    name: '带标题栏卡片',
    category: 'wireframe',
    viewBox: '0 0 160 108',
    defaultSize: { w: 176, h: 112 },
    paths: [
      { d: 'M 12 2 H 148 A 10 10 0 0 1 158 12 V 96 A 10 10 0 0 1 148 106 H 12 A 10 10 0 0 1 2 96 V 12 A 10 10 0 0 1 12 2 Z' },
      { d: 'M 2 30 H 158' }
    ]
  },
  {
    id: 'wf-subroutine',
    name: '双竖线子流程',
    category: 'wireframe',
    viewBox: '0 0 148 84',
    defaultSize: { w: 152, h: 72 },
    paths: [
      { d: 'M 8 2 H 140 A 6 6 0 0 1 146 8 V 76 A 6 6 0 0 1 140 82 H 8 A 6 6 0 0 1 2 76 V 8 A 6 6 0 0 1 8 2 Z' },
      { d: 'M 18 2 V 82 M 130 2 V 82' }
    ]
  },
  {
    id: 'wf-bevel-card',
    name: '斜切角机能框',
    category: 'wireframe',
    viewBox: '0 0 148 84',
    defaultSize: { w: 152, h: 70 },
    paths: [{ d: 'M 18 2 H 146 V 66 L 130 82 H 2 V 18 Z' }]
  },
  {
    id: 'wf-cylinder-db',
    name: '数据库存储柱',
    category: 'wireframe',
    viewBox: '0 0 120 104',
    defaultSize: { w: 124, h: 100 },
    paths: [
      { d: 'M 6 18 A 54 14 0 0 1 114 18 V 86 A 54 14 0 0 1 6 86 Z' },
      { d: 'M 6 18 A 54 14 0 0 0 114 18', role: 'line' }
    ]
  },
  {
    id: 'wf-browser-mock',
    name: '网页窗口原型',
    category: 'wireframe',
    viewBox: '0 0 180 120',
    defaultSize: { w: 220, h: 148 },
    paths: [
      { d: 'M 10 2 H 170 A 8 8 0 0 1 178 10 V 110 A 8 8 0 0 1 170 118 H 10 A 8 8 0 0 1 2 110 V 10 A 8 8 0 0 1 10 2 Z' },
      { d: 'M 2 24 H 178' },
      { d: 'M 14 13 A 2.5 2.5 0 1 0 14.1 13 M 24 13 A 2.5 2.5 0 1 0 24.1 13 M 34 13 A 2.5 2.5 0 1 0 34.1 13' }
    ]
  },
  {
    id: 'wf-mobile-mock',
    name: '平板/手机外框',
    category: 'wireframe',
    viewBox: '0 0 110 160',
    defaultSize: { w: 126, h: 180 },
    paths: [
      { d: 'M 16 2 H 94 A 14 14 0 0 1 108 16 V 144 A 14 14 0 0 1 94 158 H 16 A 14 14 0 0 1 2 144 V 16 A 14 14 0 0 1 16 2 Z' },
      { d: 'M 42 10 H 68 M 40 149 H 70' }
    ]
  },
  {
    id: 'wf-table-2x2',
    name: '田字四格表框',
    category: 'wireframe',
    viewBox: '0 0 160 112',
    defaultSize: { w: 200, h: 136 },
    paths: [
      { d: 'M 8 2 H 152 A 6 6 0 0 1 158 8 V 104 A 6 6 0 0 1 152 110 H 8 A 6 6 0 0 1 2 104 V 8 A 6 6 0 0 1 8 2 Z' },
      { d: 'M 80 2 V 110 M 2 56 H 158' }
    ]
  },
  {
    id: 'wf-table-3x2',
    name: '三列对比表框',
    category: 'wireframe',
    viewBox: '0 0 180 108',
    defaultSize: { w: 234, h: 132 },
    paths: [
      { d: 'M 8 2 H 172 A 6 6 0 0 1 178 8 V 100 A 6 6 0 0 1 172 106 H 8 A 6 6 0 0 1 2 100 V 8 A 6 6 0 0 1 8 2 Z' },
      { d: 'M 2 34 H 178 M 60 2 V 106 M 120 2 V 106' }
    ]
  },
  {
    id: 'wf-cornell',
    name: '康奈尔三分框',
    category: 'wireframe',
    viewBox: '0 0 160 130',
    defaultSize: { w: 220, h: 172 },
    paths: [
      { d: 'M 8 2 H 152 A 6 6 0 0 1 158 8 V 122 A 6 6 0 0 1 152 128 H 8 A 6 6 0 0 1 2 122 V 8 A 6 6 0 0 1 8 2 Z' },
      { d: 'M 48 2 V 96 M 2 96 H 158' }
    ]
  },
  {
    id: 'wf-swimlane-h',
    name: '横向泳道框',
    category: 'flowchart',
    viewBox: '0 0 200 96',
    defaultSize: { w: 260, h: 116 },
    paths: [
      { d: 'M 6 2 H 194 A 4 4 0 0 1 198 6 V 90 A 4 4 0 0 1 194 94 H 6 A 4 4 0 0 1 2 90 V 6 A 4 4 0 0 1 6 2 Z' },
      { d: 'M 36 2 V 94' }
    ]
  },
  {
    id: 'wf-note-fold',
    name: '折角批注卡片',
    category: 'wireframe',
    viewBox: '0 0 140 96',
    defaultSize: { w: 148, h: 96 },
    paths: [
      { d: 'M 4 2 H 114 L 138 26 V 94 H 4 Z' },
      { d: 'M 114 2 V 26 H 138' }
    ]
  },

  // ==================== 2. 数学函数与几何增强 (math) ====================
  {
    id: 'math-sine',
    name: '正弦波 sin(x)',
    category: 'math',
    viewBox: '0 0 160 100',
    defaultSize: { w: 184, h: 112 },
    paths: [
      { d: 'M 6 50 H 154 M 148 45 L 154 50 L 148 55 M 20 8 V 92 M 15 14 L 20 8 L 25 14' },
      { d: 'M 20 50 C 36 8, 52 8, 68 50 C 84 92, 100 92, 116 50 C 126 24, 136 16, 146 28' }
    ]
  },
  {
    id: 'math-exp',
    name: '指数曲线 eˣ',
    category: 'math',
    viewBox: '0 0 150 110',
    defaultSize: { w: 164, h: 120 },
    paths: [
      { d: 'M 8 92 H 142 M 136 87 L 142 92 L 136 97 M 56 10 V 102 M 51 16 L 56 10 L 61 16' },
      { d: 'M 12 88 Q 56 85, 76 62 T 126 12' }
    ]
  },
  {
    id: 'math-gauss',
    name: '正态分布钟形线',
    category: 'math',
    viewBox: '0 0 160 100',
    defaultSize: { w: 184, h: 112 },
    paths: [
      { d: 'M 6 86 H 154 M 80 10 V 90' },
      { d: 'M 10 84 C 42 84, 54 16, 80 16 C 106 16, 118 84, 150 84' }
    ]
  },
  {
    id: 'math-unit-circle',
    name: '单位圆与三角线',
    category: 'math',
    viewBox: '0 0 120 120',
    defaultSize: { w: 140, h: 140 },
    paths: [
      { d: 'M 6 60 H 114 M 60 6 V 114' },
      { d: 'M 60 20 A 40 40 0 1 0 60.1 20 Z', role: 'line' },
      { d: 'M 60 60 L 92 36 V 60' }
    ]
  },
  {
    id: 'math-hyperbola',
    name: '双曲线图像',
    category: 'math',
    viewBox: '0 0 140 110',
    defaultSize: { w: 160, h: 124 },
    paths: [
      { d: 'M 6 55 H 134 M 70 6 V 104' },
      { d: 'M 22 14 Q 58 55, 22 96 M 118 14 Q 82 55, 118 96' }
    ]
  },
  {
    id: 'math-plane-alpha',
    name: '空间平面 α',
    category: 'math',
    viewBox: '0 0 156 92',
    defaultSize: { w: 168, h: 98 },
    paths: [
      { d: 'M 32 8 H 150 L 124 84 H 6 Z' },
      { d: 'M 22 72 A 14 14 0 0 1 34 62' }
    ]
  },

  // ==================== 3. 理化电路与实验模型 (science) ====================
  {
    id: 'sci-resistor',
    name: '定值电阻 R',
    category: 'science',
    viewBox: '0 0 140 56',
    defaultSize: { w: 136, h: 52 },
    paths: [
      { d: 'M 4 28 H 34 M 106 28 H 136' },
      { d: 'M 34 14 H 106 V 42 H 34 Z' }
    ]
  },
  {
    id: 'sci-capacitor',
    name: '电容器 C',
    category: 'science',
    viewBox: '0 0 120 64',
    defaultSize: { w: 116, h: 58 },
    paths: [
      { d: 'M 4 32 H 52 M 68 32 H 116' },
      { d: 'M 52 10 V 54 M 68 10 V 54' }
    ]
  },
  {
    id: 'sci-inductor',
    name: '电感线圈 L',
    category: 'science',
    viewBox: '0 0 144 56',
    defaultSize: { w: 140, h: 54 },
    paths: [
      { d: 'M 4 34 H 24 A 12 14 0 0 1 48 34 A 12 14 0 0 1 72 34 A 12 14 0 0 1 96 34 A 12 14 0 0 1 120 34 H 140' }
    ]
  },
  {
    id: 'sci-battery',
    name: '直流电源 E,r',
    category: 'science',
    viewBox: '0 0 120 68',
    defaultSize: { w: 116, h: 62 },
    paths: [
      { d: 'M 4 34 H 52 M 68 34 H 116' },
      { d: 'M 52 8 V 60 M 68 20 V 48' }
    ]
  },
  {
    id: 'sci-switch',
    name: '单刀开关 S',
    category: 'science',
    viewBox: '0 0 128 60',
    defaultSize: { w: 122, h: 56 },
    paths: [
      { d: 'M 4 40 H 38 M 90 40 H 124' },
      { d: 'M 42 40 A 4 4 0 1 0 34 40 A 4 4 0 1 0 42 40 M 94 40 A 4 4 0 1 0 86 40 A 4 4 0 1 0 94 40' },
      { d: 'M 41 37 L 86 12' }
    ]
  },
  {
    id: 'sci-bulb',
    name: '小灯泡负载',
    category: 'science',
    viewBox: '0 0 128 68',
    defaultSize: { w: 122, h: 62 },
    paths: [
      { d: 'M 4 34 H 40 M 88 34 H 124' },
      { d: 'M 64 10 A 24 24 0 1 0 64.1 10 Z' },
      { d: 'M 47 17 L 81 51 M 81 17 L 47 51' }
    ]
  },
  {
    id: 'sci-ground',
    name: '接地符号',
    category: 'science',
    viewBox: '0 0 88 76',
    defaultSize: { w: 84, h: 72 },
    paths: [
      { d: 'M 44 6 V 42 M 14 42 H 74 M 24 54 H 64 M 34 66 H 54' }
    ]
  },
  {
    id: 'sci-spring',
    name: '轻质弹簧',
    category: 'science',
    viewBox: '0 0 148 52',
    defaultSize: { w: 144, h: 50 },
    paths: [
      { d: 'M 4 26 H 22 L 30 8 L 46 44 L 62 8 L 78 44 L 94 8 L 110 44 L 118 26 H 144' }
    ]
  },
  {
    id: 'sci-incline-block',
    name: '斜面滑块模型',
    category: 'science',
    viewBox: '0 0 160 110',
    defaultSize: { w: 176, h: 120 },
    paths: [
      { d: 'M 8 100 H 152 L 32 24 V 100 Z' },
      { d: 'M 66 45 L 98 65 L 86 84 L 54 64 Z' }
    ]
  },
  {
    id: 'sci-pulley',
    name: '定滑轮模型',
    category: 'science',
    viewBox: '0 0 110 128',
    defaultSize: { w: 112, h: 128 },
    paths: [
      { d: 'M 20 8 H 90 M 55 8 V 44' },
      { d: 'M 55 24 A 20 20 0 1 0 55.1 24 Z' },
      { d: 'M 35 44 V 116 M 75 44 V 96 M 63 96 H 87 V 118 H 63 Z' }
    ]
  },
  {
    id: 'sci-lens-convex',
    name: '凸透镜与光轴',
    category: 'science',
    viewBox: '0 0 140 112',
    defaultSize: { w: 148, h: 116 },
    paths: [
      { d: 'M 6 56 H 134' },
      { d: 'M 70 10 Q 92 56, 70 102 Q 48 56, 70 10 Z' }
    ]
  },
  {
    id: 'sci-lens-concave',
    name: '凹透镜与光轴',
    category: 'science',
    viewBox: '0 0 140 112',
    defaultSize: { w: 148, h: 116 },
    paths: [
      { d: 'M 6 56 H 134' },
      { d: 'M 54 10 H 86 Q 72 56, 86 102 H 54 Q 68 56, 54 10 Z' }
    ]
  },
  {
    id: 'sci-benzene',
    name: '苯环结构',
    category: 'science',
    viewBox: '0 0 110 120',
    defaultSize: { w: 108, h: 116 },
    paths: [
      { d: 'M 55 6 L 101 33 V 87 L 55 114 L 9 87 V 33 Z' },
      { d: 'M 55 30 A 30 30 0 1 0 55.1 30 Z', role: 'line' }
    ]
  },
  {
    id: 'sci-flask',
    name: '化学锥形瓶',
    category: 'science',
    viewBox: '0 0 110 124',
    defaultSize: { w: 108, h: 120 },
    paths: [
      { d: 'M 38 8 H 72 M 44 8 V 42 L 14 106 A 8 8 0 0 0 22 116 H 88 A 8 8 0 0 0 96 106 L 66 42 V 8' },
      { d: 'M 24 86 Q 55 92, 86 86' }
    ]
  }
];

export interface WireframeComboTemplate {
  id: 'flow-3' | 'decision-branch' | 'compare-2' | 'quadrant-4' | 'group-frame';
  name: string;
  desc: string;
}

export const WIREFRAME_COMBO_TEMPLATES: WireframeComboTemplate[] = [
  { id: 'group-frame', name: '虚线概念分组框', desc: '可自由缩放并框住多组卡片' },
  { id: 'flow-3', name: '三步流程线框链', desc: '一键生成已连箭头的三步流程框' },
  { id: 'decision-branch', name: '菱形判断分叉流', desc: '条件菱形框 + 成立/不成立双支路' },
  { id: 'compare-2', name: '正反双栏对比框', desc: '并排对照两组定理条件或正反例' },
  { id: 'quadrant-4', name: '2×2 四象限矩阵', desc: '四格对齐的分类归纳线框矩阵' }
];

/** 在画布中心一键生成成套线框与关联箭头 */
export function buildWireframeCombo(
  templateId: WireframeComboTemplate['id'],
  centerX: number,
  centerY: number,
  strokeColor = '#2563EB',
  dark = false
): { shapes: InkShapeItem[]; relations: RelationLink[]; frame?: MindFrame } {
  const cardFill = dark ? '#1E2432' : '#FFFFFF';
  if (templateId === 'group-frame') {
    return {
      shapes: [],
      relations: [],
      frame: {
        id: uid('frm'),
        title: '核心模块分组',
        x: Math.round(centerX - 180),
        y: Math.round(centerY - 115),
        w: 360,
        h: 230,
        color: 'sky'
      }
    };
  }

  const mkRounded = (x: number, y: number, w: number, h: number, label: string, col = strokeColor): InkShapeItem => ({
    id: uid('mshp'),
    shapeId: 'wf-rounded-clean',
    name: '圆角线框',
    viewBox: '0 0 140 84',
    paths: [{ d: 'M 16 2 H 124 A 14 14 0 0 1 138 16 V 68 A 14 14 0 0 1 124 82 H 16 A 14 14 0 0 1 2 68 V 16 A 14 14 0 0 1 16 2 Z' }],
    x: Math.round(x),
    y: Math.round(y),
    w,
    h,
    color: col,
    fillColor: cardFill,
    strokeStyle: 'solid',
    strokeWidth: 2,
    label
  });

  if (templateId === 'flow-3') {
    const s1 = mkRounded(centerX - 246, centerY - 28, 136, 56, '1. 输入条件');
    const s2 = mkRounded(centerX - 68, centerY - 28, 136, 56, '2. 核心推导');
    const s3 = mkRounded(centerX + 110, centerY - 28, 136, 56, '3. 得出结论', '#1D9A6C');
    return {
      shapes: [s1, s2, s3],
      relations: [
        { id: uid('rel'), fromId: s1.id, toId: s2.id, fromPort: 'e', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', color: strokeColor },
        { id: uid('rel'), fromId: s2.id, toId: s3.id, fromPort: 'e', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', color: '#1D9A6C' }
      ]
    };
  }

  if (templateId === 'decision-branch') {
    const cond: InkShapeItem = {
      id: uid('mshp'),
      shapeId: 'wf-diamond-clean',
      name: '菱形判断框',
      viewBox: '0 0 140 90',
      paths: [{ d: 'M 70 3 L 137 45 L 70 87 L 3 45 Z' }],
      x: Math.round(centerX - 180),
      y: Math.round(centerY - 42),
      w: 148,
      h: 84,
      color: strokeColor,
      fillColor: cardFill,
      strokeStyle: 'solid',
      strokeWidth: 2,
      label: '判别条件'
    };
    const yesBox = mkRounded(centerX + 34, centerY - 82, 144, 54, '成立分支', '#1D9A6C');
    const noBox = mkRounded(centerX + 34, centerY + 28, 144, 54, '不成立分支', '#D97706');
    return {
      shapes: [cond, yesBox, noBox],
      relations: [
        { id: uid('rel'), fromId: cond.id, toId: yesBox.id, fromPort: 'n', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', label: '是', color: '#1D9A6C' },
        { id: uid('rel'), fromId: cond.id, toId: noBox.id, fromPort: 's', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', label: '否', color: '#D97706' }
      ]
    };
  }

  if (templateId === 'compare-2') {
    const left = mkRounded(centerX - 196, centerY - 52, 178, 104, '正例 / 成立条件', '#2563EB');
    const right = mkRounded(centerX + 18, centerY - 52, 178, 104, '反例 / 易错边界', '#DC2626');
    return {
      shapes: [left, right],
      relations: [
        { id: uid('rel'), fromId: left.id, toId: right.id, fromPort: 'e', toPort: 'w', style: 'straight', dash: 'dashed', arrow: 'both', label: '对照', color: '#64748B' }
      ]
    };
  }

  // quadrant-4
  const q1 = mkRounded(centerX - 172, centerY - 96, 162, 86, '重要且紧急', '#DC2626');
  const q2 = mkRounded(centerX + 10, centerY - 96, 162, 86, '重要不紧急', '#2563EB');
  const q3 = mkRounded(centerX - 172, centerY + 10, 162, 86, '紧急不重要', '#D97706');
  const q4 = mkRounded(centerX + 10, centerY + 10, 162, 86, '常规归纳', '#1D9A6C');
  return { shapes: [q1, q2, q3, q4], relations: [] };
}
