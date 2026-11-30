import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckSquare,
  Code,
  DownloadSimple,
  Eraser,
  FileText,
  Function as FunctionIcon,
  Image as ImageIcon,
  Lightbulb,
  LinkSimple,
  ListBullets,
  MagicWand,
  Minus,
  Moon,
  PenNib,
  Plus,
  Quotes,
  Shapes,
  SidebarSimple,
  Sun,
  Table,
  TextHOne,
  Trash,
  UploadSimple
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  Appearance,
  DocBlock,
  DocBlockType,
  InkShapeItem,
  InkStroke,
  NoteItem,
  PaperCatalogItem,
  ShapeCatalogItem,
  StrokeTool
} from '../types';
import { uid } from '../store/storage';
import { docBlocksToMarkdown, markdownToDocBlocks } from '../store/seed';
import { MathView, RichInlineText } from '../formula/MathView';
import { HANDWRITE_FORMULA_PRESETS, recognizeStrokesFormula } from '../formula/formulaOcr';
import { drawInkStroke } from '../ink/strokeRenderer';

interface NoteBlockEditorProps {
  note: NoteItem;
  allNotes: NoteItem[];
  appearance: Appearance;
  papers: PaperCatalogItem[];
  shapesCatalog: ShapeCatalogItem[];
  aiVision?: AiVisionPrefs;
  onUpdateNote: (updater: (prev: NoteItem) => NoteItem) => void;
  onBack: () => void;
  onToggleAppearance: () => void;
  onOpenFormulaStudio: (opts: { initialLatex: string; initialTab?: 'symbols' | 'handwrite'; onApply: (latex: string) => void }) => void;
  onOpenOrCreateWikiNote: (title: string) => void;
  onExportMarkdown: (filename: string, text: string) => void;
}

interface SlashCommandItem {
  type: DocBlockType;
  label: string;
  desc: string;
  keywords: string;
  icon: React.ReactNode;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { type: 'paragraph', label: '正文段落', desc: '支持 $公式$ 与 [[双链]]', keywords: 'text p paragraph 正文', icon: <FileText size={15} /> },
  { type: 'heading', label: '大标题 H1', desc: '文档章节主标题', keywords: 'h1 heading 标题', icon: <TextHOne size={15} /> },
  { type: 'math', label: 'KaTeX 独立公式块', desc: '居中渲染或手写识别生成', keywords: 'math latex formula 公式', icon: <FunctionIcon size={15} /> },
  { type: 'ink', label: '手写演算 / 识图块', desc: '原生压感墨迹并转 LaTeX', keywords: 'ink handwrite draw 手写', icon: <PenNib size={15} /> },
  { type: 'todo', label: '待办清单 To-do', desc: '带复选框的任务列表', keywords: 'todo check task 待办', icon: <CheckSquare size={15} /> },
  { type: 'list', label: '项目列表 Bullet', desc: '无序/有序条目列举', keywords: 'list ul ol 列表', icon: <ListBullets size={15} /> },
  { type: 'table', label: '可编辑表格', desc: '支持行内 $LaTeX$ 矩阵对比', keywords: 'table grid 表格', icon: <Table size={15} /> },
  { type: 'callout', label: '高亮提示框 Callout', desc: '定义、定理或警示高亮卡片', keywords: 'callout tip warn 提示', icon: <Lightbulb size={15} /> },
  { type: 'quote', label: '引文 Quote', desc: '文献原句或名言摘录', keywords: 'quote 引用', icon: <Quotes size={15} /> },
  { type: 'code', label: '代码块 Code', desc: '等宽代码编辑片段', keywords: 'code snippet 代码', icon: <Code size={15} /> },
  { type: 'canvas', label: '标准矢量图形画板', desc: '插入 96 款学科矢量图形', keywords: 'canvas shape diagram 图形', icon: <Shapes size={15} /> },
  { type: 'image', label: '插图 Image', desc: '上传本地截图或图表', keywords: 'image photo 图片', icon: <ImageIcon size={15} /> },
  { type: 'divider', label: '分割线 Divider', desc: '分隔逻辑区块', keywords: 'divider hr 分割', icon: <Minus size={15} /> }
];

function createEmptyBlock(type: DocBlockType): DocBlock {
  const id = uid('blk');
  switch (type) {
    case 'heading':
      return { id, type: 'heading', level: 2, text: '新章节标题' };
    case 'math':
      return { id, type: 'math', latex: '\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)', caption: '' };
    case 'ink':
      return {
        id,
        type: 'ink',
        height: 156,
        hint: '手写推导草稿区（写完点右上角「识别手写转公式」）',
        strokes: []
      };
    case 'todo':
      return { id, type: 'todo', items: [{ id: uid('td'), text: '待办事项', checked: false }] };
    case 'list':
      return { id, type: 'list', style: 'bullet', items: ['要点 1'] };
    case 'table':
      return {
        id,
        type: 'table',
        header: ['概念', '表达式', '说明'],
        rows: [
          ['例 1', '$f\'(x)$', '一阶导数'],
          ['例 2', '$\\nabla f$', '梯度向量']
        ]
      };
    case 'callout':
      return { id, type: 'callout', kind: 'tip', title: '核心要点', text: '在此输入定义、结论或避坑提示...' };
    case 'quote':
      return { id, type: 'quote', text: '输入引用内容...', source: '' };
    case 'code':
      return { id, type: 'code', language: 'python', code: 'def integral_approx(f, a, b, n=100):\n    dx = (b - a) / n\n    return sum(f(a + i * dx) * dx for i in range(n))' };
    case 'canvas':
      return { id, type: 'canvas', height: 150, shapes: [], caption: '图形画板：点击右上角加入图形库元件' };
    case 'image':
      return { id, type: 'image', src: '', caption: '' };
    case 'divider':
      return { id, type: 'divider' };
    default:
      return { id, type: 'paragraph', text: '' };
  }
}

const INLINE_INKS: Array<{ hex: string; name: string }> = [
  { hex: '#1C1B19', name: '松烟黑' },
  { hex: '#2351C6', name: '群青蓝' },
  { hex: '#D63E49', name: '朱砂红' },
  { hex: '#1D9A6C', name: '竹青绿' }
];

/** 块级内嵌压感手写草稿画布（接入 perfect-freehand 笔锋引擎） */
const InlineInkPad: React.FC<{
  block: Extract<DocBlock, { type: 'ink' }>;
  appearance: Appearance;
  aiVision?: AiVisionPrefs;
  onChange: (next: Extract<DocBlock, { type: 'ink' }>) => void;
  onInsertMathBlock: (latex: string) => void;
}> = ({ block, appearance, aiVision, onChange, onInsertMathBlock }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<InkStroke | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [nib, setNib] = useState<StrokeTool>('fountain');
  const [inkHex, setInkHex] = useState(appearance === 'dark' ? '#EDF0F5' : '#1C1B19');

  const drawPad = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 680;
    const h = block.height || 156;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = appearance === 'dark' ? '#1c2028' : '#faf8f3';
    ctx.fillRect(0, 0, w, h);

    // 方格辅助线
    ctx.strokeStyle = appearance === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(23,25,30,0.05)';
    ctx.lineWidth = 1;
    for (let x = 28; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 28; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const strokesToDraw = drawingRef.current ? [...block.strokes, drawingRef.current] : block.strokes;
    for (const s of strokesToDraw) {
      const displayColor =
        appearance === 'dark' && (s.color === '#17191E' || s.color === '#111111' || s.color === '#1C1B19')
          ? '#edf0f5'
          : s.color;
      drawInkStroke(ctx, displayColor === s.color ? s : { ...s, color: displayColor });
    }
    ctx.restore();
  }, [block.strokes, block.height, appearance]);

  useEffect(() => {
    drawPad();
  }, [drawPad]);

  const toPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure > 0 ? e.pressure : 0.6 };
  };

  const handleOcr = async () => {
    setBusy(true);
    setMsg('正在加载识别模型...');
    try {
      const res = await recognizeStrokesFormula(block.strokes, aiVision, (p) => setMsg(p.message));
      onChange({ ...block, recognizedLatex: res.latex });
      setMsg(`识别完成 (${res.elapsedMs}ms)`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="doc-ink-card">
      <div className="doc-ink-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span>{block.hint ?? '内嵌压感手写板'}</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {(
              [
                ['fountain', '钢笔'],
                ['brush', '毛笔'],
                ['highlighter', '荧光']
              ] as Array<[StrokeTool, string]>
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                className={`pill-tab ${nib === t ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '2px 7px' }}
                onClick={() => setNib(t)}
              >
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {INLINE_INKS.map((ink) => {
              const actual = appearance === 'dark' && ink.hex === '#1C1B19' ? '#EDF0F5' : ink.hex;
              return (
                <button
                  key={ink.hex}
                  type="button"
                  className={`inkwell-dot small ${inkHex === actual ? 'active' : ''}`}
                  style={{ width: 14, height: 14, background: actual }}
                  title={ink.name}
                  onClick={() => setInkHex(actual)}
                />
              );
            })}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="pill-tab"
            style={{ fontSize: 11.5, padding: '3px 8px' }}
            onClick={() =>
              onChange({
                ...block,
                strokes: HANDWRITE_FORMULA_PRESETS[0].strokes.map((s) => ({ ...s, points: [...s.points] }))
              })
            }
          >
            载入手写样例
          </button>
          <button
            type="button"
            className="pill-tab"
            style={{ fontSize: 11.5, padding: '3px 8px' }}
            onClick={() => onChange({ ...block, strokes: block.strokes.slice(0, -1) })}
            disabled={block.strokes.length === 0 || busy}
          >
            撤销
          </button>
          <button
            type="button"
            className="pill-tab"
            style={{ fontSize: 11.5, padding: '3px 8px' }}
            onClick={() => onChange({ ...block, strokes: [], recognizedLatex: undefined })}
            disabled={block.strokes.length === 0 || busy}
          >
            <Eraser size={12} style={{ marginRight: 3, verticalAlign: '-1px' }} />
            清空
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ height: 27, fontSize: 11.5, padding: '0 10px' }}
            onClick={() => void handleOcr()}
            disabled={busy || block.strokes.length === 0}
          >
            <MagicWand size={12} />
            <span>{busy ? '识别中...' : '识别手写转公式'}</span>
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: block.height || 156, display: 'block', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          if (e.button === 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawingRef.current = {
            id: uid('st'),
            tool: nib,
            color: inkHex,
            width: nib === 'highlighter' ? 14 : nib === 'brush' ? 5.2 : 3.4,
            thinning: nib === 'brush' ? 0.78 : nib === 'fountain' ? 0.62 : 0.1,
            streamline: 0.52,
            opacity: nib === 'highlighter' ? 0.38 : 1,
            points: [toPt(e)]
          };
          drawPad();
        }}
        onPointerMove={(e) => {
          if (!drawingRef.current) return;
          drawingRef.current.points.push(toPt(e));
          drawPad();
        }}
        onPointerUp={() => {
          if (!drawingRef.current) return;
          const s = drawingRef.current;
          drawingRef.current = null;
          onChange({ ...block, strokes: [...block.strokes, s] });
        }}
        onPointerCancel={() => {
          drawingRef.current = null;
          drawPad();
        }}
      />

      {(block.recognizedLatex || msg) && (
        <div
          style={{
            padding: '8px 12px',
            borderTop: '1px solid var(--line-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: 'var(--bg-content)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>{msg || '识别公式：'}</span>
            {block.recognizedLatex && <MathView latex={block.recognizedLatex} />}
          </div>
          {block.recognizedLatex && (
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 26, fontSize: 11.5, padding: '0 10px' }}
              onClick={() => onInsertMathBlock(block.recognizedLatex!)}
            >
              插入为独立公式块
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const NoteBlockEditor: React.FC<NoteBlockEditorProps> = ({
  note,
  allNotes,
  appearance,
  papers,
  shapesCatalog,
  aiVision,
  onUpdateNote,
  onBack,
  onToggleAppearance,
  onOpenFormulaStudio,
  onOpenOrCreateWikiNote,
  onExportMarkdown
}) => {
  const blocks = useMemo<DocBlock[]>(
    () => note.docDoc?.blocks ?? [{ id: uid('blk'), type: 'paragraph', text: '' }],
    [note.docDoc]
  );
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [slashTarget, setSlashTarget] = useState<{ blockId: string; query: string } | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);
  const [shapePickerBlockId, setShapePickerBlockId] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const mdInputRef = useRef<HTMLInputElement>(null);

  const activePaper = useMemo(
    () => papers.find((p) => p.id === note.paperId),
    [papers, note.paperId]
  );

  const headings = useMemo(
    () => blocks.filter((b): b is Extract<DocBlock, { type: 'heading' }> => b.type === 'heading'),
    [blocks]
  );

  // 统计字数与双向链接
  const wordCount = useMemo(() => {
    let chars = note.title.length;
    for (const b of blocks) {
      if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'callout' || b.type === 'quote') {
        chars += b.text.length;
      } else if (b.type === 'list') {
        chars += b.items.join('').length;
      } else if (b.type === 'todo') {
        chars += b.items.map((i) => i.text).join('').length;
      }
    }
    return chars;
  }, [note.title, blocks]);

  const backlinks = useMemo(() => {
    const target = `[[${note.title}]]`;
    return allNotes.filter((other) => {
      if (other.id === note.id || other.trashed) return false;
      const text = JSON.stringify(other.docDoc?.blocks ?? other.mapDoc?.nodes ?? '');
      return text.includes(target);
    });
  }, [allNotes, note.id, note.title]);

  const setBlocks = (updater: (prev: DocBlock[]) => DocBlock[]) => {
    onUpdateNote((prev) => {
      const cur = prev.docDoc?.blocks ?? [];
      return {
        ...prev,
        updatedAt: Date.now(),
        docDoc: { ...prev.docDoc, blocks: updater(cur) }
      };
    });
  };

  const replaceBlock = (id: string, next: DocBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? next : b)));
  };

  const insertBlockAfter = (afterId: string | null, newBlock: DocBlock) => {
    setBlocks((prev) => {
      if (!afterId) return [...prev, newBlock];
      const idx = prev.findIndex((b) => b.id === afterId);
      if (idx === -1) return [...prev, newBlock];
      return [...prev.slice(0, idx + 1), newBlock, ...prev.slice(idx + 1)];
    });
    setFocusedBlockId(newBlock.id);
  };

  const moveBlock = (id: string, dir: -1 | 1) => {
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === id);
      if (idx === -1) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const deleteBlock = (id: string) => {
    setBlocks((prev) => {
      const filtered = prev.filter((b) => b.id !== id);
      return filtered.length ? filtered : [{ id: uid('blk'), type: 'paragraph', text: '' }];
    });
  };

  const filteredSlash = useMemo(() => {
    if (!slashTarget) return [];
    const q = slashTarget.query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.desc.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q)
    );
  }, [slashTarget]);

  const applySlashCommand = (blockId: string, type: DocBlockType) => {
    const replacement = createEmptyBlock(type);
    setBlocks((prev) => prev.map((b) => (b.id === blockId ? replacement : b)));
    setSlashTarget(null);
    setSlashIdx(0);
    setFocusedBlockId(replacement.id);
  };

  const handleParagraphChange = (b: Extract<DocBlock, { type: 'paragraph' }>, val: string) => {
    // Markdown 快捷转换前缀
    if (val === '# ') {
      replaceBlock(b.id, { id: b.id, type: 'heading', level: 1, text: '' });
      return;
    }
    if (val === '## ') {
      replaceBlock(b.id, { id: b.id, type: 'heading', level: 2, text: '' });
      return;
    }
    if (val === '### ') {
      replaceBlock(b.id, { id: b.id, type: 'heading', level: 3, text: '' });
      return;
    }
    if (val === '- [ ] ') {
      replaceBlock(b.id, { id: b.id, type: 'todo', items: [{ id: uid('td'), text: '', checked: false }] });
      return;
    }
    if (val === '- ' || val === '* ') {
      replaceBlock(b.id, { id: b.id, type: 'list', style: 'bullet', items: [''] });
      return;
    }
    if (val === '1. ') {
      replaceBlock(b.id, { id: b.id, type: 'list', style: 'numbered', items: [''] });
      return;
    }
    if (val === '> ') {
      replaceBlock(b.id, { id: b.id, type: 'quote', text: '' });
      return;
    }
    if (val === '---') {
      replaceBlock(b.id, { id: b.id, type: 'divider' });
      return;
    }
    if (val === '$$') {
      replaceBlock(b.id, { id: b.id, type: 'math', latex: '' });
      return;
    }

    replaceBlock(b.id, { ...b, text: val });
    if (val.startsWith('/')) {
      setSlashTarget({ blockId: b.id, query: val.slice(1) });
      setSlashIdx(0);
    } else if (slashTarget?.blockId === b.id) {
      setSlashTarget(null);
    }
  };

  const appendShapeToCanvasBlock = (blockId: string, shape: ShapeCatalogItem) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || b.type !== 'canvas') return b;
        const count = b.shapes.length;
        const item: InkShapeItem = {
          id: uid('shp'),
          shapeId: shape.id,
          name: shape.name,
          viewBox: shape.viewBox,
          paths: shape.paths,
          x: 24 + (count % 4) * 145,
          y: 24 + Math.floor(count / 4) * 90,
          w: shape.defaultSize?.w ? Math.min(126, shape.defaultSize.w) : 112,
          h: shape.defaultSize?.h ? Math.min(76, shape.defaultSize.h) : 68,
          color: '#245BDB',
          label: shape.name
        };
        return { ...b, shapes: [...b.shapes, item] };
      })
    );
    setShapePickerBlockId(null);
  };

  const handleImportMarkdown = async (file: File) => {
    const txt = await file.text();
    const parsed = markdownToDocBlocks(txt);
    onUpdateNote((prev) => ({
      ...prev,
      title: prev.title || file.name.replace(/\.md$/i, ''),
      updatedAt: Date.now(),
      docDoc: { ...prev.docDoc, blocks: parsed }
    }));
  };

  return (
    <div className="doc-workspace doc-editor-root">
      {/* 顶部简洁单排栏 */}
      <div className="doc-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button type="button" className="icon-round-btn" onClick={onBack} title="返回书案">
            <ArrowLeft size={18} />
          </button>
          <button
            type="button"
            className={`icon-round-btn ${tocOpen ? 'active' : ''}`}
            onClick={() => setTocOpen((v) => !v)}
            title="切换章节目录"
          >
            <SidebarSimple size={17} />
          </button>
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 280
            }}
          >
            {note.title || '无标题笔记'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5, padding: '0 11px' }}
            onClick={() =>
              onOpenFormulaStudio({
                initialLatex: '',
                initialTab: 'handwrite',
                onApply: (latex) => {
                  if (latex) {
                    insertBlockAfter(focusedBlockId, { id: uid('blk'), type: 'math', latex });
                  }
                }
              })
            }
          >
            <FunctionIcon size={14} />
            <span>公式 / 手写识别</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5, padding: '0 11px' }}
            onClick={() => insertBlockAfter(focusedBlockId, createEmptyBlock('ink'))}
          >
            <PenNib size={14} />
            <span>+ 手写板</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5, padding: '0 11px' }}
            onClick={() => mdInputRef.current?.click()}
          >
            <UploadSimple size={14} />
            <span>导入 .md</span>
          </button>
          <input
            ref={mdInputRef}
            type="file"
            accept=".md,.markdown,.txt"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleImportMarkdown(f);
            }}
          />
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5, padding: '0 11px' }}
            onClick={() => onExportMarkdown(`${note.title || 'note'}.md`, docBlocksToMarkdown(note.title || '无标题笔记', blocks))}
          >
            <DownloadSimple size={14} />
            <span>导出 .md</span>
          </button>
          <button type="button" className="icon-round-btn" onClick={onToggleAppearance} title="切换素宣 / 松烟主题">
            {appearance === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </div>

      <div className="doc-body-wrap">
        {/* 可折叠左侧文档大纲抽屉 */}
        {tocOpen && (
          <aside className="doc-outline-rail">
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-tertiary)', padding: '2px 6px' }}>
              章节大纲 ({headings.length})
            </div>
            {headings.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '6px' }}>输入 `# ` 创建章节标题，或输入 `/` 插入内容块</div>
            ) : (
              headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`doc-outline-item ${h.level === 2 ? 'lvl2' : h.level === 3 ? 'lvl3' : ''}`}
                  onClick={() => document.getElementById(`docblk_${h.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                >
                  {h.text || '空白标题'}
                </button>
              ))
            )}
          </aside>
        )}

        {/* 中央类纸排版编辑区 */}
        <div
          className="doc-scroll-area"
          style={
            activePaper
              ? {
                  backgroundImage: `url("${appearance === 'dark' ? activePaper.darkUrl : activePaper.lightUrl}")`,
                  backgroundSize: '480px',
                  backgroundRepeat: 'repeat'
                }
              : undefined
          }
        >
          <div className="doc-paper">
            <input
              type="text"
              className="doc-title-input"
              value={note.title}
              placeholder="输入笔记标题..."
              onChange={(e) => {
                const v = e.target.value;
                onUpdateNote((prev) => ({ ...prev, title: v, updatedAt: Date.now() }));
              }}
            />
            <div className="doc-meta-strip">
              <span>共 {blocks.length} 个内容块</span>
              <span>·</span>
              <span>约 {wordCount} 字</span>
              <span>·</span>
              <span>支持 `/ ` 插入、`$LaTeX$` 行内公式、`[[双链]]`、纸张纹理</span>
              <select
                value={note.paperId}
                onChange={(e) => {
                  const pid = e.target.value;
                  onUpdateNote((prev) => ({ ...prev, paperId: pid, updatedAt: Date.now() }));
                }}
                style={{
                  marginLeft: 'auto',
                  borderRadius: 8,
                  border: '1px solid var(--line-subtle)',
                  background: 'var(--bg-paper)',
                  color: 'var(--text-secondary)',
                  fontSize: 11.5,
                  padding: '2px 8px'
                }}
              >
                {papers.map((p) => (
                  <option key={p.id} value={p.id}>
                    底纸：{p.name}
                  </option>
                ))}
              </select>
            </div>

            {blocks.map((block) => {
              const isFocused = focusedBlockId === block.id;
              return (
                <div
                  key={block.id}
                  id={`docblk_${block.id}`}
                  className={`doc-block-row ${isFocused ? 'active' : ''}`}
                >
                  <div className="doc-block-gutter">
                    <button
                      type="button"
                      className="doc-gutter-btn"
                      title="下方插入块"
                      onClick={() => {
                        const p = createEmptyBlock('paragraph');
                        insertBlockAfter(block.id, p);
                        setSlashTarget({ blockId: p.id, query: '' });
                      }}
                    >
                      <Plus size={14} />
                    </button>
                    <button type="button" className="doc-gutter-btn" title="上移" onClick={() => moveBlock(block.id, -1)}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="doc-gutter-btn" title="下移" onClick={() => moveBlock(block.id, 1)}>
                      <ArrowDown size={13} />
                    </button>
                  </div>

                  <div className="doc-block-main" style={{ position: 'relative' }}>
                    {block.type === 'heading' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <select
                          value={block.level}
                          onChange={(e) =>
                            replaceBlock(block.id, { ...block, level: Number(e.target.value) as 1 | 2 | 3 })
                          }
                          style={{
                            border: '1px solid var(--line-subtle)',
                            borderRadius: 6,
                            background: 'var(--bg-pill)',
                            fontSize: 11,
                            color: 'var(--text-secondary)',
                            padding: '2px 4px'
                          }}
                        >
                          <option value={1}>H1</option>
                          <option value={2}>H2</option>
                          <option value={3}>H3</option>
                        </select>
                        <input
                          type="text"
                          className={`doc-heading-input lvl${block.level}`}
                          value={block.text}
                          placeholder="输入标题..."
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(e) => replaceBlock(block.id, { ...block, text: e.target.value })}
                        />
                      </div>
                    )}

                    {block.type === 'paragraph' && (
                      <>
                        {isFocused || !block.text ? (
                          <textarea
                            className="doc-text-area"
                            rows={Math.max(1, Math.ceil((block.text.length + 1) / 56))}
                            value={block.text}
                            placeholder={block.placeholder ?? '输入正文、$行内公式$、[[关联笔记]]，或键入 / 插入富媒体块...'}
                            autoFocus={isFocused}
                            onFocus={() => setFocusedBlockId(block.id)}
                            onBlur={() => {
                              setTimeout(() => {
                                setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                              }, 140);
                            }}
                            onKeyDown={(e) => {
                              if (slashTarget?.blockId === block.id && filteredSlash.length > 0) {
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  setSlashIdx((i) => (i + 1) % filteredSlash.length);
                                  return;
                                }
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  setSlashIdx((i) => (i - 1 + filteredSlash.length) % filteredSlash.length);
                                  return;
                                }
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  applySlashCommand(block.id, filteredSlash[slashIdx].type);
                                  return;
                                }
                                if (e.key === 'Escape') {
                                  setSlashTarget(null);
                                  return;
                                }
                              }
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                insertBlockAfter(block.id, createEmptyBlock('paragraph'));
                              }
                            }}
                            onChange={(e) => handleParagraphChange(block, e.target.value)}
                          />
                        ) : (
                          <div className="doc-rich-preview" onClick={() => setFocusedBlockId(block.id)}>
                            <RichInlineText text={block.text} onWikiLinkClick={onOpenOrCreateWikiNote} />
                          </div>
                        )}

                        {slashTarget?.blockId === block.id && filteredSlash.length > 0 && (
                          <div className="slash-palette" onMouseDown={(e) => e.preventDefault()}>
                            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', padding: '4px 8px' }}>
                              插入内容块（↑↓ 选择，Enter 确认）
                            </div>
                            {filteredSlash.map((cmd, idx) => (
                              <button
                                key={cmd.type}
                                type="button"
                                className={`slash-item ${idx === slashIdx ? 'active' : ''}`}
                                onClick={() => applySlashCommand(block.id, cmd.type)}
                              >
                                {cmd.icon}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600 }}>{cmd.label}</div>
                                  <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{cmd.desc}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {block.type === 'callout' && (
                      <div className={`doc-callout ${block.kind}`}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <input
                            type="text"
                            value={block.title}
                            onFocus={() => setFocusedBlockId(block.id)}
                            onChange={(e) => replaceBlock(block.id, { ...block, title: e.target.value })}
                            style={{
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              fontWeight: 700,
                              fontSize: 14,
                              color: 'var(--text-primary)',
                              flex: 1
                            }}
                          />
                          <select
                            value={block.kind}
                            onChange={(e) =>
                              replaceBlock(block.id, { ...block, kind: e.target.value as 'tip' | 'info' | 'warn' })
                            }
                            style={{
                              borderRadius: 6,
                              border: '1px solid var(--line-subtle)',
                              background: 'var(--bg-content)',
                              fontSize: 11,
                              color: 'var(--text-secondary)'
                            }}
                          >
                            <option value="tip">技巧/结论</option>
                            <option value="info">定义/信息</option>
                            <option value="warn">易错/警示</option>
                          </select>
                        </div>
                        {isFocused ? (
                          <textarea
                            className="doc-text-area"
                            rows={2}
                            value={block.text}
                            onBlur={() => setTimeout(() => setFocusedBlockId(null), 140)}
                            onChange={(e) => replaceBlock(block.id, { ...block, text: e.target.value })}
                          />
                        ) : (
                          <div className="doc-rich-preview" onClick={() => setFocusedBlockId(block.id)}>
                            <RichInlineText text={block.text} onWikiLinkClick={onOpenOrCreateWikiNote} />
                          </div>
                        )}
                      </div>
                    )}

                    {block.type === 'quote' && (
                      <div className="doc-quote-box">
                        <textarea
                          className="doc-text-area"
                          rows={2}
                          value={block.text}
                          placeholder="输入文献引文..."
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(e) => replaceBlock(block.id, { ...block, text: e.target.value })}
                        />
                        <input
                          type="text"
                          value={block.source ?? ''}
                          placeholder="出处（选填）"
                          onChange={(e) => replaceBlock(block.id, { ...block, source: e.target.value })}
                          style={{
                            border: 'none',
                            outline: 'none',
                            background: 'transparent',
                            fontSize: 12,
                            color: 'var(--text-tertiary)',
                            width: '100%'
                          }}
                        />
                      </div>
                    )}

                    {block.type === 'todo' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {block.items.map((it, idx) => (
                          <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="checkbox"
                              checked={it.checked}
                              onChange={(e) => {
                                const nextItems = block.items.map((x) =>
                                  x.id === it.id ? { ...x, checked: e.target.checked } : x
                                );
                                replaceBlock(block.id, { ...block, items: nextItems });
                              }}
                            />
                            <input
                              type="text"
                              value={it.text}
                              placeholder="待办任务..."
                              onChange={(e) => {
                                const nextItems = block.items.map((x) =>
                                  x.id === it.id ? { ...x, text: e.target.value } : x
                                );
                                replaceBlock(block.id, { ...block, items: nextItems });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const nextItems = [...block.items];
                                  nextItems.splice(idx + 1, 0, { id: uid('td'), text: '', checked: false });
                                  replaceBlock(block.id, { ...block, items: nextItems });
                                }
                              }}
                              style={{
                                flex: 1,
                                border: 'none',
                                outline: 'none',
                                background: 'transparent',
                                fontSize: 14.5,
                                color: it.checked ? 'var(--text-tertiary)' : 'var(--text-primary)',
                                textDecoration: it.checked ? 'line-through' : 'none'
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {block.type === 'list' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {block.items.map((it, idx) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: 'var(--text-tertiary)', fontSize: 13, minWidth: 16 }}>
                              {block.style === 'numbered' ? `${idx + 1}.` : '•'}
                            </span>
                            <input
                              type="text"
                              value={it}
                              placeholder="列表条目..."
                              onChange={(e) => {
                                const nextItems = [...block.items];
                                nextItems[idx] = e.target.value;
                                replaceBlock(block.id, { ...block, items: nextItems });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const nextItems = [...block.items];
                                  nextItems.splice(idx + 1, 0, '');
                                  replaceBlock(block.id, { ...block, items: nextItems });
                                }
                              }}
                              style={{
                                flex: 1,
                                border: 'none',
                                outline: 'none',
                                background: 'transparent',
                                fontSize: 14.5,
                                color: 'var(--text-primary)'
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {block.type === 'code' && (
                      <div className="doc-code-box">
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <input
                            type="text"
                            value={block.language}
                            onChange={(e) => replaceBlock(block.id, { ...block, language: e.target.value })}
                            style={{
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: 'var(--text-tertiary)',
                              width: 120
                            }}
                          />
                        </div>
                        <textarea
                          className="doc-code-textarea"
                          rows={Math.max(2, block.code.split('\n').length)}
                          value={block.code}
                          onChange={(e) => replaceBlock(block.id, { ...block, code: e.target.value })}
                        />
                      </div>
                    )}

                    {block.type === 'table' && (
                      <div className="doc-table-wrap">
                        <table className="doc-table">
                          <thead>
                            <tr>
                              {block.header.map((h, ci) => (
                                <th key={ci}>
                                  <input
                                    type="text"
                                    value={h}
                                    onChange={(e) => {
                                      const nextHeader = [...block.header];
                                      nextHeader[ci] = e.target.value;
                                      replaceBlock(block.id, { ...block, header: nextHeader });
                                    }}
                                    style={{
                                      width: '100%',
                                      border: 'none',
                                      outline: 'none',
                                      background: 'transparent',
                                      fontWeight: 700,
                                      color: 'var(--text-primary)'
                                    }}
                                  />
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.map((row, ri) => (
                              <tr key={ri}>
                                {block.header.map((_, ci) => {
                                  const cellVal = row[ci] ?? '';
                                  const cellEditing = focusedBlockId === `${block.id}_${ri}_${ci}`;
                                  return (
                                    <td key={ci} onClick={() => setFocusedBlockId(`${block.id}_${ri}_${ci}`)}>
                                      {cellEditing || !cellVal.includes('$') ? (
                                        <input
                                          type="text"
                                          value={cellVal}
                                          onFocus={() => setFocusedBlockId(`${block.id}_${ri}_${ci}`)}
                                          onBlur={() => setFocusedBlockId(null)}
                                          onChange={(e) => {
                                            const nextRows = block.rows.map((r, rIdx) =>
                                              rIdx === ri
                                                ? block.header.map((__, cIdx) => (cIdx === ci ? e.target.value : r[cIdx] ?? ''))
                                                : r
                                            );
                                            replaceBlock(block.id, { ...block, rows: nextRows });
                                          }}
                                          style={{
                                            width: '100%',
                                            border: 'none',
                                            outline: 'none',
                                            background: 'transparent',
                                            color: 'var(--text-primary)',
                                            fontSize: 13
                                          }}
                                        />
                                      ) : (
                                        <RichInlineText text={cellVal} onWikiLinkClick={onOpenOrCreateWikiNote} />
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div style={{ display: 'flex', gap: 6, padding: '6px 10px', borderTop: '1px solid var(--line-subtle)' }}>
                          <button
                            type="button"
                            className="pill-tab"
                            style={{ fontSize: 11, padding: '2px 8px' }}
                            onClick={() =>
                              replaceBlock(block.id, {
                                ...block,
                                rows: [...block.rows, block.header.map(() => '')]
                              })
                            }
                          >
                            + 行
                          </button>
                          <button
                            type="button"
                            className="pill-tab"
                            style={{ fontSize: 11, padding: '2px 8px' }}
                            onClick={() =>
                              replaceBlock(block.id, {
                                ...block,
                                header: [...block.header, `列 ${block.header.length + 1}`],
                                rows: block.rows.map((r) => [...r, ''])
                              })
                            }
                          >
                            + 列
                          </button>
                        </div>
                      </div>
                    )}

                    {block.type === 'math' && (
                      <div className="doc-math-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-tertiary)' }}>
                            KaTeX 数学公式块
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onClick={() =>
                                onOpenFormulaStudio({
                                  initialLatex: block.latex,
                                  initialTab: 'symbols',
                                  onApply: (latex) => replaceBlock(block.id, { ...block, latex })
                                })
                              }
                            >
                              符号盘编辑
                            </button>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onClick={() =>
                                onOpenFormulaStudio({
                                  initialLatex: block.latex,
                                  initialTab: 'handwrite',
                                  onApply: (latex) => replaceBlock(block.id, { ...block, latex })
                                })
                              }
                            >
                              <MagicWand size={11} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                              手写识别覆盖
                            </button>
                          </div>
                        </div>
                        <div
                          style={{ cursor: 'pointer', padding: '6px 4px' }}
                          onClick={() =>
                            onOpenFormulaStudio({
                              initialLatex: block.latex,
                              initialTab: 'symbols',
                              onApply: (latex) => replaceBlock(block.id, { ...block, latex })
                            })
                          }
                        >
                          <MathView latex={block.latex} displayMode />
                        </div>
                        {block.caption !== undefined && (
                          <input
                            type="text"
                            value={block.caption ?? ''}
                            placeholder="公式注释（选填）"
                            onChange={(e) => replaceBlock(block.id, { ...block, caption: e.target.value })}
                            style={{
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              textAlign: 'center',
                              fontSize: 12,
                              color: 'var(--text-tertiary)'
                            }}
                          />
                        )}
                      </div>
                    )}

                    {block.type === 'ink' && (
                      <InlineInkPad
                        block={block}
                        appearance={appearance}
                        aiVision={aiVision}
                        onChange={(nextInk) => replaceBlock(block.id, nextInk)}
                        onInsertMathBlock={(latex) =>
                          insertBlockAfter(block.id, { id: uid('blk'), type: 'math', latex, caption: '由手写演算区自动识别生成' })
                        }
                      />
                    )}

                    {block.type === 'canvas' && (
                      <div className="doc-canvas-card">
                        <div className="doc-ink-head">
                          <span>{block.caption ?? '矢量图形示意图板'}</span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onClick={() =>
                                setShapePickerBlockId((cur) => (cur === block.id ? null : block.id))
                              }
                            >
                              <Shapes size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                              插入图形库元件 ({shapesCatalog.length})
                            </button>
                            {block.shapes.length > 0 && (
                              <button
                                type="button"
                                className="pill-tab"
                                style={{ fontSize: 11.5, padding: '3px 9px' }}
                                onClick={() => replaceBlock(block.id, { ...block, shapes: [] })}
                              >
                                清空图形
                              </button>
                            )}
                          </div>
                        </div>

                        {shapePickerBlockId === block.id && (
                          <div
                            style={{
                              padding: 10,
                              borderBottom: '1px solid var(--line-subtle)',
                              background: 'var(--bg-content)',
                              maxHeight: 200,
                              overflowY: 'auto'
                            }}
                          >
                            <div className="shapes-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))' }}>
                              {shapesCatalog.slice(0, 24).map((shp) => (
                                <button
                                  key={shp.id}
                                  type="button"
                                  className="shape-tile"
                                  onClick={() => appendShapeToCanvasBlock(block.id, shp)}
                                >
                                  <svg width={36} height={28} viewBox={shp.viewBox}>
                                    {shp.paths.map((p, i) => (
                                      <path
                                        key={i}
                                        d={p.d}
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={2}
                                      />
                                    ))}
                                  </svg>
                                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                                    {shp.name}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <svg
                          width="100%"
                          height={block.height || 140}
                          viewBox={`0 0 680 ${block.height || 140}`}
                          style={{ display: 'block' }}
                        >
                          {block.shapes.map((shp) => (
                            <g key={shp.id} transform={`translate(${shp.x}, ${shp.y})`}>
                              <svg width={shp.w} height={shp.h} viewBox={shp.viewBox}>
                                {shp.paths.map((p, i) => (
                                  <path
                                    key={i}
                                    d={p.d}
                                    fill="rgba(36, 91, 219, 0.08)"
                                    stroke={shp.color}
                                    strokeWidth={2}
                                  />
                                ))}
                              </svg>
                              {shp.label && (
                                <text
                                  x={shp.w / 2}
                                  y={shp.h / 2 + 4}
                                  textAnchor="middle"
                                  fontSize={12}
                                  fontWeight={600}
                                  fill={appearance === 'dark' ? '#edf0f5' : '#17191E'}
                                >
                                  {shp.label}
                                </text>
                              )}
                            </g>
                          ))}
                        </svg>
                      </div>
                    )}

                    {block.type === 'image' && (
                      <div className="doc-math-card" style={{ alignItems: 'center' }}>
                        {block.src ? (
                          <img
                            src={block.src}
                            alt={block.caption ?? '插图'}
                            style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 10 }}
                          />
                        ) : (
                          <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                            <UploadSimple size={14} />
                            <span>选择本地图片插入文档</span>
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    replaceBlock(block.id, { ...block, src: reader.result });
                                  }
                                };
                                reader.readAsDataURL(f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    )}

                    {block.type === 'divider' && (
                      <div style={{ padding: '10px 0' }}>
                        <div style={{ height: 1, background: 'var(--line-strong)' }} />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="doc-gutter-btn"
                    title="删除该块"
                    style={{ opacity: 0.45, marginTop: 4 }}
                    onClick={() => deleteBlock(block.id)}
                  >
                    <Trash size={13} />
                  </button>
                </div>
              );
            })}

            {/* 反向链接与知识网络汇总 */}
            <div className="doc-backlinks-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                <LinkSimple size={14} />
                <span>引用此笔记的关联文档（反向链接 {backlinks.length}）</span>
              </div>
              {backlinks.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                  在任意笔记中键入 <code style={{ fontFamily: 'monospace' }}>[[{note.title || '标题'}]]</code> 即可建立双向知识链接。
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {backlinks.map((bl) => (
                    <button
                      key={bl.id}
                      type="button"
                      className="wiki-link-pill"
                      onClick={() => onOpenOrCreateWikiNote(bl.title)}
                    >
                      {bl.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
