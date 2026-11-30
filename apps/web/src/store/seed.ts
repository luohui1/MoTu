import {
  DocBlock,
  InkShapeItem,
  InkStroke,
  MindNode,
  TemplateNodeSeed,
  WorkspaceData,
  SEMANTIC_COLORS,
  SemanticColor
} from '../types';

function demoPoints(pts: Array<[number, number, number?]>): InkStroke['points'] {
  return pts.map(([x, y, p]) => ({ x, y, p: p ?? 0.55 }));
}

function bUid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 根据导图模板树递归生成初始导图节点与自动排版坐标 */
export function buildMapFromTemplate(rootSeed: TemplateNodeSeed): MindNode[] {
  const out: MindNode[] = [];
  let seq = 1;

  const walk = (seed: TemplateNodeSeed, parentId: string | null, depth: number, branchColor: SemanticColor): string => {
    const id = parentId === null ? 'root' : `n_${seq++}`;
    out.push({
      id,
      parentId,
      title: seed.title,
      formula: seed.formula,
      x: depth * 235 + 60,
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

/** 替换笔记模板占位符 `{{date}}` / `{{title}}` / `{{ask:xxx|default}}` */
function resolvePlaceholderText(raw: unknown, vars: { title: string; date: string }): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\{\{date\}\}/g, vars.date)
    .replace(/\{\{title\}\}/g, vars.title)
    .replace(/\{\{ask:([^|}]+)(?:\|([^}]*))?\}\}/g, (_m, label: string, defVal: string | undefined) => {
      const clean = (defVal ?? '').trim();
      return clean || `[${label.trim()}]`;
    });
}

/** 将 `motu.note-template/1` 原始 JSON 块转换为编辑器强类型 DocBlock[] */
export function convertNoteTemplateToBlocks(
  rawBlocks: Record<string, unknown>[],
  vars: { title: string; date: string }
): DocBlock[] {
  const out: DocBlock[] = [];
  for (const b of rawBlocks) {
    const type = String(b.type ?? 'paragraph');
    if (type === 'heading') {
      const lvl = Number(b.level ?? 2);
      const level = (lvl === 1 || lvl === 2 || lvl === 3 ? lvl : 2) as 1 | 2 | 3;
      out.push({ id: bUid('blk'), type: 'heading', level, text: resolvePlaceholderText(b.text, vars) });
    } else if (type === 'callout') {
      const k = String(b.kind ?? b.tone ?? 'info');
      const kind = (k === 'tip' || k === 'warn' || k === 'info' ? k : 'info') as 'tip' | 'info' | 'warn';
      out.push({
        id: bUid('blk'),
        type: 'callout',
        kind,
        title: resolvePlaceholderText(b.title ?? '提示', vars),
        text: resolvePlaceholderText(b.text ?? b.content ?? '', vars)
      });
    } else if (type === 'table') {
      const rawHeader = Array.isArray(b.header) ? b.header : Array.isArray(b.headers) ? b.headers : ['项目', '内容'];
      const rawRows = Array.isArray(b.rows) ? b.rows : [['', '']];
      out.push({
        id: bUid('blk'),
        type: 'table',
        header: rawHeader.map((h) => resolvePlaceholderText(String(h ?? ''), vars)),
        rows: rawRows.map((row) =>
          Array.isArray(row) ? row.map((cell) => resolvePlaceholderText(String(cell ?? ''), vars)) : ['']
        )
      });
    } else if (type === 'math') {
      out.push({
        id: bUid('blk'),
        type: 'math',
        latex: resolvePlaceholderText(b.latex ?? '', vars) || '\\int_a^b f(x)\\,dx = F(b) - F(a)',
        caption: b.caption ? resolvePlaceholderText(b.caption, vars) : undefined
      });
    } else if (type === 'ink') {
      out.push({
        id: bUid('blk'),
        type: 'ink',
        height: typeof b.height === 'number' ? Math.max(120, Math.min(360, b.height)) : 168,
        hint: b.hint ? resolvePlaceholderText(b.hint, vars) : '手写演算区（支持识别为 LaTeX 公式）',
        strokes: []
      });
    } else if (type === 'canvas') {
      out.push({
        id: bUid('blk'),
        type: 'canvas',
        height: typeof b.height === 'number' ? Math.max(120, Math.min(340, b.height)) : 170,
        shapes: [],
        caption: b.hint ? resolvePlaceholderText(b.hint, vars) : '图形示意图板（可从图形库拖入矢量图元）'
      });
    } else if (type === 'todo') {
      const rawItems = Array.isArray(b.items) ? b.items : [b.text ?? ''];
      out.push({
        id: bUid('blk'),
        type: 'todo',
        items: rawItems.map((it) => {
          if (typeof it === 'object' && it !== null) {
            const obj = it as { text?: unknown; checked?: unknown };
            return {
              id: bUid('td'),
              text: resolvePlaceholderText(String(obj.text ?? ''), vars),
              checked: Boolean(obj.checked)
            };
          }
          return { id: bUid('td'), text: resolvePlaceholderText(String(it ?? ''), vars), checked: false };
        })
      });
    } else if (type === 'list') {
      const style = b.style === 'ordered' || b.style === 'numbered' ? 'numbered' : 'bullet';
      const rawItems = Array.isArray(b.items) ? b.items : [b.text ?? ''];
      out.push({
        id: bUid('blk'),
        type: 'list',
        style,
        items: rawItems.map((it) => resolvePlaceholderText(String(it ?? ''), vars))
      });
    } else if (type === 'quote') {
      out.push({
        id: bUid('blk'),
        type: 'quote',
        text: resolvePlaceholderText(b.text ?? '', vars),
        source: b.source ? resolvePlaceholderText(b.source, vars) : undefined
      });
    } else if (type === 'code') {
      out.push({
        id: bUid('blk'),
        type: 'code',
        language: typeof b.language === 'string' ? b.language : 'typescript',
        code: typeof b.code === 'string' ? b.code : ''
      });
    } else if (type === 'divider') {
      out.push({ id: bUid('blk'), type: 'divider' });
    } else {
      out.push({
        id: bUid('blk'),
        type: 'paragraph',
        text: resolvePlaceholderText(b.text ?? '', vars),
        placeholder: b.placeholder ? resolvePlaceholderText(b.placeholder, vars) : undefined
      });
    }
  }
  if (out.length === 0) {
    out.push({ id: bUid('blk'), type: 'paragraph', text: '' });
  }
  return out;
}

/** Markdown 文本解析为结构化块文档（支持导入与示例文档打开） */
export function markdownToDocBlocks(md: string): DocBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (trimmed.startsWith('$$')) {
      const inner: string[] = [];
      const single = trimmed.slice(2);
      if (single.endsWith('$$') && single.length > 2) {
        blocks.push({ id: bUid('blk'), type: 'math', latex: single.slice(0, -2).trim() });
        i += 1;
        continue;
      }
      if (single.trim()) inner.push(single);
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        inner.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const last = lines[i].trim().slice(0, -2).trim();
        if (last) inner.push(last);
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'math', latex: inner.join('\n').trim() || 'x^2 + y^2 = r^2' });
      continue;
    }
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ id: bUid('blk'), type: 'code', language: lang, code: codeLines.join('\n') });
      continue;
    }
    if (trimmed === '---' || trimmed === '***') {
      blocks.push({ id: bUid('blk'), type: 'divider' });
      i += 1;
      continue;
    }
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      blocks.push({
        id: bUid('blk'),
        type: 'heading',
        level: hMatch[1].length as 1 | 2 | 3,
        text: hMatch[2].trim()
      });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('> ')) {
      const quotes: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quotes.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'quote', text: quotes.join('\n') });
      continue;
    }
    if (/^-\s+\[( |x|X)\]\s+/.test(trimmed)) {
      const items: { id: string; text: string; checked: boolean }[] = [];
      while (i < lines.length && /^-\s+\[( |x|X)\]\s+/.test(lines[i].trim())) {
        const t = lines[i].trim();
        const m = t.match(/^-\s+\[( |x|X)\]\s+(.*)$/);
        items.push({ id: bUid('td'), text: m?.[2] ?? '', checked: (m?.[1] ?? ' ').toLowerCase() === 'x' });
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'todo', items });
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'list', style: 'bullet', items });
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'list', style: 'numbered', items });
      continue;
    }
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().includes('---')) {
      const splitRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const header = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({ id: bUid('blk'), type: 'table', header, rows });
      continue;
    }
    blocks.push({ id: bUid('blk'), type: 'paragraph', text: trimmed });
    i += 1;
  }

  return blocks.length ? blocks : [{ id: bUid('blk'), type: 'paragraph', text: '' }];
}

/** 结构化块文档导出为 Markdown 文本 */
export function docBlocksToMarkdown(title: string, blocks: DocBlock[]): string {
  const parts: string[] = [`# ${title}`, ''];
  for (const b of blocks) {
    switch (b.type) {
      case 'heading':
        parts.push(`${'#'.repeat(b.level)} ${b.text}`, '');
        break;
      case 'paragraph':
        parts.push(b.text, '');
        break;
      case 'todo':
        parts.push(...b.items.map((it) => `- [${it.checked ? 'x' : ' '}] ${it.text}`), '');
        break;
      case 'list':
        parts.push(
          ...b.items.map((it, idx) => (b.style === 'numbered' ? `${idx + 1}. ${it}` : `- ${it}`)),
          ''
        );
        break;
      case 'callout':
        parts.push(`> **[${b.title}]** ${b.text}`, '');
        break;
      case 'quote':
        parts.push(`> ${b.text}${b.source ? `\n> —— ${b.source}` : ''}`, '');
        break;
      case 'code':
        parts.push('```' + b.language, b.code, '```', '');
        break;
      case 'table': {
        parts.push(`| ${b.header.join(' | ')} |`);
        parts.push(`| ${b.header.map(() => '---').join(' | ')} |`);
        for (const r of b.rows) {
          parts.push(`| ${r.join(' | ')} |`);
        }
        parts.push('');
        break;
      }
      case 'math':
        parts.push('$$', b.latex, '$$', b.caption ? `_${b.caption}_` : '', '');
        break;
      case 'ink':
        parts.push(
          b.recognizedLatex ? `$$ ${b.recognizedLatex} $$` : '> [手写演算草稿块]',
          ''
        );
        break;
      case 'canvas':
        parts.push(`> [图形画板：含 ${b.shapes.length} 个矢量图元]`, '');
        break;
      case 'image':
        parts.push(`![${b.caption ?? '插图'}](${b.src})`, '');
        break;
      case 'video':
        parts.push(`> [视频资料${b.caption ? `：${b.caption}` : ''}](${b.src})`, '');
        break;
      case 'audio':
        parts.push(`> [语音/音频：${b.title ?? '录音片段'}](${b.src})`, '');
        break;
      case 'toggle':
        parts.push(`<details><summary>${b.title}</summary>\n\n${b.body}\n\n</details>`, '');
        break;
      case 'columns':
        parts.push(`> **${b.leftTitle}**：${b.leftBody}\n>\n> **${b.rightTitle}**：${b.rightBody}`, '');
        break;
      case 'progress':
        parts.push(`- **${b.title}**（完成度 ${b.percent}%）${b.note ? `：${b.note}` : ''}`, '');
        break;
      case 'divider':
        parts.push('---', '');
        break;
    }
  }
  return parts.join('\n');
}

const DEMO_SHAPE_TRIANGLE: InkShapeItem = {
  id: 'shp_demo_1',
  shapeId: 'flowchart-process',
  name: '核心定理节点',
  viewBox: '0 0 120 72',
  paths: [{ d: 'M8 10 H112 A6 6 0 0 1 118 16 V56 A6 6 0 0 1 112 62 H8 A6 6 0 0 1 2 56 V16 A6 6 0 0 1 8 10 Z', role: 'body' }],
  x: 34,
  y: 28,
  w: 150,
  h: 74,
  color: '#245BDB',
  label: 'Rolle 引理'
};

const DEMO_SHAPE_NEXT: InkShapeItem = {
  id: 'shp_demo_2',
  shapeId: 'flowchart-decision',
  name: '几何映射',
  viewBox: '0 0 120 72',
  paths: [{ d: 'M8 10 H112 A6 6 0 0 1 118 16 V56 A6 6 0 0 1 112 62 H8 A6 6 0 0 1 2 56 V16 A6 6 0 0 1 8 10 Z', role: 'body' }],
  x: 240,
  y: 28,
  w: 168,
  h: 74,
  color: '#1CA872',
  label: 'Lagrange 中值'
};

/** 创建内置示例工作空间（含富文本块笔记、PDF 学习集、思维导图与压感手写本） */
export function createSeedWorkspace(): WorkspaceData {
  const now = Date.now();
  return {
    version: 3,
    notebooks: [
      { id: 'nb_math', name: '高等数学笔记', cover: 'mint', createdAt: now - 86400_000 * 6 },
      { id: 'nb_arch', name: '产品架构思考', cover: 'sky', createdAt: now - 86400_000 * 5 },
      { id: 'nb_paper', name: '论文研读', cover: 'violet', createdAt: now - 86400_000 * 4 },
      { id: 'nb_read', name: '阅读与摘录', cover: 'amber', createdAt: now - 86400_000 * 3 }
    ],
    folders: [
      { id: 'fld_calc', notebookId: 'nb_math', parentId: '', name: '微积分推导' },
      { id: 'fld_calc_lim', notebookId: 'nb_math', parentId: 'fld_calc', name: '极限与连续' },
      { id: 'fld_calc_diff', notebookId: 'nb_math', parentId: 'fld_calc', name: '中值定理与导数' },
      { id: 'fld_alg', notebookId: 'nb_math', parentId: '', name: '线性代数' },
      { id: 'fld_ux', notebookId: 'nb_arch', parentId: '', name: '交互设计体系' },
      { id: 'fld_ux_prog', notebookId: 'nb_arch', parentId: 'fld_ux', name: '渐进式组件规范' }
    ],
    tags: [
      { id: 'tag_formula', name: '公式手写', color: 'violet' },
      { id: 'tag_key', name: '重点', color: 'rose' },
      { id: 'tag_arch', name: '架构', color: 'sky' },
      { id: 'tag_ai', name: 'AI 论文', color: 'mint' }
    ],
    notes: [
      {
        id: 'note_doc_lagrange',
        kind: 'doc',
        title: '拉格朗日中值定理与泰勒展开推导',
        notebookId: 'nb_math',
        folderId: 'fld_calc_diff',
        tagIds: ['tag_formula', 'tag_key'],
        starred: true,
        pinned: true,
        trashed: false,
        themeId: 'default-fresh',
        paperId: 'ruled-7mm',
        createdAt: now - 86400_000 * 2,
        updatedAt: now - 300_000,
        docDoc: {
          strokes: [
            {
              id: 'doc_hl_seed_1',
              tool: 'highlighter',
              color: '#F59E0B',
              width: 4.5,
              opacity: 0.36,
              points: demoPoints([[42, 52], [140, 51], [248, 52], [362, 51], [448, 52]])
            }
          ],
          blocks: [
            {
              id: 'b_h1',
              type: 'heading',
              level: 1,
              text: '拉格朗日中值定理与泰勒展开推导'
            },
            {
              id: 'b_call1',
              type: 'callout',
              kind: 'tip',
              title: '核心直观与关联笔记',
              text: '在闭区间 $[a,b]$ 连续、开区间 $(a,b)$ 可导时，割线斜率等于切线斜率。完整讲义见 [[微积分精讲 PDF 学习集（示例讲义）]] 与 [[高数 · 广义积分推导页]]。'
            },
            {
              id: 'b_math1',
              type: 'math',
              latex: '\\frac{f(b)-f(a)}{b-a} = f\'(\\xi), \\qquad \\xi \\in (a, b)',
              caption: '公式 (1)：点击数字直接改值，或点「公式编辑」原地唤出公式条'
            },
            {
              id: 'b_p1',
              type: 'paragraph',
              text: '构造辅助函数 $\\varphi(x) = f(x) - f(a) - \\frac{f(b)-f(a)}{b-a}(x-a)$，令 $\\varphi(a)=\\varphi(b)=0$ 并应用 Rolle 定理即可证明存在 $\\xi \\in (a,b)$ 使得 $f\'(\\xi) = \\frac{f(b)-f(a)}{b-a}$。输入 `/` 可随时插入公式、手写演算区、表格、图形画板。'
            },
            {
              id: 'b_ink1',
              type: 'ink',
              height: 156,
              hint: '内嵌手写演算块：直接书写数学式，点右上角「✨ 识别手写转公式」调用本地模型转 LaTeX',
              recognizedLatex: 'e^x = 1 + x + \\frac{x^2}{2!} + \\frac{x^3}{3!} + o(x^3)',
              strokes: [
                {
                  id: 'b_ink_s1',
                  tool: 'fountain',
                  color: '#245BDB',
                  width: 3,
                  points: demoPoints([
                    [62, 74, 0.5], [76, 62, 0.7], [60, 58, 0.6], [56, 76, 0.7], [78, 78, 0.5]
                  ])
                },
                {
                  id: 'b_ink_s2',
                  tool: 'fountain',
                  color: '#245BDB',
                  width: 2.6,
                  points: demoPoints([[84, 52, 0.6], [98, 42, 0.7]])
                },
                {
                  id: 'b_ink_s3',
                  tool: 'fountain',
                  color: '#245BDB',
                  width: 2.6,
                  points: demoPoints([[84, 42, 0.6], [98, 52, 0.7]])
                },
                {
                  id: 'b_ink_s4',
                  tool: 'fountain',
                  color: '#17191E',
                  width: 2.8,
                  points: demoPoints([[116, 64, 0.6], [142, 64, 0.6]])
                },
                {
                  id: 'b_ink_s5',
                  tool: 'fountain',
                  color: '#17191E',
                  width: 2.8,
                  points: demoPoints([[116, 74, 0.6], [142, 74, 0.6]])
                },
                {
                  id: 'b_ink_s6',
                  tool: 'fountain',
                  color: '#1CA872',
                  width: 2.8,
                  points: demoPoints([[168, 54, 0.5], [168, 84, 0.7]])
                },
                {
                  id: 'b_ink_s7',
                  tool: 'fountain',
                  color: '#1CA872',
                  width: 2.8,
                  points: demoPoints([[190, 69, 0.6], [212, 69, 0.6]])
                },
                {
                  id: 'b_ink_s8',
                  tool: 'fountain',
                  color: '#1CA872',
                  width: 2.8,
                  points: demoPoints([[201, 58, 0.6], [201, 80, 0.6]])
                },
                {
                  id: 'b_ink_s9',
                  tool: 'fountain',
                  color: '#E59917',
                  width: 3,
                  points: demoPoints([[230, 58, 0.6], [250, 82, 0.7]])
                },
                {
                  id: 'b_ink_s10',
                  tool: 'fountain',
                  color: '#E59917',
                  width: 3,
                  points: demoPoints([[250, 58, 0.6], [230, 82, 0.7]])
                }
              ]
            },
            {
              id: 'b_tbl1',
              type: 'table',
              header: ['展开函数', 'Taylor 展开前缀', 'Peano 余项', '收敛半径'],
              rows: [
                ['$e^x$', '$1 + x + \\frac{x^2}{2!} + \\frac{x^3}{3!}$', '$o(x^n)$', '$R = +\\infty$'],
                ['$\\sin x$', '$x - \\frac{x^3}{3!} + \\frac{x^5}{5!}$', '$o(x^{2n+1})$', '$R = +\\infty$'],
                ['$\\ln(1+x)$', '$x - \\frac{x^2}{2} + \\frac{x^3}{3}$', '$o(x^n)$', '$(-1, 1]$']
              ]
            },
            {
              id: 'b_canvas1',
              type: 'canvas',
              height: 136,
              shapes: [DEMO_SHAPE_TRIANGLE, DEMO_SHAPE_NEXT],
              caption: '内嵌定理演绎图形画板：可插入 96 款标准学术矢量图形'
            },
            {
              id: 'b_todo1',
              type: 'todo',
              items: [
                { id: 'td1', text: '推导柯西中值定理与洛必达法则收敛条件', checked: true },
                { id: 'td2', text: '用 AI 公式识别测试高斯积分 \\int_{-\\infty}^{+\\infty} e^{-x^2}dx = \\sqrt{\\pi}', checked: false }
              ]
            }
          ]
        }
      },
      {
        id: 'note_study_calculus',
        kind: 'study',
        title: '微积分精讲 PDF 学习集（示例讲义）',
        notebookId: 'nb_math',
        folderId: 'fld_calc',
        tagIds: ['tag_key', 'tag_formula'],
        starred: true,
        pinned: true,
        trashed: false,
        themeId: 'academic',
        paperId: 'ruled-7mm',
        createdAt: now - 86400_000 * 3,
        updatedAt: now - 450_000,
        studyDoc: {
          pdfName: '微积分核心定理精讲讲义.pdf',
          isSamplePdf: true,
          totalPages: 3,
          activePage: 1,
          scale: 1.15,
          highlights: [
            {
              id: 'hl_1',
              page: 1,
              quote: 'Lagrange Mean Value Theorem: f(b) - f(a) = f\'(xi)(b - a)',
              nodeId: 'st_c1',
              color: 'sky',
              createdAt: now - 1000_000
            }
          ]
        },
        mapDoc: {
          layout: 'logic-right',
          nodes: [
            {
              id: 'root',
              parentId: null,
              title: '微积分核心定理体系',
              formula: '\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}=f\'(x)',
              x: 36,
              y: 235,
              color: 'sky',
              flashcard: true
            },
            {
              id: 'st_c1',
              parentId: 'root',
              title: '拉格朗日中值定理',
              formula: '\\frac{f(b)-f(a)}{b-a}=f\'(\\xi)',
              pdfPage: 1,
              pdfQuote: 'Mean Value Theorem connects global chord slope with tangent derivative.',
              priority: 1,
              progress: 100,
              flashcard: true,
              x: 410,
              y: 86,
              color: 'sky'
            },
            {
              id: 'st_c2',
              parentId: 'root',
              title: '牛顿-莱布尼茨公式',
              formula: '\\int_a^b f(x)\\,dx = F(b) - F(a)',
              pdfPage: 2,
              pdfQuote: 'Fundamental Theorem of Calculus bridges antiderivatives and definite area.',
              priority: 1,
              progress: 75,
              flashcard: true,
              x: 410,
              y: 235,
              color: 'mint'
            },
            {
              id: 'st_c3',
              parentId: 'root',
              title: '高斯积分与误差函数',
              formula: '\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
              pdfPage: 3,
              pdfQuote: 'Evaluated via polar coordinates squaring trick I^2 = pi.',
              priority: 2,
              progress: 50,
              flashcard: true,
              x: 410,
              y: 386,
              color: 'violet'
            }
          ],
          relations: [{ id: 'srel_1', fromId: 'st_c1', toId: 'st_c2', label: '微分与积分对偶', arrow: 'to' }],
          frames: [],
          strokes: []
        }
      },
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
          layout: 'logic-right',
          nodes: [
            { id: 'root', parentId: null, title: '用户体验重构脑暴', x: 80, y: 240, color: 'sky' },
            { id: 'c1', parentId: 'root', title: '首页书房化升级', edgeLabel: '核心切入', x: 350, y: 120, color: 'sky' },
            { id: 'c1_1', parentId: 'c1', title: '左树导航右纯内容', x: 620, y: 80, color: 'sky' },
            { id: 'c1_2', parentId: 'c1', title: '缩略卡片与渐进菜单', x: 620, y: 150, color: 'sky' },
            { id: 'c2', parentId: 'root', title: '导图交互减负', edgeLabel: '渐进表达', x: 350, y: 256, color: 'mint' },
            { id: 'c2_1', parentId: 'c2', title: '居中主工具岛统一入口', x: 620, y: 224, color: 'mint' },
            { id: 'c2_2', parentId: 'c2', title: '按需展开手写与几何面板', x: 620, y: 292, color: 'mint' },
            { id: 'c3', parentId: 'root', title: '手写与公式融合', x: 350, y: 386, color: 'amber', collapsed: true },
            { id: 'c3_1', parentId: 'c3', title: '原地内联数学排版', x: 620, y: 360, color: 'amber' },
            { id: 'c3_2', parentId: 'c3', title: '压感笔触自适应拟合', x: 620, y: 416, color: 'amber' },
            { id: 'c3_3', parentId: 'c3', title: '立体几何三轴拖拽', x: 620, y: 472, color: 'amber' }
          ],
          relations: [{ id: 'rel_1', fromId: 'c1', toId: 'c3', label: '视觉一致', arrow: 'to' }],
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
              formulas: [
                {
                  id: 'ink_fm_1',
                  latex: '\\int_1^{+\\infty} \\frac{1}{x^p}\\,dx = \\frac{1}{p-1}',
                  x: 470,
                  y: 84,
                  fontSize: 19,
                  color: '#245BDB'
                }
              ],
              texts: [
                {
                  id: 'tx_1',
                  x: 150,
                  y: 66,
                  text: '广义积分收敛判别：',
                  latex: '\\int_1^{+\\infty} \\frac{1}{x^p}\\,dx \\quad (p > 1)',
                  color: '#245BDB',
                  fontSize: 18
                }
              ],
              masks: [
                {
                  id: 'msk_1',
                  x: 148,
                  y: 230,
                  w: 220,
                  h: 34,
                  color: '#F59E0B',
                  revealed: false
                }
              ],
              strokes: [
                {
                  id: 'st_hl1',
                  tool: 'highlighter',
                  color: '#F59E0B',
                  width: 4.5,
                  opacity: 0.36,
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
          layout: 'logic-right',
          nodes: [
            { id: 'root', parentId: null, title: 'Transformer 架构', x: 80, y: 220, color: 'mint', shape: 'pill' },
            {
              id: 'a1',
              parentId: 'root',
              title: 'Scaled Dot-Product',
              formula: '\\operatorname{Attention}(Q,K,V)=\\operatorname{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V',
              x: 360,
              y: 130,
              color: 'mint',
              shape: 'pill',
              flashcard: true
            },
            { id: 'a2', parentId: 'root', title: 'Multi-Head 注意力', x: 360, y: 280, color: 'sky', shape: 'pill', flashcard: true },
            { id: 'a2_1', parentId: 'a2', title: '并行投影子空间', x: 640, y: 280, color: 'sky', shape: 'pill' }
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
          layout: 'mind-bi',
          nodes: [
            { id: 'root', parentId: null, title: '思考，快与慢', x: 400, y: 220, color: 'amber' },
            { id: 't1', parentId: 'root', title: '系统 1 · 直觉快思考', x: 140, y: 180, color: 'amber', shape: 'underline' },
            { id: 't2', parentId: 'root', title: '系统 2 · 理性慢推理', x: 660, y: 180, color: 'rose', shape: 'underline' }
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
      sidebarOpen: true,
      aiVision: {
        enabled: false,
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-4o-mini'
      }
    }
  };
}
