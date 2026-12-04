import { InkShapeItem, MindFrame, RelationLink, ShapeCatalogItem } from '../types';
import { uid } from '../store/storage';

/**
 * 墨图 · 专注「流程图 · 学术绘图 · 数学几何」的高精度矢量图元库
 * 所有路径严格基于几何坐标构造，配合 vectorEffect="non-scaling-stroke" 支持任意宽高无损拉伸。
 */
export const EXTRA_WIREFRAME_SHAPES: ShapeCatalogItem[] = [
  // ==================== 1. 流程图核心图元 (flowchart-core) ====================
  {
    id: 'wf-rounded-clean',
    name: '圆角流程框',
    category: 'flowchart-core',
    viewBox: '0 0 140 84',
    defaultSize: { w: 148, h: 64 },
    paths: [{ d: 'M 16 4 H 124 A 12 12 0 0 1 136 16 V 68 A 12 12 0 0 1 124 80 H 16 A 12 12 0 0 1 4 68 V 16 A 12 12 0 0 1 16 4 Z' }]
  },
  {
    id: 'wf-rect-clean',
    name: '直角矩形框',
    category: 'flowchart-core',
    viewBox: '0 0 140 84',
    defaultSize: { w: 148, h: 64 },
    paths: [{ d: 'M 4 4 H 136 V 80 H 4 Z' }]
  },
  {
    id: 'wf-pill-clean',
    name: '起止胶囊框',
    category: 'flowchart-core',
    viewBox: '0 0 140 72',
    defaultSize: { w: 144, h: 56 },
    paths: [{ d: 'M 36 4 H 104 A 32 32 0 0 1 136 36 A 32 32 0 0 1 104 68 H 36 A 32 32 0 0 1 4 36 A 32 32 0 0 1 36 4 Z' }]
  },
  {
    id: 'wf-diamond-clean',
    name: '菱形判断框',
    category: 'flowchart-core',
    viewBox: '0 0 140 90',
    defaultSize: { w: 148, h: 86 },
    paths: [{ d: 'M 70 4 L 136 45 L 70 86 L 4 45 Z' }]
  },
  {
    id: 'wf-parallelogram',
    name: '输入输出框',
    category: 'flowchart-core',
    viewBox: '0 0 148 84',
    defaultSize: { w: 152, h: 66 },
    paths: [{ d: 'M 24 4 H 144 L 124 80 H 4 Z' }]
  },
  {
    id: 'wf-hexagon',
    name: '六边形准备框',
    category: 'flowchart-core',
    viewBox: '0 0 148 84',
    defaultSize: { w: 148, h: 70 },
    paths: [{ d: 'M 26 4 H 122 L 144 42 L 122 80 H 26 L 4 42 Z' }]
  },
  {
    id: 'wf-subroutine',
    name: '子流程框',
    category: 'flowchart-core',
    viewBox: '0 0 148 84',
    defaultSize: { w: 152, h: 68 },
    paths: [
      { d: 'M 8 4 H 140 A 4 4 0 0 1 144 8 V 76 A 4 4 0 0 1 140 80 H 8 A 4 4 0 0 1 4 76 V 8 A 4 4 0 0 1 8 4 Z' },
      { d: 'M 20 4 V 80 M 128 4 V 80', role: 'line' }
    ]
  },
  {
    id: 'wf-trapezoid',
    name: '人工操作梯形',
    category: 'flowchart-core',
    viewBox: '0 0 148 84',
    defaultSize: { w: 148, h: 66 },
    paths: [{ d: 'M 6 4 H 142 L 124 80 H 24 Z' }]
  },
  {
    id: 'wf-cylinder-db',
    name: '数据存储柱',
    category: 'flowchart-core',
    viewBox: '0 0 120 104',
    defaultSize: { w: 120, h: 98 },
    paths: [
      { d: 'M 8 18 A 52 13 0 0 1 112 18 V 86 A 52 13 0 0 1 8 86 Z' },
      { d: 'M 8 18 A 52 13 0 0 0 112 18', role: 'line' }
    ]
  },
  {
    id: 'wf-swimlane-h',
    name: '横向泳道框',
    category: 'flowchart-core',
    viewBox: '0 0 200 96',
    defaultSize: { w: 260, h: 116 },
    paths: [
      { d: 'M 6 4 H 194 A 4 4 0 0 1 196 8 V 88 A 4 4 0 0 1 194 92 H 6 A 4 4 0 0 1 4 88 V 8 A 4 4 0 0 1 6 4 Z' },
      { d: 'M 36 4 V 92', role: 'line' }
    ]
  },
  {
    id: 'wf-note-fold',
    name: '折角文档注释',
    category: 'flowchart-core',
    viewBox: '0 0 140 96',
    defaultSize: { w: 144, h: 92 },
    paths: [
      { d: 'M 6 4 H 112 L 134 26 V 92 H 6 Z' },
      { d: 'M 112 4 V 26 H 134', role: 'line' }
    ]
  },

  // ==================== 2. 学术绘图与科研模型 (academic) ====================
  {
    id: 'acad-module-header',
    name: '论文模块卡',
    category: 'academic',
    viewBox: '0 0 160 104',
    defaultSize: { w: 176, h: 108 },
    paths: [
      { d: 'M 12 4 H 148 A 8 8 0 0 1 156 12 V 92 A 8 8 0 0 1 148 100 H 12 A 8 8 0 0 1 4 92 V 12 A 8 8 0 0 1 12 4 Z' },
      { d: 'M 4 30 H 156', role: 'line' }
    ]
  },
  {
    id: 'acad-tensor-stack',
    name: '特征张量堆叠',
    category: 'academic',
    viewBox: '0 0 148 112',
    defaultSize: { w: 152, h: 112 },
    paths: [
      { d: 'M 36 8 H 136 V 76 H 36 Z' },
      { d: 'M 22 22 H 122 V 90 H 22 Z' },
      { d: 'M 8 36 H 108 V 104 H 8 Z' }
    ]
  },
  {
    id: 'acad-encoder-trap',
    name: '编码器下采样',
    category: 'academic',
    viewBox: '0 0 140 96',
    defaultSize: { w: 140, h: 92 },
    paths: [{ d: 'M 8 6 L 132 26 V 70 L 8 90 Z' }]
  },
  {
    id: 'acad-decoder-trap',
    name: '解码器上采样',
    category: 'academic',
    viewBox: '0 0 140 96',
    defaultSize: { w: 140, h: 92 },
    paths: [{ d: 'M 8 26 L 132 6 V 90 L 8 70 Z' }]
  },
  {
    id: 'acad-op-sum',
    name: '残差相加 ⊕',
    category: 'academic',
    viewBox: '0 0 88 88',
    defaultSize: { w: 64, h: 64 },
    paths: [
      { d: 'M 44 6 A 38 38 0 1 0 44.1 6 Z' },
      { d: 'M 22 44 H 66 M 44 22 V 66', role: 'line' }
    ]
  },
  {
    id: 'acad-op-mul',
    name: '逐元素乘 ⊗',
    category: 'academic',
    viewBox: '0 0 88 88',
    defaultSize: { w: 64, h: 64 },
    paths: [
      { d: 'M 44 6 A 38 38 0 1 0 44.1 6 Z' },
      { d: 'M 27 27 L 61 61 M 61 27 L 27 61', role: 'line' }
    ]
  },
  {
    id: 'acad-op-concat',
    name: '特征拼接 ‖',
    category: 'academic',
    viewBox: '0 0 88 88',
    defaultSize: { w: 64, h: 64 },
    paths: [
      { d: 'M 44 6 A 38 38 0 1 0 44.1 6 Z' },
      { d: 'M 36 22 V 66 M 52 22 V 66', role: 'line' }
    ]
  },
  {
    id: 'acad-mlp-net',
    name: '多层网络节点',
    category: 'academic',
    viewBox: '0 0 144 108',
    defaultSize: { w: 156, h: 112 },
    paths: [
      { d: 'M 38 22 L 106 36 M 38 22 L 106 72 M 38 54 L 106 36 M 38 54 L 106 72 M 38 86 L 106 36 M 38 86 L 106 72', role: 'line' },
      { d: 'M 26 12 A 10 10 0 1 0 26.1 12 Z' },
      { d: 'M 26 44 A 10 10 0 1 0 26.1 44 Z' },
      { d: 'M 26 76 A 10 10 0 1 0 26.1 76 Z' },
      { d: 'M 118 26 A 10 10 0 1 0 118.1 26 Z' },
      { d: 'M 118 62 A 10 10 0 1 0 118.1 62 Z' }
    ]
  },
  {
    id: 'acad-3line-table',
    name: '学术三线表',
    category: 'academic',
    viewBox: '0 0 180 104',
    defaultSize: { w: 236, h: 124 },
    paths: [
      { d: 'M 6 6 H 174 V 98 H 6 Z', role: 'line' },
      { d: 'M 6 32 H 174 M 62 6 V 98 M 118 6 V 98', role: 'line' }
    ]
  },
  {
    id: 'wf-table-2x2',
    name: '2×2 对照矩阵',
    category: 'academic',
    viewBox: '0 0 160 112',
    defaultSize: { w: 200, h: 136 },
    paths: [
      { d: 'M 8 4 H 152 A 4 4 0 0 1 156 8 V 104 A 4 4 0 0 1 152 108 H 8 A 4 4 0 0 1 4 104 V 8 A 4 4 0 0 1 8 4 Z' },
      { d: 'M 80 4 V 108 M 4 56 H 156', role: 'line' }
    ]
  },
  {
    id: 'sci-resistor',
    name: '定值电阻 R',
    category: 'academic',
    viewBox: '0 0 140 56',
    defaultSize: { w: 136, h: 52 },
    paths: [
      { d: 'M 4 28 H 34 M 106 28 H 136', role: 'line' },
      { d: 'M 34 14 H 106 V 42 H 34 Z' }
    ]
  },
  {
    id: 'sci-capacitor',
    name: '电容器 C',
    category: 'academic',
    viewBox: '0 0 120 64',
    defaultSize: { w: 116, h: 58 },
    paths: [
      { d: 'M 4 32 H 52 M 68 32 H 116', role: 'line' },
      { d: 'M 52 10 V 54 M 68 10 V 54', role: 'line' }
    ]
  },
  {
    id: 'sci-inductor',
    name: '电感线圈 L',
    category: 'academic',
    viewBox: '0 0 144 56',
    defaultSize: { w: 140, h: 54 },
    paths: [
      { d: 'M 4 34 H 24 A 12 14 0 0 1 48 34 A 12 14 0 0 1 72 34 A 12 14 0 0 1 96 34 A 12 14 0 0 1 120 34 H 140', role: 'line' }
    ]
  },
  {
    id: 'sci-battery',
    name: '直流电源 E',
    category: 'academic',
    viewBox: '0 0 120 68',
    defaultSize: { w: 116, h: 62 },
    paths: [
      { d: 'M 4 34 H 52 M 68 34 H 116', role: 'line' },
      { d: 'M 52 8 V 60 M 68 20 V 48', role: 'line' }
    ]
  },
  {
    id: 'sci-switch',
    name: '单刀开关 S',
    category: 'academic',
    viewBox: '0 0 128 60',
    defaultSize: { w: 122, h: 56 },
    paths: [
      { d: 'M 4 40 H 38 M 90 40 H 124', role: 'line' },
      { d: 'M 42 40 A 4 4 0 1 0 34 40 A 4 4 0 1 0 42 40 M 94 40 A 4 4 0 1 0 86 40 A 4 4 0 1 0 94 40', role: 'line' },
      { d: 'M 41 37 L 86 12', role: 'line' }
    ]
  },
  {
    id: 'sci-ground',
    name: '接地符号',
    category: 'academic',
    viewBox: '0 0 88 76',
    defaultSize: { w: 84, h: 72 },
    paths: [
      { d: 'M 44 6 V 42 M 14 42 H 74 M 24 54 H 64 M 34 66 H 54', role: 'line' }
    ]
  },
  {
    id: 'sci-spring',
    name: '轻质弹簧',
    category: 'academic',
    viewBox: '0 0 148 52',
    defaultSize: { w: 144, h: 50 },
    paths: [
      { d: 'M 4 26 H 22 L 30 8 L 46 44 L 62 8 L 78 44 L 94 8 L 110 44 L 118 26 H 144', role: 'line' }
    ]
  },
  {
    id: 'sci-incline-block',
    name: '斜面滑块',
    category: 'academic',
    viewBox: '0 0 160 110',
    defaultSize: { w: 176, h: 120 },
    paths: [
      { d: 'M 8 100 H 152 L 32 24 V 100 Z' },
      { d: 'M 66 45 L 98 65 L 86 84 L 54 64 Z' }
    ]
  },
  {
    id: 'sci-lens-convex',
    name: '凸透镜光路',
    category: 'academic',
    viewBox: '0 0 140 112',
    defaultSize: { w: 148, h: 116 },
    paths: [
      { d: 'M 6 56 H 134', role: 'line' },
      { d: 'M 70 10 Q 92 56, 70 102 Q 48 56, 70 10 Z' }
    ]
  },
  {
    id: 'sci-lens-concave',
    name: '凹透镜光路',
    category: 'academic',
    viewBox: '0 0 140 112',
    defaultSize: { w: 148, h: 116 },
    paths: [
      { d: 'M 6 56 H 134', role: 'line' },
      { d: 'M 54 10 H 86 Q 72 56, 86 102 H 54 Q 68 56, 54 10 Z' }
    ]
  },
  {
    id: 'sci-benzene',
    name: '苯环分子',
    category: 'academic',
    viewBox: '0 0 110 120',
    defaultSize: { w: 104, h: 112 },
    paths: [
      { d: 'M 55 6 L 101 33 V 87 L 55 114 L 9 87 V 33 Z' },
      { d: 'M 55 30 A 30 30 0 1 0 55.1 30 Z', role: 'line' }
    ]
  },

  // ==================== 3. 数学函数与几何 (math) ====================
  {
    id: 'math-sine',
    name: '正弦波 sin x',
    category: 'math',
    viewBox: '0 0 160 100',
    defaultSize: { w: 184, h: 112 },
    paths: [
      { d: 'M 6 50 H 154 M 148 45 L 154 50 L 148 55 M 20 8 V 92 M 15 14 L 20 8 L 25 14', role: 'line' },
      { d: 'M 20 50 C 36 8, 52 8, 68 50 C 84 92, 100 92, 116 50 C 126 24, 136 16, 146 28', role: 'line' }
    ]
  },
  {
    id: 'math-exp',
    name: '指数曲线 eˣ',
    category: 'math',
    viewBox: '0 0 150 110',
    defaultSize: { w: 164, h: 120 },
    paths: [
      { d: 'M 8 92 H 142 M 136 87 L 142 92 L 136 97 M 56 10 V 102 M 51 16 L 56 10 L 61 16', role: 'line' },
      { d: 'M 12 88 Q 56 85, 76 62 T 126 12', role: 'line' }
    ]
  },
  {
    id: 'math-gauss',
    name: '正态分布曲线',
    category: 'math',
    viewBox: '0 0 160 100',
    defaultSize: { w: 184, h: 112 },
    paths: [
      { d: 'M 6 86 H 154 M 80 10 V 90', role: 'line' },
      { d: 'M 10 84 C 42 84, 54 16, 80 16 C 106 16, 118 84, 150 84', role: 'line' }
    ]
  },
  {
    id: 'math-unit-circle',
    name: '单位圆三角线',
    category: 'math',
    viewBox: '0 0 120 120',
    defaultSize: { w: 140, h: 140 },
    paths: [
      { d: 'M 6 60 H 114 M 60 6 V 114', role: 'line' },
      { d: 'M 60 20 A 40 40 0 1 0 60.1 20 Z', role: 'line' },
      { d: 'M 60 60 L 92 36 V 60', role: 'line' }
    ]
  },
  {
    id: 'math-hyperbola',
    name: '双曲线图像',
    category: 'math',
    viewBox: '0 0 140 110',
    defaultSize: { w: 160, h: 124 },
    paths: [
      { d: 'M 6 55 H 134 M 70 6 V 104', role: 'line' },
      { d: 'M 22 14 Q 58 55, 22 96 M 118 14 Q 82 55, 118 96', role: 'line' }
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
      { d: 'M 22 72 A 14 14 0 0 1 34 62', role: 'line' }
    ]
  }
];

export interface WireframeComboTemplate {
  id: 'flow-3' | 'decision-branch' | 'encoder-decoder' | 'group-frame';
  name: string;
  tab: 'flow' | 'academic';
  iconPaths: string[];
}

export const WIREFRAME_COMBO_TEMPLATES: WireframeComboTemplate[] = [
  {
    id: 'flow-3',
    name: '三步流程',
    tab: 'flow',
    iconPaths: [
      'M 4 12 H 16 V 24 H 4 Z M 24 12 H 36 V 24 H 24 Z M 44 12 H 56 V 24 H 44 Z',
      'M 16 18 H 24 M 36 18 H 44'
    ]
  },
  {
    id: 'decision-branch',
    name: '判断分叉',
    tab: 'flow',
    iconPaths: [
      'M 14 10 L 24 18 L 14 26 L 4 18 Z M 38 6 H 55 V 15 H 38 Z M 38 21 H 55 V 30 H 38 Z',
      'M 24 15 L 38 10 M 24 21 L 38 25'
    ]
  },
  {
    id: 'group-frame',
    name: '虚线分组',
    tab: 'flow',
    iconPaths: [
      'M 6 7 H 54 V 29 H 6 Z'
    ]
  },
  {
    id: 'encoder-decoder',
    name: '编解码流',
    tab: 'academic',
    iconPaths: [
      'M 5 7 L 20 12 V 24 L 5 29 Z M 26 13 H 34 V 23 H 26 Z M 40 12 L 55 7 V 29 L 40 24 Z',
      'M 20 18 H 26 M 34 18 H 40'
    ]
  }
];

/** 在画布中心一键生成成套线框与关联箭头 */
export function buildWireframeCombo(
  templateId: WireframeComboTemplate['id'],
  centerX: number,
  centerY: number,
  strokeColor = '#334155',
  dark = false
): { shapes: InkShapeItem[]; relations: RelationLink[]; frame?: MindFrame } {
  const cardFill = dark ? '#1E2432' : '#FFFFFF';
  if (templateId === 'group-frame') {
    return {
      shapes: [],
      relations: [],
      frame: {
        id: uid('frm'),
        title: '模块分组',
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
    name: '圆角流程框',
    viewBox: '0 0 140 84',
    paths: [{ d: 'M 16 4 H 124 A 12 12 0 0 1 136 16 V 68 A 12 12 0 0 1 124 80 H 16 A 12 12 0 0 1 4 68 V 16 A 12 12 0 0 1 16 4 Z' }],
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
    const s1 = mkRounded(centerX - 246, centerY - 28, 136, 56, '输入');
    const s2 = mkRounded(centerX - 68, centerY - 28, 136, 56, '处理');
    const s3 = mkRounded(centerX + 110, centerY - 28, 136, 56, '输出');
    return {
      shapes: [s1, s2, s3],
      relations: [
        { id: uid('rel'), fromId: s1.id, toId: s2.id, fromPort: 'e', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', color: strokeColor },
        { id: uid('rel'), fromId: s2.id, toId: s3.id, fromPort: 'e', toPort: 'w', style: 'elbow', dash: 'solid', arrow: 'to', color: strokeColor }
      ]
    };
  }

  if (templateId === 'decision-branch') {
    const cond: InkShapeItem = {
      id: uid('mshp'),
      shapeId: 'wf-diamond-clean',
      name: '菱形判断框',
      viewBox: '0 0 140 90',
      paths: [{ d: 'M 70 4 L 136 45 L 70 86 L 4 45 Z' }],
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

  // encoder-decoder 学术架构流
  const enc: InkShapeItem = {
    id: uid('mshp'),
    shapeId: 'acad-encoder-trap',
    name: '编码器下采样',
    viewBox: '0 0 140 96',
    paths: [{ d: 'M 8 6 L 132 26 V 70 L 8 90 Z' }],
    x: Math.round(centerX - 236),
    y: Math.round(centerY - 44),
    w: 132,
    h: 88,
    color: '#2563EB',
    fillColor: cardFill,
    strokeStyle: 'solid',
    strokeWidth: 2,
    label: 'Encoder'
  };
  const latent = mkRounded(centerX - 56, centerY - 26, 112, 52, 'Latent z', '#7C3AED');
  const dec: InkShapeItem = {
    id: uid('mshp'),
    shapeId: 'acad-decoder-trap',
    name: '解码器上采样',
    viewBox: '0 0 140 96',
    paths: [{ d: 'M 8 26 L 132 6 V 90 L 8 70 Z' }],
    x: Math.round(centerX + 104),
    y: Math.round(centerY - 44),
    w: 132,
    h: 88,
    color: '#1D9A6C',
    fillColor: cardFill,
    strokeStyle: 'solid',
    strokeWidth: 2,
    label: 'Decoder'
  };
  return {
    shapes: [enc, latent, dec],
    relations: [
      { id: uid('rel'), fromId: enc.id, toId: latent.id, fromPort: 'e', toPort: 'w', style: 'straight', dash: 'solid', arrow: 'to', color: '#334155' },
      { id: uid('rel'), fromId: latent.id, toId: dec.id, fromPort: 'e', toPort: 'w', style: 'straight', dash: 'solid', arrow: 'to', color: '#334155' }
    ]
  };
}
