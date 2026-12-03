import React, { lazy, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowsOutCardinal,
  CaretDown,
  CaretRight,
  ChartBar,
  CheckSquare,
  Code,
  Columns,
  DotsSixVertical,
  DownloadSimple,
  Eraser,
  FileText,
  Function as FunctionIcon,
  Image as ImageIcon,
  Lightbulb,
  LinkSimple,
  ListBullets,
  MagicWand,
  Microphone,
  Minus,
  PenNib,
  Plus,
  Quotes,
  Shapes,
  SidebarSimple,
  Sparkle,
  Table,
  TextHOne,
  Trash,
  UploadSimple,
  VideoCamera
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  Appearance,
  BrushSettings,
  CanvasMediaItem,
  DocBlock,
  DocBlockType,
  FormulaWidgetItem,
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
import { drawInkStroke, hitTestStroke } from '../ink/strokeRenderer';
import { paperBackgroundStyle } from '../store/paperStyle';
import { useDismiss } from '../hooks/useDismiss';
import { pointerTool } from '../ink/pointerTool';
import { PenCaseDock } from '../ink/PenCaseDock';
import { MediaInsertResult, MediaModalMode } from '../components/MediaInsertModal';
import { mediaDrop } from '../components/mediaDrop';
import { createHtmlCard, HtmlFileChoices, type HtmlCardInsertHandler } from '../components/HtmlCard';
import { SmartAudioPlayer, SmartImage, SmartVideoPlayer } from '../components/MediaRenderer';
import type { SelectedShapePayload, ShapeStyleConfig } from '../components/ShapeStudioPanel';
import { CanvasWidgetsOverlay, type SelectedWidget } from '../components/CanvasWidgetsOverlay';
import { cardAt, moveCardInk } from '../ink/cardInk';
import { EditableMathBox } from '../formula/EditableMathBox';
import { FormulaWidgetsLayer } from '../formula/FormulaWidgetsLayer';
import { InlineFormulaAnchor, InlineMathToolbar } from '../formula/InlineMathToolbar';

const ShapeStudioPanel = lazy(() => import('../components/ShapeStudioPanel').then((module) => ({ default: module.ShapeStudioPanel })));

interface NoteBlockEditorProps {
  htmlInsertRef?: React.Ref<HtmlCardInsertHandler>;
  note: NoteItem;
  allNotes: NoteItem[];
  appearance: Appearance;
  papers: PaperCatalogItem[];
  shapesCatalog: ShapeCatalogItem[];
  brush?: BrushSettings;
  onChangeBrush?: (next: BrushSettings) => void;
  hidePenDock?: boolean;
  compact?: boolean;
  initialPenPopoverOpen?: boolean;
  aiVision?: AiVisionPrefs;
  onUpdateNote: (updater: (prev: NoteItem) => NoteItem) => void;
  onBack: () => void;
  onToggleAppearance?: () => void;
  onOpenMediaModal?: (opts: { mode: MediaModalMode; title?: string; onApply: (res: MediaInsertResult) => void }) => void;
  onOpenDemoHub?: () => void;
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
  { type: 'video', label: '视频播放器块', desc: '支持本地 MP4 / B站 / YouTube', keywords: 'video mp4 bilibili 视频', icon: <VideoCamera size={15} /> },
  { type: 'image', label: '高清图片块', desc: '支持本地上传 / URL / 尺寸调节', keywords: 'image photo 图片', icon: <ImageIcon size={15} /> },
  { type: 'audio', label: '语音录音 / 音频', desc: '课堂录音批注或 MP3 上传', keywords: 'audio mic voice 语音 录音', icon: <Microphone size={15} /> },
  { type: 'canvas', label: '交互式图形画板', desc: '96 款学科图形（可拖拽缩放）', keywords: 'canvas shape diagram 图形', icon: <Shapes size={15} /> },
  { type: 'toggle', label: '折叠推导 / 问答块', desc: '点击展开详细推导或参考答案', keywords: 'toggle collapse 折叠 问答', icon: <CaretRight size={15} /> },
  { type: 'columns', label: '双栏对照对比卡', desc: '左右并排梳理概念或题型对比', keywords: 'columns compare 双栏 对比', icon: <Columns size={15} /> },
  { type: 'progress', label: '学习里程碑进度条', desc: '可视化标注复习掌握百分比', keywords: 'progress percent 进度 里程碑', icon: <ChartBar size={15} /> },
  { type: 'todo', label: '待办清单 To-do', desc: '带复选框的任务列表', keywords: 'todo check task 待办', icon: <CheckSquare size={15} /> },
  { type: 'list', label: '项目列表 Bullet', desc: '无序/有序条目列举', keywords: 'list ul ol 列表', icon: <ListBullets size={15} /> },
  { type: 'table', label: '可编辑表格', desc: '支持行内 $LaTeX$ 矩阵对比', keywords: 'table grid 表格', icon: <Table size={15} /> },
  { type: 'callout', label: '高亮提示框 Callout', desc: '定义、定理或警示高亮卡片', keywords: 'callout tip warn 提示', icon: <Lightbulb size={15} /> },
  { type: 'quote', label: '引文 Quote', desc: '文献原句或名言摘录', keywords: 'quote 引用', icon: <Quotes size={15} /> },
  { type: 'code', label: '代码块 Code', desc: '等宽代码编辑片段', keywords: 'code snippet 代码', icon: <Code size={15} /> },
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
    case 'video':
      return { id, type: 'video', src: '', caption: '' };
    case 'audio':
      return { id, type: 'audio', src: '', title: '课堂语音批注' };
    case 'toggle':
      return {
        id,
        type: 'toggle',
        title: '思考题：如何用中值定理估计误差？',
        body: '点击此处填写推导过程，支持行内公式，例如 $|R_n(x)| \\leq \\frac{M}{(n+1)!}|x-x_0|^{n+1}$。',
        open: true
      };
    case 'columns':
      return {
        id,
        type: 'columns',
        leftTitle: '定理 / 正例说明',
        leftBody: '满足闭区间连续、开区间可导时，必存在中值点 $\\xi$。',
        rightTitle: '典型反例 / 边界条件',
        rightBody: '若区间端点存在间断点，则结论不一定成立。'
      };
    case 'progress':
      return { id, type: 'progress', title: '本章核心公式掌握度', percent: 60, note: '已完成定理证明，待刷综合例题' };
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
      return { id, type: 'canvas', height: 220, shapes: [], caption: '图形画板：从上方图形库挑图形，支持拖拽移动与拉大缩小' };
    case 'image':
      return { id, type: 'image', src: '', caption: '', widthPct: 100 };
    case 'divider':
      return { id, type: 'divider' };
    default:
      return { id, type: 'paragraph', text: '' };
  }
}

/** 块级内嵌压感手写草稿画布（接入 perfect-freehand 笔锋引擎） */
const InlineInkPad: React.FC<{
  block: Extract<DocBlock, { type: 'ink' }>;
  appearance: Appearance;
  brush: BrushSettings;
  aiVision?: AiVisionPrefs;
  onChange: (next: Extract<DocBlock, { type: 'ink' }>) => void;
  onInsertMathBlock: (latex: string) => void;
}> = ({ block, appearance, brush, aiVision, onChange, onInsertMathBlock }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<InkStroke | null>(null);
  const padPointer = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [padLasso, setPadLasso] = useState<InkStroke['points']>([]);
  const [padSelection, setPadSelection] = useState<string[]>([]);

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
      drawInkStroke(ctx, displayColor === s.color ? s : { ...s, color: displayColor }, s === drawingRef.current);
    }
    if (padLasso.length) {
      ctx.strokeStyle = '#2351C6';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padLasso[0].x, padLasso[0].y);
      padLasso.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }, [block.strokes, block.height, appearance, padLasso]);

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
      const selected = block.strokes.filter((stroke) => padSelection.includes(stroke.id));
      const res = await recognizeStrokesFormula(selected.length ? selected : block.strokes, aiVision, (p) => setMsg(p.message));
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
        <span>{block.hint ?? '内嵌压感手写板'}{padSelection.length > 0 && ` · 已圈选 ${padSelection.length} 笔`}</span>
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
        data-inline-ink-pad
        style={{ width: '100%', height: block.height || 156, display: 'block', touchAction: 'pan-y pinch-zoom', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          const tool = pointerTool(e.pointerType, brush);
          if (e.button === 2 || tool === 'hand' || padPointer.current !== null) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          padPointer.current = e.pointerId;
          setPadSelection([]);
          if (tool === 'lasso') {
            setPadLasso([toPt(e)]);
            return;
          }
          if (tool === 'eraser') {
            const pt = toPt(e);
            const strokes = block.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
            if (strokes.length !== block.strokes.length) onChange({ ...block, strokes });
            return;
          }
          drawingRef.current = {
            id: uid('st'),
            tool: tool as StrokeTool,
            color: brush.color,
            width: brush.size,
            thinning: brush.thinning,
            streamline: brush.streamline,
            opacity: brush.opacity,
            points: [toPt(e)]
          };
          drawPad();
        }}
        onPointerMove={(e) => {
          if (padPointer.current !== e.pointerId) return;
          if (padLasso.length) {
            const pt = toPt(e);
            setPadLasso((points) => [...points, pt]);
            return;
          }
          if (pointerTool(e.pointerType, brush) === 'eraser') {
            const pt = toPt(e);
            const strokes = block.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
            if (strokes.length !== block.strokes.length) onChange({ ...block, strokes });
            return;
          }
          if (!drawingRef.current) return;
          drawingRef.current.points.push(toPt(e));
          drawPad();
        }}
        onPointerUp={(e) => {
          if (padPointer.current !== e.pointerId) return;
          padPointer.current = null;
          if (padLasso.length) {
            const xs = padLasso.map((p) => p.x);
            const ys = padLasso.map((p) => p.y);
            const left = Math.min(...xs), right = Math.max(...xs);
            const top = Math.min(...ys), bottom = Math.max(...ys);
            setPadSelection(block.strokes.filter((s) => s.points.some((p) =>
              p.x >= left && p.x <= right && p.y >= top && p.y <= bottom
            )).map((s) => s.id));
            setPadLasso([]);
            return;
          }
          if (!drawingRef.current) return;
          const s = drawingRef.current;
          drawingRef.current = null;
          onChange({ ...block, strokes: [...block.strokes, s] });
        }}
        onPointerCancel={(e) => {
          if (padPointer.current !== e.pointerId) return;
          padPointer.current = null;
          setPadLasso([]);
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
  brush,
  onChangeBrush,
  hidePenDock = false,
  compact = false,
  initialPenPopoverOpen = false,
  aiVision,
  onUpdateNote,
  onBack,
  onOpenMediaModal,
  onOpenDemoHub,
  htmlInsertRef,
  onOpenOrCreateWikiNote,
  onExportMarkdown
}) => {
  const blocks = useMemo<DocBlock[]>(
    () => note.docDoc?.blocks ?? [{ id: uid('blk'), type: 'paragraph', text: '' }],
    [note.docDoc]
  );
  const [localBrush, setLocalBrush] = useState<BrushSettings>({
    tool: 'hand',
    lastPen: 'fountain',
    color: appearance === 'dark' ? '#F3F4F6' : '#1C1B19',
    size: 3.5,
    thinning: 0.62,
    streamline: 0.52,
    opacity: 1
  });
  const activeBrush = brush ?? localBrush;
  const setBrush = (next: BrushSettings) => {
    if (onChangeBrush) onChangeBrush(next);
    else setLocalBrush(next);
  };
  const isHandMode = activeBrush.tool === 'hand';

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [slashTarget, setSlashTarget] = useState<{ blockId: string; query: string } | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);
  const [shapePickerBlockId, setShapePickerBlockId] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const insertBtnRef = useRef<HTMLButtonElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  useDismiss(insertMenuOpen, () => setInsertMenuOpen(false), [insertBtnRef, insertMenuRef]);
  const [selectedWidget, setSelectedWidget] = useState<SelectedWidget>(null);
  const [moreBlocksOpen, setMoreBlocksOpen] = useState(false);
  const [canvasSel, setCanvasSel] = useState<{ kind: 'shape' | 'media' | 'sticky'; id: string } | null>(null);
  const [selectedFormulaId, setSelectedFormulaId] = useState<string | null>(null);
  const [inlineMath, setInlineMath] = useState<{
    mode: 'doc-inline' | 'widget' | 'math-block';
    blockId?: string;
    spanStart?: number;
    spanEnd?: number;
    widgetId?: string;
    latex: string;
    anchorRect: InlineFormulaAnchor;
  } | null>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const paperInkCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const draggingLassoRef = useRef<{ startX: number; startY: number } | null>(null);
  const [laserStrokes, setLaserStrokes] = useState<InkStroke[]>([]);
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [lassoIds, setLassoIds] = useState<string[]>([]);
  type PaperSnapshot = { strokes: InkStroke[]; cards: CanvasMediaItem[] };
  const [undoStack, setUndoStack] = useState<PaperSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<PaperSnapshot[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');
  const textSelectionRef = useRef<{ blockId: string; start: number; end: number } | null>(null);
  const lastTextBlockIdRef = useRef<string | null>(null);

  const docStrokes = note.docDoc?.strokes ?? [];
  const htmlCards = note.docDoc?.htmlCards ?? [];
  const docStrokesRef = useRef(docStrokes);
  docStrokesRef.current = docStrokes;

  const commitPaper = (snapshot: PaperSnapshot, recordUndo: boolean) => {
    if (recordUndo) {
      setUndoStack((s) => [...s.slice(-39), { strokes: docStrokesRef.current, cards: htmlCards }]);
      setRedoStack([]);
    }
    docStrokesRef.current = snapshot.strokes;
    onUpdateNote((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      docDoc: { ...(prev.docDoc ?? { blocks }), strokes: snapshot.strokes, htmlCards: snapshot.cards }
    }));
  };
  const commitDocStrokes = (strokes: InkStroke[], recordUndo = true) =>
    commitPaper({ strokes, cards: htmlCards }, recordUndo);

  const handleDocUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    const current = { strokes: docStrokesRef.current, cards: htmlCards };
    setRedoStack((r) => [...r, current]);
    commitPaper(prev, false);
  };

  const handleDocRedo = () => {
    if (redoStack.length === 0) return;
    const nxt = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    const current = { strokes: docStrokesRef.current, cards: htmlCards };
    setUndoStack((s) => [...s, current]);
    commitPaper(nxt, false);
  };

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setLassoIds([]);
    setLassoPoly([]);
    setOcrMsg('');
  }, [note.id]);

  const redrawPaperCanvas = () => {
    const canvas = paperInkCanvasRef.current;
    const paper = paperRef.current;
    if (!canvas || !paper) return;
    const w = Math.max(1, paper.clientWidth);
    const h = Math.max(1, paper.clientHeight);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    for (const s of docStrokesRef.current) {
      drawInkStroke(ctx, s);
      if (lassoIds.includes(s.id)) {
        ctx.save();
        ctx.strokeStyle = appearance === 'dark' ? '#689BFF' : '#2351C6';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const pad = 6;
        ctx.strokeRect(
          Math.min(...xs) - pad,
          Math.min(...ys) - pad,
          Math.max(...xs) - Math.min(...xs) + pad * 2,
          Math.max(...ys) - Math.min(...ys) + pad * 2
        );
        ctx.restore();
      }
    }
    for (const ls of laserStrokes) {
      drawInkStroke(ctx, ls);
    }
    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current, true);
    }
    if (lassoPoly.length > 1) {
      ctx.save();
      ctx.strokeStyle = appearance === 'dark' ? '#689BFF' : '#2351C6';
      ctx.fillStyle = appearance === 'dark' ? 'rgba(104,155,255,0.12)' : 'rgba(35,81,198,0.08)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lassoPoly[0].x, lassoPoly[0].y);
      lassoPoly.slice(1).forEach((pt) => ctx.lineTo(pt.x, pt.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };

  useEffect(() => {
    const paper = paperRef.current;
    if (!paper || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redrawPaperCanvas());
    ro.observe(paper);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    redrawPaperCanvas();
  });

  const toPaperCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.6
    };
  };

  const paperPointer = useRef<number | null>(null);

  const handlePaperPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    const penOnCode = e.pointerType === 'pen' && target.closest('.doc-code-box textarea');
    if (e.button === 2 || (!penOnCode && target.closest('[data-inline-ink-pad], input, select, textarea, button'))) return;
    const effective = pointerTool(e.pointerType, activeBrush);
    if (effective === 'hand' || paperPointer.current !== null) return;

    if (penOnCode) e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    paperPointer.current = e.pointerId;
    const pt = toPaperCoords(e);
    setOcrMsg('');

    if (effective === 'eraser') {
      const remaining = docStrokesRef.current.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== docStrokesRef.current.length) {
        commitDocStrokes(remaining);
      }
      return;
    }

    if (effective === 'lasso') {
      if (
        lassoIds.length > 0 &&
        docStrokesRef.current.some((s) => lassoIds.includes(s.id) && hitTestStroke(s, pt.x, pt.y, 24))
      ) {
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        return;
      }
      setLassoIds([]);
      setLassoPoly([{ x: pt.x, y: pt.y }]);
      return;
    }

    const strokeTool = effective as StrokeTool;
    activeStrokeRef.current = {
      id: uid('st'),
      cardId: strokeTool === 'laser' ? undefined : cardAt(htmlCards, pt.x, pt.y),
      tool: strokeTool,
      color: activeBrush.color,
      width: strokeTool === 'laser' ? Math.max(4, activeBrush.size * 1.25) : activeBrush.size,
      thinning: activeBrush.thinning,
      streamline: activeBrush.streamline,
      opacity: strokeTool === 'highlighter' ? Math.min(0.45, activeBrush.opacity) : activeBrush.opacity,
      points: [pt]
    };
    redrawPaperCanvas();
  };

  const handlePaperPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paperPointer.current !== e.pointerId) return;
    const effective = pointerTool(e.pointerType, activeBrush);

    const pt = toPaperCoords(e);

    if (effective === 'eraser' && e.buttons > 0) {
      const remaining = docStrokesRef.current.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== docStrokesRef.current.length) {
        commitDocStrokes(remaining);
      }
      return;
    }

    if (effective === 'lasso' && e.buttons > 0) {
      if (draggingLassoRef.current) {
        const dx = pt.x - draggingLassoRef.current.startX;
        const dy = pt.y - draggingLassoRef.current.startY;
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        const moved = docStrokesRef.current.map((s) =>
          lassoIds.includes(s.id)
            ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
            : s
        );
        commitDocStrokes(moved, false);
        return;
      }
      if (lassoPoly.length > 0) {
        setLassoPoly((prev) => [...prev, { x: pt.x, y: pt.y }]);
      }
      return;
    }

    if (!activeStrokeRef.current) return;
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.4) {
      pts.push(pt);
      redrawPaperCanvas();
    }
  };

  const handlePaperPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paperPointer.current !== e.pointerId) return;
    paperPointer.current = null;
    if (draggingLassoRef.current) {
      draggingLassoRef.current = null;
      return;
    }

    if (activeBrush.tool === 'lasso' && lassoPoly.length > 2) {
      const xs = lassoPoly.map((p) => p.x);
      const ys = lassoPoly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const picked = docStrokesRef.current
        .filter((s) => s.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY))
        .map((s) => s.id);
      setLassoIds(picked);
      setLassoPoly([]);
      return;
    }

    const finished = activeStrokeRef.current;
    if (!finished) return;
    activeStrokeRef.current = null;

    if (finished.tool === 'laser') {
      setLaserStrokes((prev) => [...prev, finished]);
      setTimeout(() => {
        setLaserStrokes((prev) => prev.filter((x) => x.id !== finished.id));
      }, 950);
      return;
    }

    commitDocStrokes([...docStrokesRef.current, finished]);
  };

  const docFormulas = note.docDoc?.formulas ?? [];
  const docFormulasRef = useRef(docFormulas);
  docFormulasRef.current = docFormulas;
  const updateDocFormulas = (nextFormulas: FormulaWidgetItem[]) => {
    onUpdateNote((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      docDoc: { ...(prev.docDoc ?? { blocks }), formulas: nextFormulas }
    }));
  };

  const detachDocMathBlockAndDrag = (e: React.PointerEvent, blockId: string, latex: string) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let spawnedId = '';
    let origX = 240;
    let origY = 160;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        moved = true;
        const pr = paperRef.current?.getBoundingClientRect();
        origX = pr ? Math.round(ev.clientX - pr.left - 32) : 220;
        origY = pr ? Math.round(ev.clientY - pr.top - 18) : 160;
        spawnedId = uid('fwi');
        const created: FormulaWidgetItem = { id: spawnedId, latex, x: origX, y: origY, fontSize: 21 };
        const nextFormulas = [...docFormulasRef.current, created];
        docFormulasRef.current = nextFormulas;
        onUpdateNote((prev) => {
          const curBlocks = prev.docDoc?.blocks ?? [];
          const filtered = curBlocks.filter((b) => b.id !== blockId);
          return {
            ...prev,
            updatedAt: Date.now(),
            docDoc: {
              ...(prev.docDoc ?? { blocks: curBlocks }),
              blocks: filtered.length ? filtered : [{ id: uid('blk'), type: 'paragraph', text: '' }],
              formulas: nextFormulas
            }
          };
        });
        setSelectedFormulaId(spawnedId);
      } else {
        const nextX = Math.round(origX + (ev.clientX - startX));
        const nextY = Math.round(origY + (ev.clientY - startY));
        const nextFormulas = docFormulasRef.current.map((f) => (f.id === spawnedId ? { ...f, x: nextX, y: nextY } : f));
        docFormulasRef.current = nextFormulas;
        updateDocFormulas(nextFormulas);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const recordTextSel = (blockId: string, el: HTMLTextAreaElement | HTMLInputElement) => {
    lastTextBlockIdRef.current = blockId;
    textSelectionRef.current = {
      blockId,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length
    };
  };

  const getDocBlockAnchor = (blockId: string): InlineFormulaAnchor => {
    const el = document.getElementById(`docblk_${blockId}`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return { left: window.innerWidth / 2 - 140, top: 180, width: 280, height: 48 };
  };

  const getDocWidgetAnchor = (widgetId: string): InlineFormulaAnchor => {
    const el = document.querySelector(`[data-formula-id="${widgetId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return { left: window.innerWidth / 2 - 120, top: 220, width: 240, height: 48 };
  };

  const addFloatingFormula = (latex: string, x?: number, y?: number): string => {
    const clean = latex.trim() || '\\square';
    const count = docFormulasRef.current.length;
    const item: FormulaWidgetItem = {
      id: uid('fwi'),
      latex: clean,
      x: x ?? 340 + (count % 3) * 24,
      y: y ?? 110 + (count % 6) * 64,
      fontSize: 21
    };
    updateDocFormulas([...docFormulasRef.current, item]);
    setSelectedFormulaId(item.id);
    return item.id;
  };

  const handleRecognizeDocLasso = async () => {
    const picked = docStrokesRef.current.filter((s) => lassoIds.includes(s.id));
    if (picked.length === 0) return;
    setOcrBusy(true);
    setOcrMsg('正在识别手写公式...');
    try {
      const res = await recognizeStrokesFormula(picked, aiVision, (p) => setOcrMsg(p.message));
      const allPts = picked.flatMap((s) => s.points);
      const minX = Math.max(24, Math.min(...allPts.map((p) => p.x)));
      const maxY = Math.max(...allPts.map((p) => p.y)) + 12;
      addFloatingFormula(res.latex, Math.round(minX), Math.round(maxY));
      setBrush({ ...activeBrush, tool: 'hand' });
      setLassoIds([]);
      setOcrMsg(`已转为可编辑公式 (${res.elapsedMs}ms)`);
    } catch (e) {
      setOcrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setOcrBusy(false);
    }
  };

  const openInlineMathForDocBlock = (blockId: string) => {
    const curBlk = blocks.find((b) => b.id === blockId);
    if (!curBlk || !('text' in curBlk)) {
      const id = addFloatingFormula('\\square');
      requestAnimationFrame(() => {
        setInlineMath({
          mode: 'widget',
          widgetId: id,
          latex: '\\square',
          anchorRect: getDocWidgetAnchor(id)
        });
      });
      return;
    }
    const initialLx = '\\square';
    const token = `$${initialLx}$`;
    const sel = textSelectionRef.current;
    const curText = curBlk.text ?? '';
    let s = sel && sel.blockId === blockId ? Math.max(0, Math.min(curText.length, sel.start)) : curText.length;
    const e = sel && sel.blockId === blockId ? Math.max(s, Math.min(curText.length, sel.end)) : curText.length;
    const needSpace = s === curText.length && curText.length > 0 && !/\s$/.test(curText);
    const prefix = curText.slice(0, s) + (needSpace ? ' ' : '');
    if (needSpace) s += 1;
    const end = s + token.length;
    const nextText = `${prefix}${token}${curText.slice(e)}`;
    replaceBlock(blockId, { ...curBlk, text: nextText });
    textSelectionRef.current = { blockId, start: end, end };
    setFocusedBlockId(null);
    requestAnimationFrame(() => {
      setInlineMath({
        mode: 'doc-inline',
        blockId,
        spanStart: s,
        spanEnd: end,
        latex: initialLx,
        anchorRect: getDocBlockAnchor(blockId)
      });
    });
  };

  const openInlineMathForMathBlock = (blockId: string, latex: string) => {
    setInlineMath({
      mode: 'math-block',
      blockId,
      latex,
      anchorRect: getDocBlockAnchor(blockId)
    });
  };

  const openInlineMathForDocWidget = (widgetId: string, latex: string) => {
    setSelectedFormulaId(widgetId);
    setInlineMath({
      mode: 'widget',
      widgetId,
      latex,
      anchorRect: getDocWidgetAnchor(widgetId)
    });
  };

  const updateInlineMathLatex = (nextLx: string) => {
    const cleanNext = nextLx || '\\square';
    setInlineMath((cur) => {
      if (!cur) return null;
      if (cur.mode === 'doc-inline' && cur.blockId && cur.spanStart !== undefined && cur.spanEnd !== undefined) {
        const blk = blocks.find((b) => b.id === cur.blockId);
        if (blk && 'text' in blk) {
          const replacement = `$${cleanNext}$`;
          const s = Math.max(0, Math.min(blk.text.length, cur.spanStart));
          const e = Math.max(s, Math.min(blk.text.length, cur.spanEnd));
          replaceBlock(cur.blockId, { ...blk, text: `${blk.text.slice(0, s)}${replacement}${blk.text.slice(e)}` });
          return {
            ...cur,
            latex: cleanNext,
            spanEnd: s + replacement.length,
            anchorRect: getDocBlockAnchor(cur.blockId)
          };
        }
      } else if (cur.mode === 'math-block' && cur.blockId) {
        const blk = blocks.find((b) => b.id === cur.blockId);
        if (blk && blk.type === 'math') {
          replaceBlock(cur.blockId, { ...blk, latex: cleanNext });
          return {
            ...cur,
            latex: cleanNext,
            anchorRect: getDocBlockAnchor(cur.blockId)
          };
        }
      } else if (cur.mode === 'widget' && cur.widgetId) {
        updateDocFormulas(
          docFormulasRef.current.map((x) => (x.id === cur.widgetId ? { ...x, latex: cleanNext } : x))
        );
        return {
          ...cur,
          latex: cleanNext,
          anchorRect: getDocWidgetAnchor(cur.widgetId)
        };
      }
      return cur;
    });
  };

  const detachDocInlineFormula = (lx: string) => {
    if (inlineMath?.mode === 'doc-inline' && inlineMath.blockId && inlineMath.spanStart !== undefined && inlineMath.spanEnd !== undefined) {
      const blk = blocks.find((b) => b.id === inlineMath.blockId);
      if (blk && 'text' in blk) {
        const s = Math.max(0, Math.min(blk.text.length, inlineMath.spanStart));
        const e = Math.max(s, Math.min(blk.text.length, inlineMath.spanEnd));
        replaceBlock(inlineMath.blockId, { ...blk, text: `${blk.text.slice(0, s)}${blk.text.slice(e)}`.trim() });
      }
    } else if (inlineMath?.mode === 'math-block' && inlineMath.blockId) {
      deleteBlock(inlineMath.blockId);
    }
    const cleanLx = lx === '\\square' ? '\\frac{a}{b}' : lx;
    const id = addFloatingFormula(cleanLx);
    requestAnimationFrame(() => openInlineMathForDocWidget(id, cleanLx));
  };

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

  const insertBlocksAfter = (afterId: string | null, newBlocks: DocBlock[]) => {
    if (!newBlocks.length) return;
    setBlocks((prev) => {
      if (!afterId) return [...prev, ...newBlocks];
      const idx = prev.findIndex((b) => b.id === afterId);
      if (idx === -1) return [...prev, ...newBlocks];
      return [...prev.slice(0, idx + 1), ...newBlocks, ...prev.slice(idx + 1)];
    });
    setFocusedBlockId(newBlocks[newBlocks.length - 1].id);
  };

  const insertBlockAfter = (afterId: string | null, newBlock: DocBlock) => insertBlocksAfter(afterId, [newBlock]);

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

  const appendShapeToCanvasBlock = (blockId: string, shape: SelectedShapePayload, style?: ShapeStyleConfig) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || b.type !== 'canvas') return b;
        const count = b.shapes.length;
        const defaultW = shape.parametric
          ? Math.max(120, Math.min(180, shape.defaultSize?.w ?? 160))
          : shape.defaultSize?.w
            ? Math.min(126, shape.defaultSize.w)
            : 112;
        const defaultH = shape.parametric
          ? Math.max(96, Math.min(150, shape.defaultSize?.h ?? 120))
          : shape.defaultSize?.h
            ? Math.min(76, shape.defaultSize.h)
            : 68;
        const item: InkShapeItem = {
          id: uid('shp'),
          shapeId: shape.id,
          name: shape.name,
          viewBox: shape.viewBox,
          paths: shape.paths,
          x: 24 + (count % 4) * 145,
          y: 24 + Math.floor(count / 4) * 90,
          w: defaultW,
          h: defaultH,
          color: style?.color ?? '#2351C6',
          fillColor: style?.fillColor,
          strokeStyle: style?.strokeStyle ?? 'solid',
          label: shape.parametric ? '' : shape.name,
          parametric: shape.parametric
        };
        return { ...b, shapes: [...b.shapes, item] };
      })
    );
    setShapePickerBlockId(null);
  };

  const insertMedia = (items: MediaInsertResult[]) => {
    insertBlocksAfter(focusedBlockId, items.map((res): DocBlock => {
      const id = uid('blk');
      if (res.kind === 'audio') return { id, type: 'audio', src: res.src, title: res.caption };
      if (res.kind === 'video') return { id, type: 'video', src: res.src, caption: res.caption };
      return { id, type: 'image', src: res.src, caption: res.caption, widthPct: 100 };
    }));
  };

  const changeHtmlCards = (cards: CanvasMediaItem[]) => {
    const nextById = new Map(cards.map((card) => [card.id, card]));
    const removed = htmlCards.some((card) => !nextById.has(card.id));
    if (!removed) {
      const added = cards.filter((card) => !htmlCards.some((old) => old.id === card.id));
      const sync = (history: PaperSnapshot[]) => history.map((snapshot) => {
        const updated = [...snapshot.cards.map((card) => nextById.get(card.id) ?? card), ...added];
        return { cards: updated, strokes: moveCardInk(snapshot.strokes, snapshot.cards, updated) };
      });
      setUndoStack(sync);
      setRedoStack(sync);
    }
    commitPaper({ cards, strokes: moveCardInk(docStrokesRef.current, htmlCards, cards) }, removed);
  };

  const insertHtmlFile: HtmlCardInsertHandler = (file) => {
    const offset = (htmlCards.length % 5) * 24;
    const card = createHtmlCard(file, 72 + offset, 145 + offset);
    changeHtmlCards([...htmlCards, card]);
    setSelectedWidget({ kind: 'media', id: card.id });
    setInsertMenuOpen(false);
  };
  useImperativeHandle(htmlInsertRef, () => insertHtmlFile);

  const handleInsertComponent = (type: DocBlockType) => {
    setInsertMenuOpen(false);
    if ((type === 'image' || type === 'video' || type === 'audio') && onOpenMediaModal) {
      onOpenMediaModal({
        mode: type,
        title: type === 'video' ? '插入视频播放器块' : type === 'audio' ? '插入语音录音或音频块' : '插入高清图片块',
        onApply: (res) => insertMedia([res])
      });
      return;
    }
    insertBlockAfter(focusedBlockId, createEmptyBlock(type));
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
    <div className="doc-workspace doc-editor-root" {...mediaDrop(insertMedia, true)}>
      {/* 顶部三段胶囊：左身份 · 中插入 · 右导入导出（与导图 / 手账同一套布局） */}
      <div className="doc-topbar">
        <div className="unified-topbar-left">
          <button type="button" className="icon-round-btn" style={{ width: 30, height: 30 }} onClick={onBack} title="返回书案">
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            className={`icon-round-btn ${tocOpen ? 'active' : ''}`}
            style={{ width: 30, height: 30 }}
            onClick={() => setTocOpen((v) => !v)}
            title="切换章节目录"
          >
            <SidebarSimple size={15} />
          </button>
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 220,
              padding: '0 6px'
            }}
          >
            {note.title || '无标题笔记'}
          </span>
        </div>

        <div className="unified-tool-island">
          <button
            ref={insertBtnRef}
            type="button"
            className={`unified-tool-btn ${insertMenuOpen ? 'active' : ''}`}
            onClick={() => { setInsertMenuOpen((v) => !v); setMoreBlocksOpen(false); }}
            aria-expanded={insertMenuOpen}
          >
            <Plus size={14} weight="bold" />
            <span>插入</span>
          </button>
        </div>

        <div className="unified-topbar-right">
          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => mdInputRef.current?.click()}
            title="导入 Markdown (.md)"
          >
            <UploadSimple size={15} />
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
            className="icon-round-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => onExportMarkdown(`${note.title || 'note'}.md`, docBlocksToMarkdown(note.title || '无标题笔记', blocks))}
            title="导出 Markdown (.md)"
          >
            <DownloadSimple size={15} />
          </button>
        </div>
      </div>

      {/* 顶部 "+ 插入组件" 多模态积木菜单 */}
      {insertMenuOpen && (
        <div ref={insertMenuRef} className="doc-insert-popover">
            <HtmlFileChoices files={note.files} onInsert={insertHtmlFile} />
            {onOpenDemoHub && (
              <button
                type="button"
                className="doc-insert-item"
                onClick={() => {
                  setInsertMenuOpen(false);
                  onOpenDemoHub();
                }}
                title="输入演示口令（如 101）一键导入互动 HTML 动画"
              >
                <span style={{ color: 'var(--accent)', display: 'inline-flex', flexShrink: 0 }}>
                  <Sparkle size={15} weight="duotone" />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>口令导入演示</div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    输口令秒插互动 HTML 动画
                  </div>
                </div>
              </button>
            )}
            <button
              type="button"
              className="doc-insert-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setInsertMenuOpen(false);
                const targetId = focusedBlockId ?? lastTextBlockIdRef.current;
                const targetBlk = targetId ? blocks.find((b) => b.id === targetId) : undefined;
                const isTextTarget = Boolean(targetBlk && 'text' in targetBlk);
                if (isTextTarget && targetId) {
                  openInlineMathForDocBlock(targetId);
                } else {
                  const newId = addFloatingFormula('\\square');
                  requestAnimationFrame(() => openInlineMathForDocWidget(newId, '\\square'));
                }
              }}
              title="在当前文字光标处插入公式（无需切出正文）"
            >
              <FunctionIcon size={14} />
              <span>公式</span>
            </button>
            {SLASH_COMMANDS.filter((c) => c.type !== 'paragraph' && c.type !== 'math' && (moreBlocksOpen || c.type !== 'canvas')).map((cmd) => (
              <button
                key={cmd.type}
                type="button"
                className="doc-insert-item"
                onClick={() => handleInsertComponent(cmd.type)}
              >
                <span style={{ color: 'var(--accent)', display: 'inline-flex', flexShrink: 0 }}>{cmd.icon}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>{cmd.label}</div>
                  <div
                    style={{
                      fontSize: 10.5,
                      color: 'var(--text-tertiary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {cmd.desc}
                  </div>
                </div>
              </button>
            ))}
            {!moreBlocksOpen && (
              <button type="button" className="doc-insert-item" onClick={() => setMoreBlocksOpen(true)}>更多</button>
            )}
          </div>
      )}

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

        {/* 中央类纸排版编辑区：底纹铺在纸面上（按素材真实毫米尺寸平铺） */}
        <div
          className="doc-scroll-area"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedWidget(null);
              setSelectedFormulaId(null);
              setInlineMath(null);
            }
          }}
        >
          <div
            ref={paperRef}
            className="doc-paper"
            style={{
              position: 'relative',
              ...(activePaper
                ? paperBackgroundStyle(
                    activePaper.id,
                    appearance === 'dark' ? activePaper.darkUrl : activePaper.lightUrl,
                    'scroll'
                  )
                : {})
            }}
            onPointerDownCapture={handlePaperPointerDown}
            onPointerMove={handlePaperPointerMove}
            onPointerUp={handlePaperPointerUp}
            onPointerCancel={handlePaperPointerUp}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                setSelectedWidget(null);
                setSelectedFormulaId(null);
              }
            }}
            onClick={() => {
              if (isHandMode) {
                setSelectedFormulaId(null);
              }
            }}
          >
            {htmlCards.length > 0 && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 17 }}>
                <CanvasWidgetsOverlay shapes={[]} mediaItems={htmlCards} stickies={[]} files={note.files} allowHtmlRelink
                  dark={appearance === 'dark'} interactive={isHandMode} touchDrag selected={selectedWidget}
                  onSelect={setSelectedWidget} onChangeShapes={() => {}} onChangeStickies={() => {}}
                  onChangeMedia={changeHtmlCards} />
              </div>
            )}
            {/* 全文纸面自由批注与荧光笔墨迹层（选择模式下零拦截，切换画笔即书写） */}
            <canvas
              ref={paperInkCanvasRef}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                zIndex: isHandMode ? 18 : 28,
                pointerEvents: 'none',
                cursor: isHandMode ? 'default' : activeBrush.tool === 'eraser' ? 'cell' : 'crosshair',
                borderRadius: 18
              }}
            />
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
                          onFocus={(e) => {
                            setFocusedBlockId(block.id);
                            recordTextSel(block.id, e.currentTarget);
                          }}
                          onSelect={(e) => recordTextSel(block.id, e.currentTarget)}
                          onKeyUp={(e) => recordTextSel(block.id, e.currentTarget)}
                          onChange={(e) => {
                            recordTextSel(block.id, e.currentTarget);
                            replaceBlock(block.id, { ...block, text: e.target.value });
                          }}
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
                            onFocus={(e) => {
                              setFocusedBlockId(block.id);
                              recordTextSel(block.id, e.currentTarget);
                            }}
                            onSelect={(e) => recordTextSel(block.id, e.currentTarget)}
                            onKeyUp={(e) => recordTextSel(block.id, e.currentTarget)}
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
                            <RichInlineText
                              text={block.text}
                              onWikiLinkClick={onOpenOrCreateWikiNote}
                              onChangeText={(nextText) => replaceBlock(block.id, { ...block, text: nextText })}
                            />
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
                            onFocus={(e) => recordTextSel(block.id, e.currentTarget)}
                            onSelect={(e) => recordTextSel(block.id, e.currentTarget)}
                            onBlur={() => setTimeout(() => setFocusedBlockId(null), 140)}
                            onChange={(e) => {
                              recordTextSel(block.id, e.currentTarget);
                              replaceBlock(block.id, { ...block, text: e.target.value });
                            }}
                          />
                        ) : (
                          <div className="doc-rich-preview" onClick={() => setFocusedBlockId(block.id)}>
                            <RichInlineText
                              text={block.text}
                              onWikiLinkClick={onOpenOrCreateWikiNote}
                              onChangeText={(nextText) => replaceBlock(block.id, { ...block, text: nextText })}
                            />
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
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: 'var(--text-tertiary)',
                              cursor: 'grab',
                              touchAction: 'none'
                            }}
                            title="按住直接拖出为自由移动公式组件"
                            onPointerDown={(e) => detachDocMathBlockAndDrag(e, block.id, block.latex)}
                          >
                            <DotsSixVertical size={14} weight="bold" />
                            <span>交互公式块（按住拖出移动 / 点击数字改值）</span>
                          </span>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => openInlineMathForMathBlock(block.id, block.latex)}
                            >
                              公式编辑
                            </button>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => {
                                addFloatingFormula(block.latex);
                                deleteBlock(block.id);
                              }}
                              title="转为可在纸页上任意拖拽的自由公式组件"
                            >
                              <ArrowsOutCardinal size={12} />
                              <span>转为自由移动组件</span>
                            </button>
                          </div>
                        </div>
                        <div style={{ padding: '8px 4px', display: 'flex', justifyContent: 'center' }}>
                          <EditableMathBox
                            latex={block.latex}
                            editable
                            fontSize={20}
                            onChangeLatex={(latex) => replaceBlock(block.id, { ...block, latex })}
                          />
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
                        brush={activeBrush}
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
                          <span>{block.caption ?? '交互式矢量图形画板'}</span>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onClick={() =>
                                setShapePickerBlockId((cur) => (cur === block.id ? null : block.id))
                              }
                            >
                              <Shapes size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                              图形库 ({shapesCatalog.length})
                            </button>
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11.5, padding: '3px 9px' }}
                              onClick={() =>
                                replaceBlock(block.id, {
                                  ...block,
                                  height: block.height >= 260 ? 180 : 280
                                })
                              }
                            >
                              {block.height >= 260 ? '收紧高度' : '扩高画板'}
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
                              borderBottom: '1px solid var(--line-subtle)',
                              background: 'var(--bg-content)',
                              height: 310
                            }}
                          >
                            <Suspense fallback={<div role="status">正在加载图形…</div>}>
                              <ShapeStudioPanel
                                shapes={shapesCatalog}
                                dark={appearance === 'dark'}
                                compact
                                onSelect={(shp, style) => appendShapeToCanvasBlock(block.id, shp, style)}
                              />
                            </Suspense>
                          </div>
                        )}

                        <div
                          style={{
                            position: 'relative',
                            width: '100%',
                            height: Math.max(180, block.height || 200),
                            overflow: 'hidden'
                          }}
                          onClick={() => setCanvasSel(null)}
                        >
                          <CanvasWidgetsOverlay
                            shapes={block.shapes}
                            mediaItems={[]}
                            stickies={[]}
                            dark={appearance === 'dark'}
                            interactive
                            scale={1}
                            selected={canvasSel}
                            onSelect={setCanvasSel}
                            onChangeShapes={(next) => replaceBlock(block.id, { ...block, shapes: next })}
                            onChangeMedia={() => {}}
                            onChangeStickies={() => {}}
                          />
                          {block.shapes.length === 0 && (
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 12,
                                color: 'var(--text-tertiary)',
                                pointerEvents: 'none'
                              }}
                            >
                              点右上角「图形库 ({shapesCatalog.length})」插入流程图、UML、数学符号，支持拖拽移动与缩放
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {block.type === 'image' && (
                      <div className="doc-math-card" style={{ gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontWeight: 600 }}>高清图片块</span>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {([50, 75, 100] as const).map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                className={`pill-tab ${(block.widthPct ?? 100) === pct ? 'active' : ''}`}
                                style={{ fontSize: 11, padding: '2px 7px' }}
                                onClick={() => replaceBlock(block.id, { ...block, widthPct: pct })}
                              >
                                {pct}%
                              </button>
                            ))}
                            {onOpenMediaModal && (
                              <button
                                type="button"
                                className="pill-tab"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() =>
                                  onOpenMediaModal({
                                    mode: 'image',
                                    title: '更换或插入图片',
                                    onApply: (res) =>
                                      replaceBlock(block.id, {
                                        ...block,
                                        src: res.src,
                                        caption: res.caption ?? block.caption
                                      })
                                  })
                                }
                              >
                                {block.src ? '换图' : '选取/链接/示例'}
                              </button>
                            )}
                          </div>
                        </div>
                        {block.src ? (
                          <div style={{ width: `${block.widthPct ?? 100}%`, margin: '0 auto' }}>
                            <SmartImage
                              src={block.src}
                              alt={block.caption ?? '插图'}
                              style={{ width: '100%', maxHeight: 400, objectFit: 'contain', borderRadius: 10, display: 'block' }}
                            />
                          </div>
                        ) : (
                          <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0' }}>
                            {onOpenMediaModal ? (
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() =>
                                  onOpenMediaModal({
                                    mode: 'image',
                                    title: '插入本地图片 / 在线图 / 教学示意图',
                                    onApply: (res) =>
                                      replaceBlock(block.id, {
                                        ...block,
                                        src: res.src,
                                        caption: res.caption ?? block.caption
                                      })
                                  })
                                }
                              >
                                <ImageIcon size={15} />
                                <span>选择图片、粘贴链接或载入示意图</span>
                              </button>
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
                        <input
                          type="text"
                          value={block.caption ?? ''}
                          placeholder="图片说明或标注（选填）"
                          onChange={(e) => replaceBlock(block.id, { ...block, caption: e.target.value })}
                          style={{
                            border: 'none',
                            borderTop: '1px solid var(--line-subtle)',
                            paddingTop: 6,
                            fontSize: 12,
                            color: 'var(--text-tertiary)',
                            background: 'transparent',
                            textAlign: 'center'
                          }}
                        />
                      </div>
                    )}

                    {block.type === 'video' && (
                      <div className="doc-video-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <VideoCamera size={14} weight="duotone" style={{ color: 'var(--accent)' }} />
                            视频播放器块
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className={`pill-tab ${block.wide ? 'active' : ''}`}
                              style={{ fontSize: 11, padding: '2px 8px' }}
                              onClick={() => replaceBlock(block.id, { ...block, wide: !block.wide })}
                            >
                              {block.wide ? '标准宽度' : '宽幅视图'}
                            </button>
                            {onOpenMediaModal && (
                              <button
                                type="button"
                                className="pill-tab"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() =>
                                  onOpenMediaModal({
                                    mode: 'video',
                                    title: '上传视频或嵌入 B站 / YouTube',
                                    onApply: (res) =>
                                      replaceBlock(block.id, { ...block, src: res.src, caption: res.caption ?? block.caption })
                                  })
                                }
                              >
                                {block.src ? '更换视频' : '选择 / 嵌入视频'}
                              </button>
                            )}
                          </div>
                        </div>
                        {block.src ? (
                          <div style={{ width: block.wide ? '100%' : '86%', margin: '0 auto' }}>
                            <SmartVideoPlayer src={block.src} style={{ maxHeight: 360 }} />
                          </div>
                        ) : (
                          <div style={{ display: 'flex', justifyContent: 'center', padding: '14px 0' }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() =>
                                onOpenMediaModal?.({
                                  mode: 'video',
                                  title: '上传本地视频或嵌入 B站 / YouTube / 生成驻波演示',
                                  onApply: (res) =>
                                    replaceBlock(block.id, { ...block, src: res.src, caption: res.caption ?? block.caption })
                                })
                              }
                            >
                              <VideoCamera size={15} />
                              <span>上传本地 MP4 / 嵌入 B站视频 / 生成演示动画</span>
                            </button>
                          </div>
                        )}
                        <input
                          type="text"
                          value={block.caption ?? ''}
                          placeholder="视频笔记摘要或时间戳说明（如 04:12 关键推导）..."
                          onChange={(e) => replaceBlock(block.id, { ...block, caption: e.target.value })}
                          style={{ fontSize: 12, color: 'var(--text-tertiary)', background: 'transparent' }}
                        />
                      </div>
                    )}

                    {block.type === 'audio' && (
                      <div className="doc-audio-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Microphone size={14} weight="duotone" style={{ color: '#D98816' }} />
                            语音批注 / 音频
                          </span>
                          {onOpenMediaModal && (
                            <button
                              type="button"
                              className="pill-tab"
                              style={{ fontSize: 11, padding: '2px 8px' }}
                              onClick={() =>
                                onOpenMediaModal({
                                  mode: 'audio',
                                  title: '现场录音或上传语音音频',
                                  onApply: (res) =>
                                    replaceBlock(block.id, { ...block, src: res.src, title: res.caption ?? block.title })
                                })
                              }
                            >
                              {block.src ? '重录 / 换音频' : '录音或上传音频'}
                            </button>
                          )}
                        </div>
                        {block.src ? (
                          <SmartAudioPlayer src={block.src} title={block.title} />
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() =>
                              onOpenMediaModal?.({
                                mode: 'audio',
                                title: '现场录音或上传语音音频',
                                onApply: (res) =>
                                  replaceBlock(block.id, { ...block, src: res.src, title: res.caption ?? block.title })
                              })
                            }
                          >
                            <Microphone size={14} />
                            <span>开始现场录音或选择音频文件</span>
                          </button>
                        )}
                      </div>
                    )}

                    {block.type === 'toggle' && (
                      <div className="doc-toggle-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            className="icon-round-btn"
                            style={{ width: 24, height: 24 }}
                            onClick={() => replaceBlock(block.id, { ...block, open: !block.open })}
                          >
                            {block.open ? <CaretDown size={14} weight="bold" /> : <CaretRight size={14} weight="bold" />}
                          </button>
                          <input
                            type="text"
                            value={block.title}
                            placeholder="折叠问题 / 定理标题..."
                            onChange={(e) => replaceBlock(block.id, { ...block, title: e.target.value })}
                            style={{
                              flex: 1,
                              fontSize: 14,
                              fontWeight: 700,
                              color: 'var(--text-primary)',
                              background: 'transparent'
                            }}
                          />
                        </div>
                        {block.open && (
                          <div style={{ paddingLeft: 32, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <textarea
                              rows={2}
                              value={block.body}
                              placeholder="填写折叠解答或推导详情（支持 $LaTeX$ 公式）..."
                              onChange={(e) => replaceBlock(block.id, { ...block, body: e.target.value })}
                              className="doc-callout-input"
                              style={{ minHeight: 46 }}
                            />
                            {block.body.includes('$') && (
                              <div className="doc-inline-preview">
                                <RichInlineText text={block.body} />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {block.type === 'columns' && (
                      <div className="doc-columns-grid">
                        <div className="doc-col-box">
                          <input
                            type="text"
                            value={block.leftTitle}
                            placeholder="左栏小标题"
                            onChange={(e) => replaceBlock(block.id, { ...block, leftTitle: e.target.value })}
                            style={{ fontSize: 13, fontWeight: 700, color: '#2351C6', background: 'transparent' }}
                          />
                          <textarea
                            rows={3}
                            value={block.leftBody}
                            placeholder="输入左栏对比内容（支持 $公式$）..."
                            onChange={(e) => replaceBlock(block.id, { ...block, leftBody: e.target.value })}
                            className="doc-callout-input"
                          />
                          {block.leftBody.includes('$') && (
                            <div className="doc-inline-preview">
                              <RichInlineText text={block.leftBody} />
                            </div>
                          )}
                        </div>
                        <div className="doc-col-box">
                          <input
                            type="text"
                            value={block.rightTitle}
                            placeholder="右栏小标题"
                            onChange={(e) => replaceBlock(block.id, { ...block, rightTitle: e.target.value })}
                            style={{ fontSize: 13, fontWeight: 700, color: '#1D9A6C', background: 'transparent' }}
                          />
                          <textarea
                            rows={3}
                            value={block.rightBody}
                            placeholder="输入右栏对比内容（支持 $公式$）..."
                            onChange={(e) => replaceBlock(block.id, { ...block, rightBody: e.target.value })}
                            className="doc-callout-input"
                          />
                          {block.rightBody.includes('$') && (
                            <div className="doc-inline-preview">
                              <RichInlineText text={block.rightBody} />
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {block.type === 'progress' && (
                      <div className="doc-progress-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <input
                            type="text"
                            value={block.title}
                            placeholder="学习里程碑目标..."
                            onChange={(e) => replaceBlock(block.id, { ...block, title: e.target.value })}
                            style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)', background: 'transparent' }}
                          />
                          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                            {block.percent}%
                          </span>
                        </div>
                        <div style={{ height: 8, borderRadius: 999, background: 'var(--bg-pill)', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              borderRadius: 999,
                              background: 'var(--accent)',
                              transformOrigin: 'left center',
                              transform: `scaleX(${Math.max(0, Math.min(100, block.percent)) / 100})`,
                              transition: 'transform 0.16s ease'
                            }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={block.percent}
                            onChange={(e) => replaceBlock(block.id, { ...block, percent: Number(e.target.value) })}
                            style={{ width: 140, accentColor: 'var(--accent)' }}
                          />
                          <input
                            type="text"
                            value={block.note ?? ''}
                            placeholder="里程碑备注..."
                            onChange={(e) => replaceBlock(block.id, { ...block, note: e.target.value })}
                            style={{ flex: 1, fontSize: 12, color: 'var(--text-tertiary)', background: 'transparent' }}
                          />
                        </div>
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

            <FormulaWidgetsLayer
              formulas={docFormulas}
              interactive={isHandMode}
              scale={1}
              dark={appearance === 'dark'}
              selectedId={selectedFormulaId}
              onSelect={setSelectedFormulaId}
              onChange={updateDocFormulas}
              onEditWithModal={(fw) => openInlineMathForDocWidget(fw.id, fw.latex)}
            />
          </div>
        </div>
      </div>

      {(lassoIds.length > 0 || ocrMsg) && (
        <div className="lasso-float-pill">
          {lassoIds.length > 0 && (
            <>
              <span style={{ fontSize: 12, fontWeight: 600, padding: '0 6px' }}>
                已圈选 {lassoIds.length} 笔
              </span>
              <button
                type="button"
                className="pencase-action-btn active"
                onClick={() => void handleRecognizeDocLasso()}
                disabled={ocrBusy}
              >
                <MagicWand size={14} />
                <span>{ocrBusy ? '识别中...' : '识别为公式组件'}</span>
              </button>
              <button
                type="button"
                className="pencase-action-btn"
                onClick={() => {
                  commitDocStrokes(docStrokesRef.current.filter((s) => !lassoIds.includes(s.id)));
                  setLassoIds([]);
                }}
              >
                <Trash size={14} />
              </button>
              <button
                type="button"
                className="pencase-action-btn"
                onClick={() => setLassoIds([])}
              >
                清除
              </button>
            </>
          )}
          {ocrMsg && <span style={{ fontSize: 12, padding: '0 8px', color: 'var(--accent)' }}>{ocrMsg}</span>}
        </div>
      )}

      {/* 底部常驻 Apple PencilKit 拟真立体笔盒 */}
      {!hidePenDock && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 36 }}>
          <PenCaseDock
            settings={activeBrush}
            onChange={(next) => setBrush(next)}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleDocUndo}
            onRedo={handleDocRedo}
            dark={appearance === 'dark'}
            compact={compact}
            initialPopoverOpen={initialPenPopoverOpen}
          />
        </div>
      )}

      <InlineMathToolbar
        open={Boolean(inlineMath)}
        anchorRect={inlineMath?.anchorRect ?? null}
        latex={inlineMath?.latex ?? ''}
        targetLabel={
          inlineMath?.mode === 'doc-inline'
            ? '段落文字公式'
            : inlineMath?.mode === 'math-block'
              ? '交互公式块'
              : '浮动公式'
        }
        canDetachFloating={inlineMath?.mode === 'doc-inline' || inlineMath?.mode === 'math-block'}
        aiVision={aiVision}
        onChangeLatex={updateInlineMathLatex}
        onDetachFloating={detachDocInlineFormula}
        onClose={() => setInlineMath(null)}
      />
    </div>
  );
};
