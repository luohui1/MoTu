import { InkStroke, MindNode, TemplateNodeSeed, WorkspaceData } from '../types';
import { SEMANTIC_COLORS, SemanticColor } from '../types';

function demoPoints(pts: Array<[number, number, number?]>): InkStroke['points'] {
  return pts.map(([x, y, p]) => ({ x, y, p: p ?? 0.55 }));
}

/** 根据模板树递归生成初始导图节点与自动排版坐标 */
export function buildMapFromTemplate(rootSeed: TemplateNodeSeed): MindNode[] {
  const out: MindNode[] = [];
  let seq = 1;

  const walk = (seed: TemplateNodeSeed, parentId: string | null, depth: number, branchColor: SemanticColor): string => {
    const id = parentId === null ? 'root' : `n_${seq++}`;
    out.push({
      id,
      parentId,
      title: seed.title,
      x: depth * 230 + 60,
      y: 260,
      color: branchColor
    });
    const children = seed.children ?? [];
    children.forEach((child, idx) => {
      const c: SemanticColor =
        parentId === null
          ? SEMANTIC_COLORS[idx % SEMANTIC_COLORS.length].key
          : branchColor;
      walk(child, id, depth + 1, c);
    });
    return id;
  };

  walk(rootSeed, null, 0, 'sky');
  return out;
}

export function createSeedWorkspace(): WorkspaceData {
  const now = Date.now();
  return {
    version: 2,
    notebooks: [
      { id: 'nb_arch', name: '产品架构思考', cover: 'sky', createdAt: now - 86400_000 * 6 },
      { id: 'nb_math', name: '高等数学笔记', cover: 'mint', createdAt: now - 86400_000 * 5 },
      { id: 'nb_read', name: '阅读与摘录', cover: 'amber', createdAt: now - 86400_000 * 4 },
      { id: 'nb_paper', name: '论文研读', cover: 'violet', createdAt: now - 86400_000 * 3 }
    ],
    folders: [
      { id: 'fld_calc', notebookId: 'nb_math', parentId: '', name: '微积分推导' },
      { id: 'fld_alg', notebookId: 'nb_math', parentId: '', name: '线性代数' }
    ],
    tags: [
      { id: 'tag_arch', name: '架构', color: 'sky' },
      { id: 'tag_key', name: '重点', color: 'rose' },
      { id: 'tag_formula', name: '公式手写', color: 'violet' },
      { id: 'tag_ai', name: 'AI 论文', color: 'mint' }
    ],
    notes: [
      {
        id: 'note_ux_brainstorm',
        kind: 'map',
        title: '用户体验重构脑暴',
        notebookId: 'nb_arch',
        folderId: '',
        tagIds: ['tag_arch', 'tag_key'],
        starred: true,
        pinned: true,
        trashed: false,
        themeId: 'default-fresh',
        paperId: 'ruled-7mm',
        createdAt: now - 86400_000 * 2,
        updatedAt: now - 600_000,
        mapDoc: {
          nodes: [
            { id: 'root', parentId: null, title: '用户体验重构脑暴', x: 80, y: 240, color: 'sky' },
            { id: 'c1', parentId: 'root', title: '首页书房化升级', x: 350, y: 120, color: 'sky' },
            { id: 'c1_1', parentId: 'c1', title: '拟真硬壳书脊封面', x: 610, y: 80, color: 'sky' },
            { id: 'c1_2', parentId: 'c1', title: '贝塞尔缩略预览卡', x: 610, y: 154, color: 'sky' },
            { id: 'c2', parentId: 'root', title: '导图交互减负', x: 350, y: 256, color: 'mint' },
            { id: 'c2_1', parentId: 'c2', title: '单排悬浮岛取代双顶栏', x: 610, y: 230, color: 'mint' },
            { id: 'c2_2', parentId: 'c2', title: '', x: 610, y: 306, color: 'mint' },
            { id: 'c3', parentId: 'root', title: '手写与公式融合', x: 350, y: 390, color: 'amber', collapsed: true },
            { id: 'c3_1', parentId: 'c3', title: 'Pen Kit 低延迟墨迹', x: 610, y: 360, color: 'amber' },
            { id: 'c3_2', parentId: 'c3', title: '手写笔压感渲染', x: 610, y: 416, color: 'amber' },
            { id: 'c3_3', parentId: 'c3', title: '导图与笔记互通', x: 610, y: 472, color: 'amber' }
          ],
          relations: [
            { id: 'rel_1', fromId: 'c1', toId: 'c3', label: '视觉一致', arrow: 'to' }
          ],
          frames: [],
          strokes: []
        }
      },
      {
        id: 'note_math_int',
        kind: 'ink',
        title: '高数 · 广义积分推导页',
        notebookId: 'nb_math',
        folderId: 'fld_calc',
        tagIds: ['tag_formula'],
        starred: true,
        pinned: false,
        trashed: false,
        themeId: 'default-fresh',
        paperId: 'ruled-7mm',
        createdAt: now - 86400_000,
        updatedAt: now - 3600_000,
        inkDoc: {
          pages: [
            {
              id: 'pg_1',
              paperId: 'ruled-7mm',
              strokes: [
                {
                  id: 'st_hl1',
                  tool: 'highlighter',
                  color: '#F59E0B',
                  width: 18,
                  points: demoPoints([[150, 178], [210, 174], [280, 177], [360, 174], [430, 176]])
                },
                {
                  id: 'st_pen1',
                  tool: 'fountain',
                  color: '#17191E',
                  width: 3,
                  points: demoPoints([
                    [156, 128, 0.4], [186, 108, 0.7], [218, 134, 0.6], [248, 112, 0.8],
                    [282, 130, 0.5], [322, 116, 0.7], [362, 128, 0.6], [410, 122, 0.4]
                  ])
                },
                {
                  id: 'st_pen2',
                  tool: 'fountain',
                  color: '#245BDB',
                  width: 3.2,
                  points: demoPoints([
                    [156, 182, 0.5], [220, 172, 0.7], [290, 184, 0.6], [370, 172, 0.8], [440, 180, 0.5]
                  ])
                }
              ]
            }
          ]
        }
      },
      {
        id: 'note_attention',
        kind: 'map',
        title: 'Attention Is All You Need',
        notebookId: 'nb_paper',
        folderId: '',
        tagIds: ['tag_ai'],
        starred: false,
        pinned: false,
        trashed: false,
        themeId: 'paper-eye-care',
        paperId: 'dots-5mm',
        createdAt: now - 86400_000 * 2,
        updatedAt: now - 7200_000,
        mapDoc: {
          nodes: [
            { id: 'root', parentId: null, title: 'Transformer 架构', x: 80, y: 220, color: 'mint', shape: 'pill' },
            { id: 'a1', parentId: 'root', title: 'Scaled Dot-Product', x: 350, y: 150, color: 'mint', shape: 'pill' },
            { id: 'a2', parentId: 'root', title: 'Multi-Head 注意力', x: 350, y: 270, color: 'sky', shape: 'pill' },
            { id: 'a2_1', parentId: 'a2', title: '并行投影子空间', x: 610, y: 270, color: 'sky', shape: 'pill' }
          ],
          relations: [],
          frames: [],
          strokes: []
        }
      },
      {
        id: 'note_thinking',
        kind: 'map',
        title: '《思考，快与慢》导图摘录',
        notebookId: 'nb_read',
        folderId: '',
        tagIds: [],
        starred: false,
        pinned: false,
        trashed: false,
        themeId: 'default-fresh',
        paperId: 'cornell',
        createdAt: now - 86400_000 * 3,
        updatedAt: now - 86400_000,
        mapDoc: {
          nodes: [
            { id: 'root', parentId: null, title: '思考，快与慢', x: 80, y: 220, color: 'amber' },
            { id: 't1', parentId: 'root', title: '系统 1 · 直觉快思考', x: 340, y: 160, color: 'amber', shape: 'underline' },
            { id: 't2', parentId: 'root', title: '系统 2 · 理性慢推理', x: 340, y: 280, color: 'rose', shape: 'underline' }
          ],
          relations: [],
          frames: [],
          strokes: []
        }
      }
    ],
    prefs: {
      appearance: 'light',
      sortMode: 'updated',
      sidebarOpen: true
    }
  };
}
