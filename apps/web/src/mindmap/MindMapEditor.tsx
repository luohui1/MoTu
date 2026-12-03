import React, { lazy, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { mediaDrop } from '../components/mediaDrop';
import { createHtmlCard, HtmlFileChoices, type HtmlCardInsertHandler } from '../components/HtmlCard';
import { useDismiss } from '../hooks/useDismiss';
import {
  ArrowBendUpRight,
  ArrowLeft,
  ArrowRight,
  CheckSquare,
  Copy,
  CornersOut,
  DotsSixVertical,
  DotsThree,
  DownloadSimple,
  Eye,
  Function as FunctionIcon,
  GridFour,
  Image as ImageIcon,
  MagicWand,
  MagnifyingGlass,
  Note as NoteIcon,
  Palette,
  PencilSimple,
  Plus,
  Shapes,
  SlidersHorizontal,
  Sparkle,
  Trash,
  TreeStructure,
  VideoCamera,
  X
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  BrushSettings,
  CanvasMediaItem,
  FormulaWidgetItem,
  InkShapeItem,
  InkStroke,
  MapDocument,
  MapLayout,
  MindFrame,
  MindNode,
  MindSummaryItem,
  NoteItem,
  SEMANTIC_COLORS,
  SemanticColor,
  ShapeCatalogItem,
  StickyNoteItem,
  StrokeTool,
  ThemeCatalogItem
} from '../types';
import {
  autoLayoutNodes,
  buildRelationPath,
  buildTreeBezierPath,
  computeVisibility,
  exportMindMapPng,
  exportMindMapSvg,
  measureNodeBox,
  mindMapToMarkdown,
  mindMapToOpml,
  nodeAccentHex,
  nodeSoftHex,
  NodeBox,
  resolveThemeVariant
} from './layout';
import { CardStyleModal, OutlineFloatPanel, ThemeSwatchModal } from './MindMapPanels';
import { drawInkStroke, hitTestStroke } from '../ink/strokeRenderer';
import { CardBox, cardAt, moveCardInk, resizeCardBox, ResizeCorner } from '../ink/cardInk';
import { PenCaseDock } from '../ink/PenCaseDock';
import { downloadText, uid } from '../store/storage';
import { RichInlineText } from '../formula/MathView';
import { recognizeStrokesFormula } from '../formula/formulaOcr';
import { MediaInsertResult, MediaModalMode } from '../components/MediaInsertModal';
import { SmartImage, SmartVideoPlayer } from '../components/MediaRenderer';
import type { SelectedShapePayload, ShapeStyleConfig } from '../components/ShapeStudioPanel';
import { CanvasWidgetsOverlay, CardResizeHandles } from '../components/CanvasWidgetsOverlay';
import { pointerTool } from '../ink/pointerTool';
import { EditableMathBox } from '../formula/EditableMathBox';
import { FormulaWidgetsLayer } from '../formula/FormulaWidgetsLayer';
import { InlineFormulaAnchor, InlineMathToolbar } from '../formula/InlineMathToolbar';

const ShapeStudioPanel = lazy(() => import('../components/ShapeStudioPanel').then((module) => ({ default: module.ShapeStudioPanel })));

interface MindMapEditorProps {
  htmlInsertRef?: React.Ref<HtmlCardInsertHandler>;
  note: NoteItem;
  themes: ThemeCatalogItem[];
  shapesCatalog?: ShapeCatalogItem[];
  dark: boolean;
  brush?: BrushSettings;
  onChangeBrush?: (next: BrushSettings) => void;
  aiVision?: AiVisionPrefs;
  initialPenPopoverOpen?: boolean;
  hidePenDock?: boolean;
  compact?: boolean;
  embedded?: boolean;
  suspendShortcuts?: boolean;
  externalSyncTick?: number;
  selectedIdOverride?: string | null;
  onSelectNodeId?: (id: string | null) => void;
  onJumpToPdfPage?: (page: number) => void;
  onOpenMediaModal?: (opts: {
    mode: MediaModalMode;
    title?: string;
    onApply: (res: MediaInsertResult) => void;
  }) => void;
  onOpenDemoHub?: () => void;
  onStartReview?: () => void;
  onBack: () => void;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
}

export const MindMapEditor: React.FC<MindMapEditorProps> = ({
  note,
  themes,
  shapesCatalog = [],
  dark,
  brush,
  onChangeBrush,
  aiVision,
  initialPenPopoverOpen = false,
  hidePenDock = false,
  compact = false,
  embedded = false,
  suspendShortcuts = false,
  externalSyncTick,
  selectedIdOverride,
  onSelectNodeId,
  onJumpToPdfPage,
  onOpenMediaModal,
  onOpenDemoHub,
  htmlInsertRef,
  onBack,
  onUpdateNote
}) => {
  const initialDoc: MapDocument = note.mapDoc?.nodes?.length
    ? note.mapDoc
    : {
        nodes: [{ id: 'root', parentId: null, title: '', x: 180, y: 260, color: 'sky' }],
        relations: [],
        frames: [],
        strokes: []
      };

  const [doc, setDoc] = useState<MapDocument>(initialDoc);
  const docRef = useRef(doc);
  docRef.current = doc;
  const [undoStack, setUndoStack] = useState<MapDocument[]>([]);
  const [redoStack, setRedoStack] = useState<MapDocument[]>([]);
  const [localBrush, setLocalBrush] = useState<BrushSettings>(() => ({
    tool: 'hand',
    lastPen: 'fountain',
    color: dark ? '#F1F2F4' : '#1C1B19',
    size: 3.5,
    thinning: 0.62,
    streamline: 0.52,
    opacity: 1
  }));
  const activeBrush = brush ?? localBrush;
  const setBrush = onChangeBrush ?? setLocalBrush;

  const [selectedId, setSelectedId] = useState<string | null>(
    embedded ? null : initialDoc.nodes[0]?.id ?? null
  );
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [linkFromId, setLinkFromId] = useState<string | null>(null);

  const [pan, setPan] = useState<{ x: number; y: number }>(
    initialDoc.view ? { x: initialDoc.view.panX, y: initialDoc.view.panY } : { x: 40, y: 24 }
  );
  const [zoom, setZoom] = useState<number>(initialDoc.view?.zoom ?? 1);
  const [gridSnap, setGridSnap] = useState(true);
  const [showStrokes, setShowStrokes] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [topMoreOpen, setTopMoreOpen] = useState(false);
  const [ctxMoreOpen, setCtxMoreOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [shapesOpen, setShapesOpen] = useState(false);
  const [compMenuOpen, setCompMenuOpen] = useState(false);
  const [selectedWidget, setSelectedWidget] = useState<{ kind: 'shape' | 'media' | 'sticky'; id: string } | null>(null);
  const [selectedFormulaId, setSelectedFormulaId] = useState<string | null>(null);
  const [inlineMath, setInlineMath] = useState<{
    mode: 'node-inline' | 'widget';
    nodeId?: string;
    spanStart?: number;
    spanEnd?: number;
    widgetId?: string;
    latex: string;
    anchorRect: InlineFormulaAnchor;
  } | null>(null);
  const [editingEdge, setEditingEdgeState] = useState<{
    kind: 'tree' | 'rel' | 'sum';
    id: string;
    x: number;
    y: number;
    draft: string;
  } | null>(null);
  const editingEdgeRef = useRef<typeof editingEdge>(null);
  const setEditingEdge: React.Dispatch<React.SetStateAction<typeof editingEdge>> = (next) => {
    const resolved = typeof next === 'function' ? next(editingEdgeRef.current) : next;
    editingEdgeRef.current = resolved;
    setEditingEdgeState(resolved);
  };
  const [newTodoDraft, setNewTodoDraft] = useState('');
  const [newTagDraft, setNewTagDraft] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(note.title);
  // 控制近场浮动条可手动关闭、打字完不自动挡路、且支持自由拖拽偏移
  const [ctxBarHiddenForId, setCtxBarHiddenForId] = useState<string | null>(null);
  const [ctxBarOffset, setCtxBarOffset] = useState<{ x: number; y: number } | null>(null);

  // 顶栏三个下拉菜单 + 卡片浮条「更多」：点外部或 Esc 一律收起
  const topbarRef = useRef<HTMLElement>(null);
  const topMenusRef = useRef<HTMLDivElement>(null);
  const ctxBarRef = useRef<HTMLDivElement>(null);
  useDismiss(compMenuOpen || layoutOpen || topMoreOpen, () => {
    setCompMenuOpen(false);
    setLayoutOpen(false);
    setTopMoreOpen(false);
  }, [topbarRef, topMenusRef]);
  useDismiss(ctxMoreOpen, () => setCtxMoreOpen(false), [ctxBarRef]);

  // 同画布套索圈选 & 识别公式转导图卡
  const [lassoSelection, setLassoIds] = useState<string[]>([]);
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatusMsg, setOcrStatusMsg] = useState('');

  const viewportRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let frame = 0;
    let dx = 0;
    let dy = 0;
    let factors: number[] = [];
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        factors.push(event.deltaY < 0 ? 1.08 : 0.92);
      } else {
        dx -= event.deltaX;
        dy -= event.deltaY;
      }
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const steps = factors;
        factors = [];
        const x = dx;
        const y = dy;
        dx = dy = 0;
        if (steps.length) {
          setZoom((value) => steps.reduce((z, factor) => Number(Math.max(0.35, Math.min(2.2, z * factor)).toFixed(2)), value));
        }
        if (x || y) setPan((value) => ({ x: value.x + x, y: value.y + y }));
      });
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      viewport.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(frame);
    };
  }, []);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const inkPointer = useRef<number | null>(null);
  const dragPointer = useRef<number | null>(null);
  const touchPan = useRef(new Map<number, { x: number; y: number }>());
  const touchTapRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    multiTouch: boolean;
    maxDist: number;
  } | null>(null);
  const lastNodeTapRef = useRef<{ id: string; time: number; x: number; y: number } | null>(null);
  const touchCardDrag = useRef<{ x: number; y: number; restore: () => MapDocument } | null>(null);
  const editingInputRef = useRef<HTMLInputElement | null>(null);
  const editingEdgeInputRef = useRef<HTMLInputElement | null>(null);
  const editingCursorRef = useRef<{ nodeId: string; start: number; end: number } | null>(null);

  const [vpSize, setVpSize] = useState({ w: 1000, h: 660 });
  const [dragState, setDragState] = useState<
    | null
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'node'; nodeId: string; startX: number; startY: number; box: CardBox; corner?: ResizeCorner; moved: boolean }
    | { kind: 'frame'; frameId: string; startX: number; startY: number; origX: number; origY: number }
  >(null);

  const isHand = activeBrush.tool === 'hand';
  const isEraser = activeBrush.tool === 'eraser';
  const isLasso = activeBrush.tool === 'lasso';
  const isPenToolActive = !isHand && !isEraser && !isLasso;

  const themeVariant = useMemo(
    () => resolveThemeVariant(themes, note.themeId, dark ? 'dark' : 'light'),
    [themes, note.themeId, dark]
  );

  useEffect(() => {
    setTitleDraft(note.title);
  }, [note.id, note.title]);

  useEffect(() => {
    if (externalSyncTick && note.mapDoc) {
      setDoc(note.mapDoc);
    }
  }, [externalSyncTick, note.mapDoc]);

  useEffect(() => {
    if (selectedIdOverride !== undefined && selectedIdOverride !== selectedId) {
      setSelectedId(selectedIdOverride);
    }
  }, [selectedIdOverride, selectedId]);

  const selectNode = (id: string | null) => {
    setSelectedId(id);
    if (id !== selectedId) {
      setCtxBarOffset(null);
    }
    onSelectNodeId?.(id);
  };

  // 使用 preventScroll 聚焦画布内输入框，防止平板软键盘把 .map-viewport 滚偏导致工具栏卡在屏幕正中间
  useEffect(() => {
    if (!editingId) return;
    const focusSafely = () => {
      editingInputRef.current?.focus({ preventScroll: true });
      if (viewportRef.current) {
        viewportRef.current.scrollTop = 0;
        viewportRef.current.scrollLeft = 0;
      }
    };
    focusSafely();
    const raf = requestAnimationFrame(focusSafely);
    return () => cancelAnimationFrame(raf);
  }, [editingId]);

  useEffect(() => {
    if (!editingEdge) return;
    const focusSafely = () => {
      editingEdgeInputRef.current?.focus({ preventScroll: true });
      if (viewportRef.current) {
        viewportRef.current.scrollTop = 0;
        viewportRef.current.scrollLeft = 0;
      }
    };
    focusSafely();
    const raf = requestAnimationFrame(focusSafely);
    return () => cancelAnimationFrame(raf);
  }, [editingEdge?.id, editingEdge?.kind]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setVpSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setVpSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const withNodeInk = (previous: MapDocument, next: MapDocument): MapDocument =>
    previous.nodes === next.nodes ? next : {
      ...next,
      strokes: moveCardInk(next.strokes, previous.nodes.map(measureNodeBox), next.nodes.map(measureNodeBox))
    };

  const commitDoc = (draft: MapDocument) => {
    const next = withNodeInk(docRef.current, draft);
    setUndoStack((s) => [...s.slice(-39), doc]);
    setRedoStack([]);
    setDoc(next);
    onUpdateNote({
      mapDoc: { ...next, view: { panX: pan.x, panY: pan.y, zoom } },
      updatedAt: Date.now()
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, doc]);
    setDoc(prev);
    onUpdateNote({ mapDoc: prev, updatedAt: Date.now() });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, doc]);
    setDoc(next);
    onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
  };

  const { visibleIds, hiddenCounts } = useMemo(() => computeVisibility(doc.nodes), [doc.nodes]);
  const visibleNodes = useMemo(() => doc.nodes.filter((n) => visibleIds.has(n.id)), [doc.nodes, visibleIds]);
  const hiddenNodeIds = useMemo(
    () => new Set(doc.nodes.filter((node) => !visibleIds.has(node.id)).map((node) => node.id)),
    [doc.nodes, visibleIds]
  );
  const isVisibleStroke = (stroke: InkStroke) => !stroke.cardId || !hiddenNodeIds.has(stroke.cardId);
  const lassoIds = lassoSelection.length
    ? doc.strokes.filter((stroke) => lassoSelection.includes(stroke.id) && isVisibleStroke(stroke)).map((stroke) => stroke.id)
    : lassoSelection;
  const boxMap = useMemo(() => {
    const m = new Map<string, NodeBox>();
    visibleNodes.forEach((n) => m.set(n.id, measureNodeBox(n)));
    return m;
  }, [visibleNodes]);

  const nodeDepthMap = useMemo(() => {
    const depth = new Map<string, number>();
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const calc = (id: string, guard = 0): number => {
      if (depth.has(id)) return depth.get(id)!;
      if (guard > 12) return 2;
      const cur = byId.get(id);
      if (!cur || cur.parentId === null) {
        depth.set(id, 0);
        return 0;
      }
      const d = calc(cur.parentId, guard + 1) + 1;
      depth.set(id, d);
      return d;
    };
    doc.nodes.forEach((n) => calc(n.id));
    return depth;
  }, [doc.nodes]);

  const selectedNode = doc.nodes.find((n) => n.id === selectedId) ?? null;

  // 新建空白子卡片（始终彻底空白，零默认字样）
  const addChildCard = (parentId: string) => {
    const parent = doc.nodes.find((n) => n.id === parentId);
    if (!parent) return;
    const pBox = measureNodeBox(parent);
    const existingKids = doc.nodes.filter((n) => n.parentId === parentId);
    const nextColor: SemanticColor =
      parent.parentId === null
        ? SEMANTIC_COLORS[existingKids.length % SEMANTIC_COLORS.length].key
        : parent.color;

    const newY =
      existingKids.length === 0
        ? parent.y
        : Math.max(...existingKids.map((k) => k.y + measureNodeBox(k).h)) + 20;

    const child: MindNode = {
      id: uid('node'),
      parentId,
      title: '',
      x: Math.round(parent.x + pBox.w + 68),
      y: Math.round(newY),
      color: nextColor
    };

    const updatedNodes = doc.nodes.map((n) => (n.id === parentId && n.collapsed ? { ...n, collapsed: false } : n));
    commitDoc({ ...doc, nodes: [...updatedNodes, child] });
    selectNode(child.id);
    setSelectedRelId(null);
    setSelectedFrameId(null);
    setEditingId(null);
  };

  // 新建空白同级卡片
  const addSiblingCard = (targetId: string) => {
    const target = doc.nodes.find((n) => n.id === targetId);
    if (!target) return;
    if (!target.parentId) {
      addChildCard(targetId);
      return;
    }
    const siblings = doc.nodes.filter((n) => n.parentId === target.parentId);
    const maxY = Math.max(...siblings.map((s) => s.y + measureNodeBox(s).h), target.y + measureNodeBox(target).h);
    const sib: MindNode = {
      id: uid('node'),
      parentId: target.parentId,
      title: '',
      x: target.x,
      y: Math.round(maxY + 20),
      color: target.color
    };
    commitDoc({ ...doc, nodes: [...doc.nodes, sib] });
    selectNode(sib.id);
    setEditingId(null);
  };

  const addFreeCard = (customX?: number, customY?: number, formula?: string) => {
    const cx = customX ?? (vpSize.w / 2 - pan.x) / zoom - 64;
    const cy = customY ?? (vpSize.h / 2 - pan.y) / zoom - 22;
    const free: MindNode = {
      id: uid('node'),
      parentId: null,
      title: '',
      formula,
      x: Math.round(cx),
      y: Math.round(cy),
      color: SEMANTIC_COLORS[doc.nodes.length % SEMANTIC_COLORS.length].key
    };
    commitDoc({ ...doc, nodes: [...doc.nodes, free] });
    selectNode(free.id);
    if (!formula) {
      setEditingId(free.id);
      setEditingText('');
    }
  };

  const addFrame = () => {
    let x = (vpSize.w / 2 - pan.x) / zoom - 150;
    let y = (vpSize.h / 2 - pan.y) / zoom - 100;
    let w = 320;
    let h = 210;
    if (selectedNode) {
      const b = measureNodeBox(selectedNode);
      x = b.x - 28;
      y = b.y - 44;
      w = Math.max(260, b.w + 56);
      h = Math.max(150, b.h + 72);
    }
    const f: MindFrame = { id: uid('frm'), title: '概念分组', x: Math.round(x), y: Math.round(y), w, h, color: 'sky' };
    commitDoc({ ...doc, frames: [...doc.frames, f] });
    setSelectedFrameId(f.id);
  };

  const patchNode = (id: string, patch: Partial<MindNode>) => {
    const prevNodes = docRef.current.nodes;
    const oldTarget = prevNodes.find((n) => n.id === id);
    let nextNodes = prevNodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    if (oldTarget && patch.title !== undefined && docRef.current.layout !== 'free') {
      const oldBox = measureNodeBox(oldTarget);
      const newTarget = nextNodes.find((n) => n.id === id);
      if (newTarget) {
        const newBox = measureNodeBox(newTarget);
        const dw = Math.round(newBox.w - oldBox.w);
        if (dw > 4) {
          const descIds = new Set<string>();
          const queue = [id];
          while (queue.length > 0) {
            const cur = queue.shift()!;
            for (const cand of nextNodes) {
              if (cand.parentId === cur && !descIds.has(cand.id)) {
                descIds.add(cand.id);
                queue.push(cand.id);
              }
            }
          }
          if (descIds.size > 0) {
            nextNodes = nextNodes.map((n) => (descIds.has(n.id) ? { ...n, x: n.x + dw } : n));
          }
        }
      }
    }
    commitDoc({ ...docRef.current, nodes: nextNodes });
  };

  const getNodeAnchorRect = (nodeId: string): InlineFormulaAnchor => {
    const el = document.querySelector(`.map-node[data-node-id="${nodeId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    const b = boxMap.get(nodeId);
    if (b) {
      return {
        left: b.x * zoom + pan.x,
        top: b.y * zoom + pan.y,
        width: b.w * zoom,
        height: b.h * zoom
      };
    }
    return { left: window.innerWidth / 2 - 120, top: window.innerHeight / 2 - 40, width: 240, height: 48 };
  };

  const getFormulaWidgetAnchorRect = (widgetId: string): InlineFormulaAnchor => {
    const el = document.querySelector(`[data-formula-id="${widgetId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return { left: window.innerWidth / 2 - 120, top: window.innerHeight / 2 - 40, width: 240, height: 48 };
  };

  const openInlineMathForNode = (targetId: string) => {
    const target = docRef.current.nodes.find((n) => n.id === targetId);
    if (!target) return;
    const initialLx = '\\square';
    const token = `$${initialLx}$`;
    const isCurrentlyEditing = editingId === targetId;
    const baseText = isCurrentlyEditing ? editingText : target.title;
    const curPos = isCurrentlyEditing && editingCursorRef.current?.nodeId === targetId ? editingCursorRef.current : null;
    let s = curPos ? Math.max(0, Math.min(baseText.length, curPos.start)) : baseText.length;
    let e = curPos ? Math.max(s, Math.min(baseText.length, curPos.end)) : baseText.length;
    const needsLeadingSpace = !isCurrentlyEditing && baseText.length > 0 && !/\s$/.test(baseText);
    const prefix = baseText.slice(0, s) + (needsLeadingSpace ? ' ' : '');
    const suffix = baseText.slice(e);
    if (needsLeadingSpace) {
      s += 1;
    }
    e = s + token.length;
    const nextTitle = `${prefix}${token}${suffix}`;
    setEditingId(null);
    patchNode(targetId, { title: nextTitle });
    requestAnimationFrame(() => {
      setInlineMath({
        mode: 'node-inline',
        nodeId: targetId,
        spanStart: s,
        spanEnd: e,
        latex: initialLx,
        anchorRect: getNodeAnchorRect(targetId)
      });
    });
  };

  const openInlineMathForWidget = (widgetId: string, latex: string) => {
    setSelectedFormulaId(widgetId);
    selectNode(null);
    setSelectedWidget(null);
    setInlineMath({
      mode: 'widget',
      widgetId,
      latex,
      anchorRect: getFormulaWidgetAnchorRect(widgetId)
    });
  };

  const openInlineMathForCanvas = () => {
    const count = docRef.current.formulas?.length ?? 0;
    const fw: FormulaWidgetItem = {
      id: uid('fwi'),
      latex: '\\square',
      x: Math.round((vpSize.w / 2 - pan.x) / zoom - 80 + (count % 3) * 20),
      y: Math.round((vpSize.h / 2 - pan.y) / zoom - 28 + (count % 3) * 32),
      fontSize: 20
    };
    commitDoc({ ...docRef.current, formulas: [...(docRef.current.formulas ?? []), fw] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setSelectedWidget(null);
    setSelectedFormulaId(fw.id);
    requestAnimationFrame(() => {
      setInlineMath({
        mode: 'widget',
        widgetId: fw.id,
        latex: fw.latex,
        anchorRect: getFormulaWidgetAnchorRect(fw.id)
      });
    });
  };

  const updateInlineMathLatex = (nextLx: string) => {
    const cleanNext = nextLx || '\\square';
    setInlineMath((cur) => {
      if (!cur) return null;
      if (cur.mode === 'node-inline' && cur.nodeId && cur.spanStart !== undefined && cur.spanEnd !== undefined) {
        const target = docRef.current.nodes.find((n) => n.id === cur.nodeId);
        if (target) {
          const replacement = `$${cleanNext}$`;
          const s = Math.max(0, Math.min(target.title.length, cur.spanStart));
          const e = Math.max(s, Math.min(target.title.length, cur.spanEnd));
          const nextTitle = `${target.title.slice(0, s)}${replacement}${target.title.slice(e)}`;
          patchNode(cur.nodeId, { title: nextTitle });
          return {
            ...cur,
            latex: cleanNext,
            spanEnd: s + replacement.length,
            anchorRect: getNodeAnchorRect(cur.nodeId)
          };
        }
      } else if (cur.mode === 'widget' && cur.widgetId) {
        commitDoc({
          ...docRef.current,
          formulas: (docRef.current.formulas ?? []).map((x) =>
            x.id === cur.widgetId ? { ...x, latex: cleanNext } : x
          )
        });
        return {
          ...cur,
          latex: cleanNext,
          anchorRect: getFormulaWidgetAnchorRect(cur.widgetId)
        };
      }
      return cur;
    });
  };

  const detachInlineMathFloating = (lx: string) => {
    if (inlineMath?.mode === 'node-inline' && inlineMath.nodeId && inlineMath.spanStart !== undefined && inlineMath.spanEnd !== undefined) {
      const target = docRef.current.nodes.find((n) => n.id === inlineMath.nodeId);
      if (target) {
        const s = Math.max(0, Math.min(target.title.length, inlineMath.spanStart));
        const e = Math.max(s, Math.min(target.title.length, inlineMath.spanEnd));
        const cleaned = `${target.title.slice(0, s)}${target.title.slice(e)}`.replace(/\s{2,}/g, ' ').trim();
        patchNode(inlineMath.nodeId, { title: cleaned });
      }
    }
    const cleanLx = lx === '\\square' ? '\\frac{a}{b}' : lx;
    const newId = insertMapFormulaWidget(cleanLx);
    if (newId) {
      requestAnimationFrame(() => {
        setInlineMath({
          mode: 'widget',
          widgetId: newId,
          latex: cleanLx,
          anchorRect: getFormulaWidgetAnchorRect(newId)
        });
      });
    } else {
      setInlineMath(null);
    }
  };

  const commitEditingEdge = (cancel = false) => {
    const cur = editingEdgeRef.current;
    if (!cur) return;
    setEditingEdge(null);
    if (cancel) return;
    const trimmed = cur.draft.trim();
    if (cur.kind === 'tree') {
      patchNode(cur.id, { edgeLabel: trimmed || undefined });
    } else if (cur.kind === 'rel') {
      commitDoc({
        ...docRef.current,
        relations: docRef.current.relations.map((r) => (r.id === cur.id ? { ...r, label: trimmed } : r))
      });
    } else {
      commitDoc({
        ...docRef.current,
        summaries: trimmed
          ? (docRef.current.summaries ?? []).map((x) => (x.id === cur.id ? { ...x, label: trimmed } : x))
          : (docRef.current.summaries ?? []).filter((x) => x.id !== cur.id)
      });
    }
  };

  const commitInlineEdit = () => {
    if (!editingId) return;
    const targetId = editingId;
    const clean = editingText.trim();
    setEditingId(null);
    // 打字结束收起软键盘后，不自动在屏幕中央弹出浮动工具栏挡住相邻分支；用户再次轻点卡片时再唤出
    setCtxBarHiddenForId(targetId);
    if (viewportRef.current) {
      viewportRef.current.scrollTop = 0;
      viewportRef.current.scrollLeft = 0;
    }
    const target = doc.nodes.find((n) => n.id === targetId);
    if (!target) return;

    const nextNodes = doc.nodes.map((n) => (n.id === targetId ? { ...n, title: clean } : n));
    const isRoot = target.parentId === null && doc.nodes[0]?.id === target.id;
    const untitled = !note.title || note.title === '未命名' || note.title === '未命名导图';
    const nextDoc = withNodeInk(doc, { ...doc, nodes: nextNodes });
    setUndoStack((s) => [...s.slice(-39), doc]);
    setRedoStack([]);
    setDoc(nextDoc);

    if (isRoot && clean.length > 0 && untitled) {
      setTitleDraft(clean);
      onUpdateNote({ title: clean, mapDoc: nextDoc, updatedAt: Date.now() });
    } else {
      onUpdateNote({ mapDoc: nextDoc, updatedAt: Date.now() });
    }
  };

  const deleteSelection = () => {
    if (selectedRelId) {
      commitDoc({ ...doc, relations: doc.relations.filter((r) => r.id !== selectedRelId) });
      setSelectedRelId(null);
      return;
    }
    if (selectedFrameId) {
      commitDoc({ ...doc, frames: doc.frames.filter((f) => f.id !== selectedFrameId) });
      setSelectedFrameId(null);
      return;
    }
    if (!selectedId) return;
    const target = doc.nodes.find((n) => n.id === selectedId);
    if (!target) return;
    if (doc.nodes.length === 1) {
      patchNode(target.id, { title: '', body: '', formula: undefined, imageUrl: undefined });
      return;
    }
    const toRemove = new Set<string>([selectedId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of doc.nodes) {
        if (n.parentId && toRemove.has(n.parentId) && !toRemove.has(n.id)) {
          toRemove.add(n.id);
          changed = true;
        }
      }
    }
    const remNodes = doc.nodes.filter((n) => !toRemove.has(n.id));
    const remRels = doc.relations.filter((r) => !toRemove.has(r.fromId) && !toRemove.has(r.toId));
    commitDoc({ ...doc, nodes: remNodes, relations: remRels });
    selectNode(target.parentId && !toRemove.has(target.parentId) ? target.parentId : remNodes[0]?.id ?? null);
  };

  const duplicateSelected = () => {
    if (!selectedNode) return;
    const clone: MindNode = {
      ...selectedNode,
      id: uid('node'),
      x: selectedNode.x + 36,
      y: selectedNode.y + 52
    };
    commitDoc({ ...doc, nodes: [...doc.nodes, clone] });
    selectNode(clone.id);
  };

  const fitAll = (focusIds?: string[]) => {
    const targets = focusIds?.length ? visibleNodes.filter((n) => focusIds.includes(n.id)) : visibleNodes;
    if (targets.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    targets.forEach((n) => {
      const b = measureNodeBox(n);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.h + b.y);
    });
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const leftPad = outlineOpen ? 304 : 60;
    const availW = Math.max(240, vpSize.w - leftPad - 60);
    const availH = Math.max(200, vpSize.h - 140);
    const nextZoom = Math.min(1.4, Math.max(0.35, Math.min(availW / bw, availH / bh)));
    const nextPanX = leftPad + (availW - bw * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = 64 + (availH - bh * nextZoom) / 2 - minY * nextZoom;
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
  };

  const focusNode = (id: string) => {
    selectNode(id);
    const n = doc.nodes.find((x) => x.id === id);
    if (!n) return;
    const b = measureNodeBox(n);
    const cx = outlineOpen ? (vpSize.w + 280) / 2 : vpSize.w / 2;
    const cy = vpSize.h / 2;
    setPan({
      x: Math.round(cx - (b.x + b.w / 2) * zoom),
      y: Math.round(cy - (b.y + b.h / 2) * zoom)
    });
  };

  const focusBranch = (id: string) => {
    const branchIds: string[] = [id];
    let idx = 0;
    while (idx < branchIds.length) {
      const cur = branchIds[idx++];
      doc.nodes.filter((n) => n.parentId === cur).forEach((k) => branchIds.push(k.id));
    }
    fitAll(branchIds);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (suspendShortcuts || e.defaultPrevented) return;
      const target = e.target;
      if (target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"]'))) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!(e.shiftKey ? redoStack : undoStack).length) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (e.key === 'Escape') {
        // Esc：逐层收起浮层与选中态（菜单 → 连线模式 → 选中卡片/连线/组件）
        setCtxMoreOpen(false);
        setTopMoreOpen(false);
        setLayoutOpen(false);
        setCompMenuOpen(false);
        setLinkFromId(null);
        setEditingEdge(null);
        setLassoIds([]);
        selectNode(null);
        setSelectedRelId(null);
        setSelectedFrameId(null);
        setSelectedWidget(null);
        setSelectedFormulaId(null);
        return;
      }
      if (!selectedId) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        addChildCard(selectedId);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        addSiblingCard(selectedId);
      } else if (e.key === 'F2') {
        e.preventDefault();
        setEditingId(selectedId);
        setEditingText(selectedNode?.title ?? '');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      } else if (isHand && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setEditingId(selectedId);
        setEditingText((selectedNode?.title ?? '') + e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // 实时渲染同画布 perfect-freehand 墨迹与套索圈选高亮
  const redrawOverlayStrokes = () => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 2;
    const w = Math.max(1, vpSize.w);
    const h = Math.max(1, vpSize.h);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!showStrokes) return;

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    doc.strokes.forEach((s) => {
      if (!isVisibleStroke(s)) return;
      drawInkStroke(ctx, s, false);
      if (lassoIds.includes(s.id)) {
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs) - 8;
        const maxX = Math.max(...xs) + 8;
        const minY = Math.min(...ys) - 8;
        const maxY = Math.max(...ys) + 8;
        ctx.save();
        ctx.strokeStyle = dark ? '#689BFF' : '#2351C6';
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }
    });

    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current, true);
    }

    if (lassoPoly.length > 1) {
      ctx.save();
      ctx.strokeStyle = dark ? '#689BFF' : '#2351C6';
      ctx.fillStyle = dark ? 'rgba(104,155,255,0.12)' : 'rgba(35,81,198,0.08)';
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.moveTo(lassoPoly[0].x, lassoPoly[0].y);
      lassoPoly.slice(1).forEach((pt) => ctx.lineTo(pt.x, pt.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  };

  useEffect(() => {
    redrawOverlayStrokes();
  });

  const clearCanvasSelection = () => {
    if (editingId) {
      commitInlineEdit();
    }
    if (editingEdgeRef.current) {
      commitEditingEdge(false);
    }
    selectNode(null);
    setSelectedRelId(null);
    setSelectedFrameId(null);
    setSelectedWidget(null);
    setSelectedFormulaId(null);
    setCtxBarHiddenForId(null);
    setCtxBarOffset(null);
    setCtxMoreOpen(false);
    setTopMoreOpen(false);
    setLayoutOpen(false);
    setCompMenuOpen(false);
    setLinkFromId(null);
    setLassoIds([]);
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
  };

  const startCardDrag = (e: React.PointerEvent, drag: Extract<NonNullable<typeof dragState>, { kind: 'node' | 'frame' }>) => {
    dragPointer.current = e.pointerId;
    setDragState(drag);
    const captureHost = viewportRef.current ?? e.currentTarget;
    try {
      captureHost.setPointerCapture(e.pointerId);
    } catch {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 兼容合成指针或已释放指针，依赖视口冒泡继续追踪
      }
    }
    if (e.pointerType !== 'touch') return;
    const original = docRef.current;
    touchCardDrag.current = {
      x: e.clientX,
      y: e.clientY,
      restore: () => {
        const current = docRef.current;
        if (drag.kind === 'frame') {
          return { ...current, frames: current.frames.map((frame) =>
            frame.id === drag.frameId ? { ...frame, x: drag.origX, y: drag.origY } : frame) };
        }
        const node = original.nodes.find((item) => item.id === drag.nodeId);
        if (!node) return current;
        const restored = withNodeInk(current, { ...current, nodes: current.nodes.map((item) =>
          item.id === node.id ? { ...item, x: node.x, y: node.y, w: node.w, h: node.h } : item) });
        const originalInk = new Map(original.strokes.filter((stroke) => stroke.cardId === node.id).map((stroke) => [stroke.id, stroke]));
        return { ...restored, strokes: restored.strokes.map((stroke) => originalInk.get(stroke.id) ?? stroke) };
      }
    };
  };

  const handlePinchTakeover = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = touchCardDrag.current;
    const first = dragPointer.current;
    if (e.pointerType !== 'touch' || !drag || first === null || first === e.pointerId) return;
    e.stopPropagation();
    dragPointer.current = null;
    touchCardDrag.current = null;
    docRef.current = drag.restore();
    setDoc(docRef.current);
    setDragState(null);
    if (touchTapRef.current) touchTapRef.current.multiTouch = true;
    touchPan.current.set(first, { x: drag.x, y: drag.y });
    touchPan.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(first);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setCtxMoreOpen(false);
    setTopMoreOpen(false);
    setLayoutOpen(false);
    setCompMenuOpen(false);
    setInlineMath(null);

    if (e.pointerType === 'touch') {
      if (dragPointer.current !== null) return;
      if (touchPan.current.size === 0) {
        touchTapRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          multiTouch: false,
          maxDist: 0
        };
      } else if (touchTapRef.current) {
        touchTapRef.current.multiTouch = true;
      }
      touchPan.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // 中键或 Alt 永远支持拖动画布视野
    if (e.button === 1 || e.altKey) {
      if (dragPointer.current !== null) return;
      dragPointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragState({ kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const wx = (e.clientX - rect.left - pan.x) / zoom;
    const wy = (e.clientY - rect.top - pan.y) / zoom;
    const wp = e.pressure && e.pressure > 0 ? e.pressure : 0.6;
    const tool = pointerTool(e.pointerType, activeBrush);
    if (tool !== 'hand') {
      if (inkPointer.current !== null) return;
      inkPointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      // 在空白区用笔书写或擦除时一并收起残留的卡片选中框
      selectNode(null);
      setSelectedRelId(null);
      setSelectedWidget(null);
      setSelectedFormulaId(null);
    }

    // 橡皮擦
    if (tool === 'eraser') {
      const rem = doc.strokes.filter((s) => !isVisibleStroke(s) || !hitTestStroke(s, wx, wy, 18 / zoom));
      if (rem.length !== doc.strokes.length) {
        commitDoc({ ...doc, strokes: rem });
      }
      return;
    }

    // 套索框选笔迹
    if (tool === 'lasso') {
      setLassoIds([]);
      setOcrStatusMsg('');
      setLassoPoly([{ x: wx, y: wy }]);
      return;
    }

    // 手写笔或触控笔在空白区自动落笔
    if (tool !== 'hand') {
      setLassoIds([]);
      const toolToUse = tool as StrokeTool;
      const cards = [...(doc.mediaItems ?? []), ...(doc.stickies ?? []), ...boxMap.values()];
      activeStrokeRef.current = {
        id: uid('mk'),
        cardId: toolToUse === 'laser' ? undefined : cardAt(cards, wx, wy),
        tool: toolToUse,
        color: activeBrush.color,
        width: activeBrush.size,
        thinning: activeBrush.thinning,
        streamline: activeBrush.streamline,
        opacity: activeBrush.opacity,
        points: [{ x: wx, y: wy, p: wp }]
      };
      redrawOverlayStrokes();
      return;
    }

    if (dragPointer.current !== null) return;
    dragPointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    clearCanvasSelection();
    setDragState({ kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
  };

  const moveNode = (
    drag: Extract<NonNullable<typeof dragState>, { kind: 'node' }>,
    clientX: number,
    clientY: number
  ) => {
    const dx = (clientX - drag.startX) / zoom;
    const dy = (clientY - drag.startY) / zoom;
    const snap = (value: number) => gridSnap ? Math.round(value / 8) * 8 : Math.round(value);
    const previous = docRef.current;
    return withNodeInk(previous, {
      ...previous,
      nodes: previous.nodes.map((node) => {
        if (node.id !== drag.nodeId) return node;
        const box = drag.box;
        return drag.corner
          ? { ...node, ...resizeCardBox(box, drag.corner, dx, dy, 90, measureNodeBox({ ...node, h: undefined }).h) }
          : { ...node, x: snap(box.x + dx), y: snap(box.y + dy) };
      })
    });
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchCardDrag.current && dragPointer.current === e.pointerId) {
      touchCardDrag.current.x = e.clientX;
      touchCardDrag.current.y = e.clientY;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const previous = touchPan.current.get(e.pointerId);
    if (previous) {
      const point = { x: e.clientX, y: e.clientY };
      const other = [...touchPan.current].find(([id]) => id !== e.pointerId)?.[1];
      touchPan.current.set(e.pointerId, point);
      if (touchTapRef.current && touchTapRef.current.pointerId === e.pointerId) {
        const d = Math.hypot(point.x - touchTapRef.current.startX, point.y - touchTapRef.current.startY);
        touchTapRef.current.maxDist = Math.max(touchTapRef.current.maxDist, d);
      }
      if (touchPan.current.size === 1) {
        const tap = touchTapRef.current;
        // 5px 防抖死区：平板手指轻点空白处时避免画面微颤并准确识别为「点击取消选中」
        if (!tap || tap.multiTouch || tap.maxDist >= 5) {
          setPan({ x: pan.x + point.x - previous.x, y: pan.y + point.y - previous.y });
        }
      } else if (touchPan.current.size === 2 && other) {
        const distance = Math.hypot(previous.x - other.x, previous.y - other.y);
        const nextZoom = Math.min(2.2, Math.max(0.35, zoom * Math.hypot(point.x - other.x, point.y - other.y) / Math.max(1, distance)));
        const ratio = nextZoom / zoom;
        setZoom(nextZoom);
        setPan({
          x: (point.x + other.x) / 2 - rect.left - ((previous.x + other.x) / 2 - rect.left - pan.x) * ratio,
          y: (point.y + other.y) / 2 - rect.top - ((previous.y + other.y) / 2 - rect.top - pan.y) * ratio
        });
      }
      return;
    }
    const wx = (e.clientX - rect.left - pan.x) / zoom;
    const wy = (e.clientY - rect.top - pan.y) / zoom;

    if (inkPointer.current === e.pointerId && isEraser && e.buttons > 0) {
      const rem = doc.strokes.filter((s) => !isVisibleStroke(s) || !hitTestStroke(s, wx, wy, 18 / zoom));
      if (rem.length !== doc.strokes.length) {
        commitDoc({ ...doc, strokes: rem });
      }
      return;
    }

    if (inkPointer.current === e.pointerId && isLasso && lassoPoly.length > 0 && e.buttons > 0) {
      setLassoPoly((prev) => [...prev, { x: wx, y: wy }]);
      return;
    }

    if (inkPointer.current === e.pointerId && activeStrokeRef.current) {
      activeStrokeRef.current.points.push({
        x: wx,
        y: wy,
        p: e.pressure && e.pressure > 0 ? e.pressure : 0.6
      });
      redrawOverlayStrokes();
      return;
    }

    if (!dragState || dragPointer.current !== e.pointerId) return;
    if (dragState.kind === 'pan') {
      setPan({
        x: dragState.origX + (e.clientX - dragState.startX),
        y: dragState.origY + (e.clientY - dragState.startY)
      });
    } else if (dragState.kind === 'node') {
      const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
      if (!dragState.moved && dist < 4) return;
      setDragState({ ...dragState, moved: true });
      docRef.current = moveNode(dragState, e.clientX, e.clientY);
      setDoc(docRef.current);
    } else if (dragState.kind === 'frame') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        frames: prev.frames.map((f) =>
          f.id === dragState.frameId
            ? { ...f, x: Math.round(dragState.origX + dx), y: Math.round(dragState.origY + dy) }
            : f
        )
      }));
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const tap = touchTapRef.current;
    if (tap && tap.pointerId === e.pointerId) {
      touchTapRef.current = null;
    }
    if (touchPan.current.delete(e.pointerId)) {
      if (
        e.type === 'pointerup' &&
        tap &&
        tap.pointerId === e.pointerId &&
        !tap.multiTouch &&
        tap.maxDist < 12 &&
        touchPan.current.size === 0
      ) {
        clearCanvasSelection();
      }
      return;
    }
    const ownsInk = inkPointer.current === e.pointerId;
    if (ownsInk) inkPointer.current = null;
    if (ownsInk && isLasso && lassoPoly.length > 0) {
      setLassoPoly([]);
      if (lassoPoly.length < 3) return;
      const xs = lassoPoly.map((p) => p.x);
      const ys = lassoPoly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const picked = doc.strokes
        .filter((s) => isVisibleStroke(s) && s.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY))
        .map((s) => s.id);
      setLassoIds(picked);
      return;
    }

    if (ownsInk && activeStrokeRef.current) {
      const s = activeStrokeRef.current;
      activeStrokeRef.current = null;
      commitDoc({ ...doc, strokes: [...doc.strokes, s] });
      return;
    }

    if (dragPointer.current !== e.pointerId) return;
    dragPointer.current = null;
    touchCardDrag.current = null;
    if (dragState?.kind === 'node') {
      const released = e.type === 'pointerup';
      const moved = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) >= 4;
      if (dragState.moved || (released && moved)) {
        const next = released ? moveNode(dragState, e.clientX, e.clientY) : docRef.current;
        setDoc(next);
        onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
        lastNodeTapRef.current = null;
      } else if (released && !dragState.corner && e.pointerType !== 'mouse') {
        // 平板手指 / 触控笔双击卡片直接进入文字编辑（避免 preventDefault 抑制原生 dblclick）
        const now = Date.now();
        const prevTap = lastNodeTapRef.current;
        if (
          prevTap &&
          prevTap.id === dragState.nodeId &&
          now - prevTap.time < 340 &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 24
        ) {
          lastNodeTapRef.current = null;
          const targetNode = docRef.current.nodes.find((nd) => nd.id === dragState.nodeId);
          if (targetNode) {
            setEditingId(targetNode.id);
            setEditingText(targetNode.title);
          }
        } else {
          lastNodeTapRef.current = { id: dragState.nodeId, time: now, x: e.clientX, y: e.clientY };
        }
      }
    } else if (dragState?.kind === 'frame') {
      onUpdateNote({ mapDoc: docRef.current, updatedAt: Date.now() });
    }
    setDragState(null);
  };

  // 套索选中的笔迹识别为 LaTeX 公式导图卡
  const handleRecognizeLassoToCard = async () => {
    const picked = doc.strokes.filter((s) => lassoIds.includes(s.id));
    if (picked.length === 0) return;
    setOcrBusy(true);
    setOcrStatusMsg('正在识别手写公式...');
    try {
      const res = await recognizeStrokesFormula(picked, aiVision, (p) => setOcrStatusMsg(p.message));
      const allPts = picked.flatMap((s) => s.points);
      const cx = (Math.min(...allPts.map((p) => p.x)) + Math.max(...allPts.map((p) => p.x))) / 2 - 90;
      const cy = (Math.min(...allPts.map((p) => p.y)) + Math.max(...allPts.map((p) => p.y))) / 2 - 28;
      const parentId = selectedId ?? doc.nodes[0]?.id ?? null;
      const newCard: MindNode = {
        id: uid('node'),
        parentId,
        title: '',
        formula: res.latex,
        x: Math.round(cx),
        y: Math.round(cy),
        color: 'sky'
      };
      commitDoc({
        ...doc,
        nodes: [...doc.nodes, newCard],
        strokes: doc.strokes.filter((s) => !lassoIds.includes(s.id))
      });
      selectNode(newCard.id);
      setLassoIds([]);
      setOcrStatusMsg('');
    } catch (err) {
      setOcrStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrBusy(false);
    }
  };

  const insertCanvasShape = (shp: SelectedShapePayload, style: ShapeStyleConfig) => {
    const cx = Math.round((vpSize.w / 2 - pan.x) / zoom - 60);
    const cy = Math.round((vpSize.h / 2 - pan.y) / zoom - 38);
    const item: InkShapeItem = {
      id: uid('mshp'),
      shapeId: shp.id,
      name: shp.name,
      viewBox: shp.viewBox,
      paths: shp.paths,
      x: cx,
      y: cy,
      w: shp.defaultSize?.w ? Math.min(200, shp.defaultSize.w * 1.15) : 132,
      h: shp.defaultSize?.h ? Math.min(180, shp.defaultSize.h * 1.15) : 96,
      color: style.color,
      fillColor: style.fillColor,
      strokeStyle: style.strokeStyle,
      label: shp.parametric ? '' : shp.name,
      parametric: shp.parametric
    };
    commitDoc({ ...doc, shapes: [...(doc.shapes ?? []), item] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setEditingId(null);
    setSelectedFormulaId(null);
    setSelectedWidget({ kind: 'shape', id: item.id });
    setShapesOpen(false);
  };

  const insertCanvasSticky = () => {
    const cx = Math.round((vpSize.w / 2 - pan.x) / zoom - 105);
    const cy = Math.round((vpSize.h / 2 - pan.y) / zoom - 65);
    const st: StickyNoteItem = {
      id: uid('mstk'),
      text: '灵感便签（手势模式双击编辑）',
      color: 'butter',
      x: cx,
      y: cy,
      w: 210,
      h: 124
    };
    commitDoc({ ...doc, stickies: [...(doc.stickies ?? []), st] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setEditingId(null);
    setSelectedFormulaId(null);
    setSelectedWidget({ kind: 'sticky', id: st.id });
    setCompMenuOpen(false);
  };

  const insertHtmlFile: HtmlCardInsertHandler = (file) => {
    const current = docRef.current;
    const offset = ((current.mediaItems?.length ?? 0) % 5) * 24;
    const card = createHtmlCard(file, Math.round((vpSize.w / 2 - pan.x) / zoom - 160 + offset),
      Math.round((vpSize.h / 2 - pan.y) / zoom - 115 + offset));
    commitDoc({ ...current, mediaItems: [...(current.mediaItems ?? []), card] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setEditingId(null);
    setSelectedFormulaId(null);
    setSelectedWidget({ kind: 'media', id: card.id });
    setCompMenuOpen(false);
  };
  useImperativeHandle(htmlInsertRef, () => insertHtmlFile);

  const insertMediaWidgets = (results: MediaInsertResult[]) => {
    const cx = Math.round((vpSize.w / 2 - pan.x) / zoom - 150);
    const cy = Math.round((vpSize.h / 2 - pan.y) / zoom - 100);
    const items = results.flatMap((res, index): CanvasMediaItem[] => res.kind === 'audio' ? [] : [{
      id: uid('mmed'),
      kind: res.kind,
      src: res.src,
      caption: res.caption,
      x: cx + index * 24,
      y: cy + index * 24,
      w: res.kind === 'video' ? 320 : 260,
      h: res.kind === 'video' ? 210 : 180
    }]);
    if (!items.length) return;
    const current = docRef.current;
    commitDoc({ ...current, mediaItems: [...(current.mediaItems ?? []), ...items] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setEditingId(null);
    setSelectedWidget({ kind: 'media', id: items[items.length - 1].id });
    setSelectedFormulaId(null);
  };

  const insertMapFormulaWidget = (latex: string): string | null => {
    const clean = latex.trim();
    if (!clean) return null;
    const count = docRef.current.formulas?.length ?? 0;
    const selBox = selectedNode ? boxMap.get(selectedNode.id) : undefined;
    const cx = selBox
      ? Math.round(selBox.x + 14 + (count % 3) * 16)
      : Math.round((vpSize.w / 2 - pan.x) / zoom - 90 + (count % 4) * 24);
    const cy = selBox
      ? Math.round(selBox.y + Math.max(36, selBox.h - 10) + (count % 3) * 28)
      : Math.round((vpSize.h / 2 - pan.y) / zoom - 32 + (count % 4) * 44);
    const fw: FormulaWidgetItem = {
      id: uid('fwi'),
      latex: clean,
      x: cx,
      y: cy,
      fontSize: 19
    };
    commitDoc({ ...docRef.current, formulas: [...(docRef.current.formulas ?? []), fw] });
    setBrush({ ...activeBrush, tool: 'hand' });
    selectNode(null);
    setSelectedWidget(null);
    setSelectedFormulaId(fw.id);
    setCompMenuOpen(false);
    return fw.id;
  };

  const detachMapNodeFormulaAndDrag = (e: React.PointerEvent, node: MindNode) => {
    if (pointerTool(e.pointerType, activeBrush) !== 'hand' || !node.formula) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const formulaLatex = node.formula;
    const safeZoom = zoom || 1;
    const elRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const vpRect = viewportRef.current?.getBoundingClientRect();
    const nodeBox = boxMap.get(node.id);
    const origX = vpRect
      ? Math.round((elRect.left - vpRect.left - pan.x) / safeZoom)
      : Math.round((nodeBox?.x ?? node.x) + 12);
    const origY = vpRect
      ? Math.round((elRect.top - vpRect.top - pan.y) / safeZoom)
      : Math.round((nodeBox?.y ?? node.y) + 34);

    let moved = false;
    let spawnedId = '';

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / safeZoom;
      const dy = (ev.clientY - startY) / safeZoom;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;

      if (!moved) {
        moved = true;
        spawnedId = uid('fwi');
        const fw: FormulaWidgetItem = {
          id: spawnedId,
          latex: formulaLatex,
          x: Math.round(origX + dx),
          y: Math.round(origY + dy),
          fontSize: 16
        };
        const latest = docRef.current;
        const nextDoc: MapDocument = {
          ...latest,
          nodes: latest.nodes.map((nd) => (nd.id === node.id ? { ...nd, formula: undefined } : nd)),
          formulas: [...(latest.formulas ?? []), fw]
        };
        docRef.current = nextDoc;
        commitDoc(nextDoc);
        selectNode(null);
        setSelectedWidget(null);
        setSelectedFormulaId(spawnedId);
      } else {
        const latest = docRef.current;
        const nextFormulas = (latest.formulas ?? []).map((f) =>
          f.id === spawnedId
            ? { ...f, x: Math.round(origX + dx), y: Math.round(origY + dy) }
            : f
        );
        const nextDoc = { ...latest, formulas: nextFormulas };
        docRef.current = nextDoc;
        setDoc(nextDoc);
        onUpdateNote({ mapDoc: nextDoc, updatedAt: Date.now() });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        const blockClick = (ev: MouseEvent) => ev.stopPropagation();
        window.addEventListener('click', blockClick, true);
        window.setTimeout(() => window.removeEventListener('click', blockClick, true), 60);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const insertSummaryBracket = () => {
    const target = selectedNode ?? doc.nodes.find((n) => n.parentId) ?? doc.nodes[0];
    if (!target) return;
    const siblings = doc.nodes.filter((n) => n.parentId === target.parentId && visibleIds.has(n.id));
    const ids = siblings.length > 0 ? siblings.map((s) => s.id) : [target.id];
    const sum: MindSummaryItem = {
      id: uid('sum'),
      parentId: target.parentId,
      nodeIds: ids,
      label: '括弧归纳总结'
    };
    commitDoc({ ...doc, summaries: [...(doc.summaries ?? []), sum] });
    setCompMenuOpen(false);
  };

  const contextBarPos = useMemo(() => {
    if (!selectedNode || editingId || !isHand || linkFromId || ctxBarHiddenForId === selectedNode.id) return null;
    const b = boxMap.get(selectedNode.id);
    if (!b) return null;
    const sx = b.x * zoom + pan.x + (b.w * zoom) / 2;
    const sy = b.y * zoom + pan.y;
    const barW = 368;
    const baseLeft = Math.max(12, Math.min(Math.max(12, vpSize.w - barW - 12), sx - barW / 2));
    const baseTop = Math.max(66, Math.min(Math.max(66, vpSize.h - 112), sy < 118 ? sy + b.h * zoom + 14 : sy - 54));
    const left = Math.round(Math.max(8, Math.min(Math.max(8, vpSize.w - 220), baseLeft + (ctxBarOffset?.x ?? 0))));
    const top = Math.round(Math.max(8, Math.min(Math.max(8, vpSize.h - 54), baseTop + (ctxBarOffset?.y ?? 0))));
    return { left, top };
  }, [selectedNode, editingId, isHand, linkFromId, ctxBarHiddenForId, ctxBarOffset, boxMap, zoom, pan, vpSize]);

  const startCtxBarDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const grip = e.currentTarget;
    const pointerId = e.pointerId;
    grip.setPointerCapture(pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const origOffset = ctxBarOffset ?? { x: 0, y: 0 };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      setCtxBarOffset({
        x: Math.round(origOffset.x + (ev.clientX - startX)),
        y: Math.round(origOffset.y + (ev.clientY - startY))
      });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) cleanup();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const canvasBg = themeVariant?.canvas.background ?? (dark ? '#16181D' : '#F6F3EB');
  const canvasDot = themeVariant?.canvas.patternColor ?? (dark ? '#292D38' : '#D6D0C2');
  const dotGap = (themeVariant?.canvas.patternGap ?? 24) * zoom;

  return (
    <div className="editor-shell" style={{ background: canvasBg }} {...mediaDrop(insertMediaWidgets)}>
      {/* 无边界统一交互视口（直接承接节点交互 + 真实压感涂鸦） */}
      <div
        ref={viewportRef}
        className="map-viewport"
        style={{
          backgroundColor: canvasBg,
          touchAction: 'none',
          cursor: isPenToolActive || isLasso ? 'crosshair' : isEraser ? 'cell' : dragState?.kind === 'pan' ? 'grabbing' : 'default'
        }}
        onPointerDownCapture={handlePinchTakeover}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
      >
        {/* 点阵底纹 */}
        <div
          className="map-grid-bg"
          style={{
            backgroundImage: `radial-gradient(${canvasDot} 1.15px, transparent 1.15px)`,
            backgroundSize: `${dotGap}px ${dotGap}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`
          }}
        />

        {/* 世界变换层 */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transformOrigin: '0 0',
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
          }}
        >
          {doc.frames.map((f) => {
            const c = nodeAccentHex({ id: f.id, parentId: null, title: '', x: 0, y: 0, color: f.color }, themeVariant, dark);
            const isSel = selectedFrameId === f.id;
            return (
              <div
                key={f.id}
                onPointerDown={(e) => {
                  if (pointerTool(e.pointerType, activeBrush) !== 'hand' || dragPointer.current !== null || touchPan.current.size) return;
                  e.stopPropagation();
                  setSelectedFrameId(f.id);
                  selectNode(null);
                  startCardDrag(e, { kind: 'frame', frameId: f.id, startX: e.clientX, startY: e.clientY, origX: f.x, origY: f.y });
                }}
                style={{
                  position: 'absolute',
                  left: f.x,
                  top: f.y,
                  width: f.w,
                  height: f.h,
                  borderRadius: 16,
                  border: `${isSel ? 2 : 1.2}px dashed ${c}`,
                  background: dark ? 'rgba(104,155,255,0.07)' : 'rgba(35,81,198,0.045)',
                  padding: '8px 12px'
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, color: c }}>{f.title}</span>
              </div>
            );
          })}

          <svg
            width={6000}
            height={4000}
            style={{ position: 'absolute', left: -2000, top: -2000, overflow: 'visible', pointerEvents: 'none' }}
          >
            <g transform="translate(2000, 2000)">
              {visibleNodes.map((n) => {
                if (!n.parentId) return null;
                const pb = boxMap.get(n.parentId);
                const cb = boxMap.get(n.id);
                if (!pb || !cb) return null;
                const { d, mx, my } = buildTreeBezierPath(pb, cb, doc.layout);
                const hex = nodeAccentHex(n, themeVariant, dark);
                const lw = n.lineW ?? (n.parentId === 'root' ? 2.6 : 2);
                const canClickEdge = !isPenToolActive && !isEraser && !isLasso;
                return (
                  <g key={`e_${n.id}`}>
                    <path
                      d={d}
                      stroke={hex}
                      strokeWidth={lw}
                      strokeDasharray={n.lineDash ? '7 5' : undefined}
                      strokeLinecap="round"
                      fill="none"
                    />
                    {canClickEdge && (
                      <path
                        d={d}
                        stroke="transparent"
                        strokeWidth={18}
                        fill="none"
                        style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setEditingEdge({ kind: 'tree', id: n.id, x: mx, y: my, draft: n.edgeLabel ?? '' });
                        }}
                      >
                        <title>点击连线添加文字或 $公式$</title>
                      </path>
                    )}
                  </g>
                );
              })}

              {doc.relations.map((rel) => {
                const a = boxMap.get(rel.fromId);
                const b = boxMap.get(rel.toId);
                if (!a || !b) return null;
                const { d, lx, ly, x2, y2 } = buildRelationPath(a, b);
                const sel = selectedRelId === rel.id;
                const col = sel ? (dark ? '#689BFF' : '#2351C6') : dark ? '#64748B' : '#94A3B8';
                return (
                  <g
                    key={rel.id}
                    style={{ pointerEvents: !isPenToolActive && !isEraser && !isLasso ? 'auto' : 'none', cursor: 'pointer' }}
                    onPointerDown={(e) => {
                      if (isPenToolActive || isEraser || isLasso) return;
                      e.stopPropagation();
                      setSelectedRelId(rel.id);
                      selectNode(null);
                    }}
                    onDoubleClick={(e) => {
                      if (isPenToolActive || isEraser || isLasso) return;
                      e.stopPropagation();
                      setEditingEdge({ kind: 'rel', id: rel.id, x: lx, y: ly, draft: rel.label ?? '' });
                    }}
                  >
                    <path d={d} stroke="transparent" strokeWidth={16} fill="none" />
                    <path d={d} stroke={col} strokeWidth={sel ? 2.4 : 1.7} strokeDasharray="6 5" fill="none" />
                    {(rel.arrow === 'to' || rel.arrow === 'both') && <circle cx={x2} cy={y2} r={3.5} fill={col} />}
                  </g>
                );
              })}

              {(doc.summaries ?? []).map((sum) => {
                const boxes = sum.nodeIds.map((nid) => boxMap.get(nid)).filter((b): b is NodeBox => Boolean(b));
                if (boxes.length === 0) return null;
                const xRight = Math.max(...boxes.map((b) => b.x + b.w)) + 16;
                const yTop = Math.min(...boxes.map((b) => b.y)) + 4;
                const yBot = Math.max(...boxes.map((b) => b.y + b.h)) - 4;
                const yMid = (yTop + yBot) / 2;
                const bracePath = `M ${xRight} ${yTop} Q ${xRight + 14} ${yTop}, ${xRight + 14} ${(yTop + yMid) / 2} Q ${xRight + 14} ${yMid}, ${xRight + 24} ${yMid} Q ${xRight + 14} ${yMid}, ${xRight + 14} ${(yMid + yBot) / 2} Q ${xRight + 14} ${yBot}, ${xRight} ${yBot}`;
                const strokeCol = dark ? '#EBA329' : '#D98816';
                return (
                  <g key={sum.id} style={{ pointerEvents: !isPenToolActive && !isEraser && !isLasso ? 'auto' : 'none', cursor: 'pointer' }}>
                    <path d={bracePath} fill="none" stroke={strokeCol} strokeWidth={2.2} strokeLinecap="round" />
                    <g
                      transform={`translate(${xRight + 32}, ${yMid - 13})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingEdge({ kind: 'sum', id: sum.id, x: xRight + 68, y: yMid, draft: sum.label });
                      }}
                    >
                      <rect
                        x={0}
                        y={0}
                        width={Math.max(76, sum.label.length * 14 + 20)}
                        height={26}
                        rx={8}
                        fill={dark ? '#2A2314' : '#FEF3C7'}
                        stroke={strokeCol}
                        strokeWidth={1.2}
                      />
                      <text
                        x={10}
                        y={17}
                        fontSize={12}
                        fontWeight={700}
                        fill={dark ? '#FCD34D' : '#92400E'}
                      >
                        {sum.label}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* 树分支连线与关联线内容胶囊（支持文字 + $公式$ 混排且点击编辑） */}
          {visibleNodes.map((n) => {
            if (!n.parentId || !n.edgeLabel?.trim()) return null;
            const pb = boxMap.get(n.parentId);
            const cb = boxMap.get(n.id);
            if (!pb || !cb) return null;
            const { mx, my } = buildTreeBezierPath(pb, cb, doc.layout);
            return (
              <div
                key={`el_${n.id}`}
                className="map-edge-pill"
                style={{ left: mx, top: my }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingEdge({ kind: 'tree', id: n.id, x: mx, y: my, draft: n.edgeLabel ?? '' });
                }}
                title="点击编辑连线内容（支持 $公式$）"
              >
                <RichInlineText
                  text={n.edgeLabel}
                  fontSize={12}
                  onChangeText={(nextLabel) => patchNode(n.id, { edgeLabel: nextLabel || undefined })}
                />
              </div>
            );
          })}

          {doc.relations.map((rel) => {
            if (!rel.label?.trim()) return null;
            const a = boxMap.get(rel.fromId);
            const b = boxMap.get(rel.toId);
            if (!a || !b) return null;
            const { lx, ly } = buildRelationPath(a, b);
            return (
              <div
                key={`rl_${rel.id}`}
                className="map-edge-pill"
                style={{
                  left: lx,
                  top: ly,
                  borderColor: selectedRelId === rel.id ? 'var(--accent)' : undefined
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedRelId(rel.id);
                  setEditingEdge({ kind: 'rel', id: rel.id, x: lx, y: ly, draft: rel.label ?? '' });
                }}
                title="点击编辑关联连线内容（支持 $公式$）"
              >
                <RichInlineText
                  text={rel.label}
                  fontSize={12}
                  onChangeText={(nextLabel) =>
                    commitDoc({
                      ...docRef.current,
                      relations: docRef.current.relations.map((r) => (r.id === rel.id ? { ...r, label: nextLabel } : r))
                    })
                  }
                />
              </div>
            );
          })}

          {/* 连线 / 归纳注记内联浮框 */}
          {editingEdge && (
            <div
              className="map-edge-popover"
              style={{ left: editingEdge.x, top: editingEdge.y }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <input
                ref={editingEdgeInputRef}
                value={editingEdge.draft}
                placeholder="输入连线内容或 $公式$..."
                onChange={(e) => {
                  const val = e.target.value;
                  setEditingEdge((cur) => (cur ? { ...cur, draft: val } : null));
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitEditingEdge(false);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    commitEditingEdge(true);
                  }
                }}
                onBlur={() => commitEditingEdge(false)}
                style={{
                  width: 175,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: 12.5,
                  color: 'var(--text-primary)'
                }}
              />
              <button
                type="button"
                className="pencase-action-btn active"
                style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  commitEditingEdge(false);
                }}
              >
                确定
              </button>
            </div>
          )}

          {/* 自由交互图形 / 媒体视频图片 / 彩色便利贴图层 */}
          <CanvasWidgetsOverlay
            shapes={doc.shapes ?? []}
            mediaItems={doc.mediaItems ?? []}
            files={note.files}
            stickies={doc.stickies ?? []}
            dark={dark}
            interactive={isHand}
            touchDrag
            scale={zoom}
            selected={selectedWidget}
            onSelect={(w) => {
              setSelectedWidget(w);
              if (w) {
                selectNode(null);
                setSelectedFormulaId(null);
              }
            }}
            onChangeShapes={(shapes) => {
              setDoc((d) => {
                const next = { ...d, shapes };
                onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
                return next;
              });
            }}
            onChangeMedia={(mediaItems) => {
              setDoc((d) => {
                const next = { ...d, mediaItems, strokes: moveCardInk(d.strokes, d.mediaItems ?? [], mediaItems) };
                onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
                return next;
              });
            }}
            onChangeStickies={(stickies) => {
              setDoc((d) => {
                const next = { ...d, stickies, strokes: moveCardInk(d.strokes, d.stickies ?? [], stickies) };
                onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
                return next;
              });
            }}
          />

          {visibleNodes.map((n) => {
            const box = boxMap.get(n.id)!;
            const isRoot = n.parentId === null;
            const depth = nodeDepthMap.get(n.id) ?? (isRoot ? 0 : 1);
            const isDeepBranch = depth >= 2 && !n.shape && !n.fill && !n.borderW;
            const isSel = selectedId === n.id;
            const isEdit = editingId === n.id;
            const foldCount = hiddenCounts.get(n.id) ?? 0;
            const accent = nodeAccentHex(n, themeVariant, dark);
            const soft = nodeSoftHex(n, themeVariant, dark);
            const shape = n.shape ?? 'rounded';
            const fill = n.fill ?? (isRoot ? 'solid' : isDeepBranch ? 'none' : 'soft');
            const solid = fill === 'solid';
            const bg =
              isDeepBranch
                ? dark
                  ? 'rgba(30, 33, 40, 0.92)'
                  : 'rgba(255, 255, 255, 0.92)'
                : shape === 'underline' || shape === 'none' || fill === 'none'
                  ? 'transparent'
                  : solid
                    ? accent
                    : n.fill === 'soft'
                      ? soft
                      : dark
                        ? '#1E2128'
                        : '#FFFFFF';

            const borderColor = isSel ? 'var(--accent)' : isDeepBranch ? 'rgba(148, 163, 184, 0.28)' : accent;
            const bw = n.borderW ?? (isRoot ? 0 : isDeepBranch ? 1 : 1.15);
            const cardBorder = shape === 'underline' || shape === 'none'
              ? (isSel ? '2px solid var(--accent)' : 'none')
              : `${isSel ? 2 : bw}px solid ${borderColor}`;

            return (
              <div
                key={n.id}
                data-node-id={n.id}
                className="map-node"
                onPointerDown={(e) => {
                  // 当选中画笔/套索/橡皮或手写笔直书时，事件透传给画布，直接在卡片上方或周围涂鸦！
                  if (pointerTool(e.pointerType, activeBrush) !== 'hand' || dragPointer.current !== null || touchPan.current.size) return;
                  e.stopPropagation();
                  setCtxMoreOpen(false);
                  setSelectedWidget(null);
                  setSelectedFormulaId(null);
                  if (linkFromId && linkFromId !== n.id) {
                    const rel = { id: uid('rel'), fromId: linkFromId, toId: n.id, label: '关联', arrow: 'to' as const };
                    commitDoc({ ...doc, relations: [...doc.relations, rel] });
                    setLinkFromId(null);
                    selectNode(n.id);
                    return;
                  }
                  selectNode(n.id);
                  setCtxBarHiddenForId(null);
                  setSelectedRelId(null);
                  setSelectedFrameId(null);
                  if (!isEdit) {
                    e.preventDefault();
                    startCardDrag(e, {
                      kind: 'node',
                      nodeId: n.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      box,
                      moved: false
                    });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(n.id);
                  setEditingText(n.title);
                }}
                style={{
                  left: box.x,
                  top: box.y,
                  width: box.w,
                  minHeight: box.h,
                  borderRadius: shape === 'pill' ? 999 : shape === 'rect' ? 4 : shape === 'underline' ? 0 : isRoot ? 15 : 12,
                  background: bg,
                  borderTop: cardBorder,
                  borderRight: cardBorder,
                  borderBottom: shape === 'underline' && !isSel ? `2px solid ${accent}` : cardBorder,
                  borderLeft: cardBorder,
                  padding: isRoot ? '11px 18px' : isDeepBranch ? '7px 12px' : '9px 15px',
                  boxShadow: isSel
                    ? '0 0 0 3px rgba(37, 99, 235, 0.16), var(--shadow-card)'
                    : isRoot
                      ? '0 10px 24px rgba(37, 99, 235, 0.18)'
                      : isDeepBranch
                        ? '0 1px 3px rgba(15, 23, 42, 0.04)'
                        : 'var(--shadow-card)',
                  color: n.textColor ?? (solid ? '#FFFFFF' : 'var(--text-primary)')
                }}
              >
                {isSel && !isEdit && (
                  <CardResizeHandles onResize={(e, corner) => {
                    if (pointerTool(e.pointerType, activeBrush) !== 'hand' || dragPointer.current !== null || touchPan.current.size) return;
                    e.preventDefault();
                    e.stopPropagation();
                    startCardDrag(e, { kind: 'node', nodeId: n.id, startX: e.clientX, startY: e.clientY, box, corner, moved: false });
                  }} />
                )}
                {n.imageUrl && (
                  <SmartImage
                    src={n.imageUrl}
                    alt=""
                    style={{ width: '100%', height: 82, objectFit: 'cover', borderRadius: 8, marginBottom: 6 }}
                  />
                )}

                {n.videoUrl && (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{ width: '100%', marginBottom: 6, borderRadius: 8, overflow: 'hidden' }}
                  >
                    <SmartVideoPlayer src={n.videoUrl} style={{ height: 118 }} />
                  </div>
                )}

                {isEdit ? (
                  <input
                    ref={editingInputRef}
                    value={editingText}
                    onFocus={(e) => {
                      editingCursorRef.current = {
                        nodeId: n.id,
                        start: e.currentTarget.selectionStart ?? editingText.length,
                        end: e.currentTarget.selectionEnd ?? editingText.length
                      };
                    }}
                    onSelect={(e) => {
                      editingCursorRef.current = {
                        nodeId: n.id,
                        start: e.currentTarget.selectionStart ?? editingText.length,
                        end: e.currentTarget.selectionEnd ?? editingText.length
                      };
                    }}
                    onKeyUp={(e) => {
                      editingCursorRef.current = {
                        nodeId: n.id,
                        start: e.currentTarget.selectionStart ?? editingText.length,
                        end: e.currentTarget.selectionEnd ?? editingText.length
                      };
                    }}
                    onChange={(e) => {
                      setEditingText(e.target.value);
                      editingCursorRef.current = {
                        nodeId: n.id,
                        start: e.currentTarget.selectionStart ?? e.target.value.length,
                        end: e.currentTarget.selectionEnd ?? e.target.value.length
                      };
                    }}
                    onBlur={commitInlineEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitInlineEdit();
                      else if (e.key === 'Escape') setEditingId(null);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      width: '100%',
                      fontSize: n.fontSize ?? (isRoot ? 17 : 14.5),
                      fontWeight: n.bold || isRoot ? 700 : 500,
                      color: n.textColor ?? (solid ? '#FFFFFF' : 'var(--text-primary)'),
                      background: 'transparent',
                      border: 'none',
                      outline: 'none'
                    }}
                  />
                ) : (
                  <div
                    style={{
                      fontSize: n.fontSize ?? (isRoot ? 17 : 14.5),
                      fontWeight: n.bold || isRoot ? 700 : 500,
                      fontStyle: n.italic ? 'italic' : 'normal',
                      textDecoration: n.underline ? 'underline' : 'none',
                      lineHeight: 1.38,
                      minHeight: 20,
                      wordBreak: 'break-word'
                    }}
                  >
                    {n.title.length > 0 ? (
                      n.title.includes('$') ? (
                        <RichInlineText
                          text={n.title}
                          fontSize={n.fontSize ?? (isRoot ? 17 : 14.5)}
                          onChangeText={(nextTitle) => patchNode(n.id, { title: nextTitle })}
                        />
                      ) : (
                        n.title
                      )
                    ) : isSel ? (
                      <span style={{ display: 'inline-block', width: 2, height: 18, background: 'var(--accent)', verticalAlign: 'middle' }} />
                    ) : null}
                  </div>
                )}

                {n.formula && !isEdit && (
                  <div
                    style={{
                      marginTop: 6,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      maxWidth: '100%',
                      padding: '4px 6px',
                      borderRadius: 9,
                      background: solid ? 'rgba(255,255,255,0.14)' : 'var(--bg-paper)',
                      border: `1px solid ${solid ? 'rgba(255,255,255,0.22)' : 'var(--line-subtle)'}`,
                      cursor: !isEraser && !isLasso ? 'grab' : 'default',
                      touchAction: 'none'
                    }}
                    title="按住可将公式拖出到画布或卡片任意位置；点击内部数字直接编辑"
                    onPointerDown={(e) => detachMapNodeFormulaAndDrag(e, n)}
                  >
                    <DotsSixVertical size={13} weight="bold" style={{ opacity: 0.6, flexShrink: 0 }} />
                    <div style={{ overflowX: 'auto' }}>
                      <EditableMathBox
                        latex={n.formula}
                        editable={!isEraser && !isLasso}
                        fontSize={14}
                        onChangeLatex={(lx) => patchNode(n.id, { formula: lx })}
                      />
                    </div>
                    {!isEraser && !isLasso && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          patchNode(n.id, { formula: undefined });
                        }}
                        title="移除卡片公式"
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: 0.6,
                          flexShrink: 0
                        }}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                )}

                {n.todos && n.todos.length > 0 && (
                  <div
                    style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}
                    onPointerDown={(e) => {
                      if (pointerTool(e.pointerType, activeBrush) === 'hand') e.stopPropagation();
                      else e.preventDefault();
                    }}
                    onClickCapture={(e) => {
                      const type = (e.nativeEvent as PointerEvent).pointerType;
                      if ((type || e.detail > 0) && pointerTool(type || 'mouse', activeBrush) !== 'hand') {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                  >
                    {n.todos.map((td) => (
                      <label
                        key={td.id}
                        className="node-todo-row"
                        style={{
                          cursor: 'pointer',
                          textDecoration: td.checked ? 'line-through' : 'none',
                          opacity: td.checked ? 0.65 : 0.95
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={td.checked}
                          onChange={() =>
                            patchNode(n.id, {
                              todos: n.todos!.map((x) => (x.id === td.id ? { ...x, checked: !x.checked } : x))
                            })
                          }
                        />
                        <span>{td.text}</span>
                      </label>
                    ))}
                  </div>
                )}

                {(n.priority || n.progress !== undefined || n.pdfPage || (n.tags && n.tags.length > 0)) && (
                  <div className="node-meta-chips">
                    {n.tags?.map((tg, tIdx) => (
                      <span
                        key={`${tg}_${tIdx}`}
                        className="node-meta-pill"
                        style={{
                          background: solid ? 'rgba(255,255,255,0.22)' : 'var(--bg-pill)',
                          color: solid ? '#fff' : 'var(--text-secondary)'
                        }}
                      >
                        #{tg}
                      </span>
                    ))}
                    {n.priority && (
                      <span
                        className="node-meta-pill"
                        style={{
                          background: solid ? 'rgba(255,255,255,0.22)' : 'rgba(214,62,73,0.12)',
                          color: solid ? '#fff' : '#d63e49'
                        }}
                      >
                        P{n.priority}
                      </span>
                    )}
                    {n.progress !== undefined && (
                      <span
                        className="node-meta-pill"
                        style={{
                          background: solid ? 'rgba(255,255,255,0.22)' : 'rgba(29,154,108,0.12)',
                          color: solid ? '#fff' : '#1d9a6c'
                        }}
                      >
                        {n.progress}%
                      </span>
                    )}
                    {n.pdfPage && (
                      <button
                        type="button"
                        className="node-meta-pill"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onJumpToPdfPage?.(n.pdfPage!);
                        }}
                        style={{
                          cursor: onJumpToPdfPage ? 'pointer' : 'default',
                          background: solid ? 'rgba(255,255,255,0.24)' : 'var(--accent-soft)',
                          color: solid ? '#fff' : 'var(--accent)'
                        }}
                        title={`跳转至 PDF 第 ${n.pdfPage} 页`}
                      >
                        P.{n.pdfPage}
                      </button>
                    )}
                  </div>
                )}

                {foldCount > 0 && (
                  <button
                    className="fold-count-pill"
                    style={{
                      background: dark ? 'rgba(235,163,41,0.22)' : '#FEF3C7',
                      color: 'var(--star-gold)',
                      border: '1.5px solid var(--star-gold)'
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      patchNode(n.id, { collapsed: false });
                    }}
                    title="点击展开分支"
                  >
                    {foldCount}
                  </button>
                )}

                {isSel && !isEdit && isHand && (
                  <>
                    {/* + 号：按下只拦截事件，松手点击才新建，避免拖边缩放时误按出新卡片 */}
                    <button
                      className="map-port-btn right"
                      title="新增空白子卡片 (Tab)"
                      onPointerDown={(e) => {
                        if (e.pointerType === 'pen') return;
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if ((e.nativeEvent as PointerEvent).pointerType === 'pen') return;
                        addChildCard(n.id);
                      }}
                    >
                      +
                    </button>
                    {n.parentId && (
                      <button
                        className="map-port-btn bottom"
                        title="新增空白同级卡片 (Enter)"
                        onPointerDown={(e) => {
                          if (e.pointerType === 'pen') return;
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if ((e.nativeEvent as PointerEvent).pointerType === 'pen') return;
                          addSiblingCard(n.id);
                        }}
                      >
                        +
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {/* 自由交互公式组件图层：置于卡片层级之上，除橡皮/套索外的任意模式下均可直接拖放与改数 */}
          <FormulaWidgetsLayer
            formulas={doc.formulas ?? []}
            interactive={!isEraser && !isLasso}
            scale={zoom}
            dark={dark}
            selectedId={selectedFormulaId}
            onSelect={(fid) => {
              setSelectedFormulaId(fid);
              if (fid) {
                selectNode(null);
                setSelectedWidget(null);
              }
            }}
            onChange={(formulas) => {
              setDoc((d) => {
                const next = { ...d, formulas };
                onUpdateNote({ mapDoc: next, updatedAt: Date.now() });
                return next;
              });
            }}
            onEditWithModal={(fw) => openInlineMathForWidget(fw.id, fw.latex)}
          />
        </div>

        {/* 统一同画布 perfect-freehand 手写墨迹叠层 */}
        <canvas
          ref={inkCanvasRef}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none'
          }}
        />

        {/* 全局统一三段式顶栏：左标题 · 居中核心创作岛 · 右视图与更多 */}
        <header className="unified-topbar" ref={topbarRef}>
          {!embedded ? (
            <div className="unified-topbar-left" onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" className="icon-round-btn" style={{ width: 30, height: 30 }} onClick={onBack} title="返回书案">
                <ArrowLeft size={16} />
              </button>
              <input
                className="editor-title-input"
                style={{ maxWidth: 168 }}
                value={titleDraft}
                placeholder="未命名导图"
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => onUpdateNote({ title: titleDraft.trim() })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateNote({ title: titleDraft.trim() });
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          ) : (
            <div style={{ width: 8 }} />
          )}

          <div className="unified-tool-island" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="unified-tool-btn"
              onClick={() => addFreeCard()}
              title="新增导图卡片"
            >
              <Plus size={14} weight="bold" />
              <span>卡片</span>
            </button>
            <button
              type="button"
              className={`unified-tool-btn ${compMenuOpen ? 'active' : ''}`}
              onMouseDown={(e) => {
                if (editingId) e.preventDefault();
              }}
              onClick={() => {
                setCompMenuOpen((v) => !v);
                setLayoutOpen(false);
                setTopMoreOpen(false);
              }}
              title="插入图片、视频、便签或总结框"
              aria-expanded={compMenuOpen}
            >
              <Plus size={14} weight="bold" />
              <span>插入</span>
            </button>
          </div>

          <div className="unified-topbar-right" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`icon-round-btn ${searchOpen ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={() => setSearchOpen((v) => !v)}
              title="节点搜索"
            >
              <MagnifyingGlass size={15} />
            </button>
            <button
              type="button"
              className={`icon-round-btn ${layoutOpen ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={() => {
                setLayoutOpen((o) => !o);
                setTopMoreOpen(false);
                setCompMenuOpen(false);
              }}
              title="视图与自动排版"
            >
              <TreeStructure size={15} />
            </button>
            <button
              type="button"
              className={`icon-round-btn ${topMoreOpen ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={() => {
                setTopMoreOpen((o) => !o);
                setLayoutOpen(false);
                setCompMenuOpen(false);
              }}
              title="更多功能与导出"
            >
              <DotsThree size={17} weight="bold" />
            </button>
          </div>
        </header>

        <div ref={topMenusRef} style={{ display: 'contents' }}>
        {/* "+ 插入" 轻量素材与标注面板 */}
        {compMenuOpen && (
          <div
            className="popover-menu"
            style={{ top: 62, left: '50%', transform: 'translateX(-10%)', position: 'absolute', width: 214, padding: 8 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tertiary)', padding: '2px 8px 6px' }}>
              插入画布素材
            </div>
            {onOpenDemoHub && (
              <button
                type="button"
                onClick={() => {
                  setCompMenuOpen(false);
                  onOpenDemoHub();
                }}
                title="输入短口令导入演示动画库里的互动 HTML"
              >
                <Sparkle size={14} weight="duotone" style={{ color: 'var(--accent)' }} />
                <span>口令导入演示</span>
              </button>
            )}
            <HtmlFileChoices files={note.files} onInsert={insertHtmlFile} />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setCompMenuOpen(false);
                const targetId = editingId ?? selectedNode?.id ?? null;
                if (targetId) {
                  openInlineMathForNode(targetId);
                } else {
                  openInlineMathForCanvas();
                }
              }}
              title="原地插入内联或画布公式（无需弹窗）"
            >
              <FunctionIcon size={14} />
              <span>公式</span>
            </button>
            <button
              onClick={() => {
                setCompMenuOpen(false);
                if (onOpenMediaModal) {
                  onOpenMediaModal({
                    mode: 'image',
                    title: '向导图画布插入图片或动图',
                    onApply: (res) => insertMediaWidgets([res])
                  });
                } else {
                  fileInputRef.current?.click();
                }
              }}
            >
              <ImageIcon size={14} />
              <span>插入图片 / 动图</span>
            </button>
            {onOpenMediaModal && (
              <button
                onClick={() => {
                  setCompMenuOpen(false);
                  onOpenMediaModal({
                    mode: 'video',
                    title: '向导图画布插入教学视频窗',
                    onApply: (res) => insertMediaWidgets([res])
                  });
                }}
              >
                <VideoCamera size={14} />
                <span>插入视频播放器</span>
              </button>
            )}
            <button onClick={insertCanvasSticky}>
              <NoteIcon size={14} />
              <span>贴入彩色便利贴</span>
            </button>
            <button
              onClick={() => {
                addFrame();
                setCompMenuOpen(false);
              }}
            >
              <Plus size={14} />
              <span>概念分组框</span>
            </button>
            <button onClick={insertSummaryBracket}>
              <TreeStructure size={14} />
              <span>分支括弧总结 &#123; &#125;</span>
            </button>
          </div>
        )}

        {/* 右上角统一收敛菜单：视图与排版 / 更多设置与导出 */}
        {layoutOpen && (
          <div className="popover-menu" style={{ top: 62, right: 52, position: 'absolute', width: 204 }} onPointerDown={(e) => e.stopPropagation()}>
            <button
              onClick={() => {
                commitDoc({ ...doc, nodes: autoLayoutNodes(doc.nodes, doc.layout ?? 'logic-right') });
                setLayoutOpen(false);
              }}
            >
              <MagicWand size={14} />
              <span>一键自动整理排版</span>
            </button>
            <button onClick={() => { fitAll(); setLayoutOpen(false); }}>
              <CornersOut size={14} />
              <span>适应全图视野</span>
            </button>
            <button onClick={() => { setOutlineOpen((o) => !o); setLayoutOpen(false); }}>
              <TreeStructure size={14} />
              <span>{outlineOpen ? '✓ 隐藏目录大纲' : '显示目录大纲'}</span>
            </button>
            <button onClick={() => { setShowStrokes((s) => !s); setLayoutOpen(false); }}>
              <Eye size={14} />
              <span>{showStrokes ? '✓ 显示手写笔迹' : '显示手写笔迹'}</span>
            </button>
            <div style={{ height: 1, background: 'var(--line-subtle)', margin: '4px 6px' }} />
            {(
              [
                ['logic-right', '右向逻辑图'],
                ['mind-bi', '双侧平衡脑图'],
                ['org-down', '向下组织结构图'],
                ['timeline', '时间轴路线图'],
                ['fishbone', '鱼骨因果分析图'],
                ['free', '自由摆布模式']
              ] as Array<[MapLayout, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  const laid = autoLayoutNodes(doc.nodes, key);
                  commitDoc({ ...doc, layout: key, nodes: laid });
                  setLayoutOpen(false);
                }}
              >
                <span>{(doc.layout ?? 'logic-right') === key ? `✓ ${label}` : label}</span>
              </button>
            ))}
          </div>
        )}

        {topMoreOpen && (
          <div className="popover-menu" style={{ top: 62, right: 14, position: 'absolute', width: 204 }} onPointerDown={(e) => e.stopPropagation()}>
            {shapesCatalog.length > 0 && (
              <button onClick={() => { setTopMoreOpen(false); setShapesOpen(true); setDetailOpen(false); }}>
                <Shapes size={14} />
                <span>图形与立体几何工作台</span>
              </button>
            )}
            <button onClick={() => { setDetailOpen((d) => !d); setShapesOpen(false); setTopMoreOpen(false); }}>
              <SlidersHorizontal size={14} />
              <span>卡片属性与待办详情</span>
            </button>
            <button onClick={() => { setThemeOpen(true); setTopMoreOpen(false); }}>
              <Palette size={14} />
              <span>画布纸纹配色</span>
            </button>
            <button onClick={() => { setGridSnap((g) => !g); setTopMoreOpen(false); }}>
              <GridFour size={14} />
              <span>{gridSnap ? '✓ 网格吸附：开' : '网格吸附：关'}</span>
            </button>
            <div style={{ height: 1, background: 'var(--line-subtle)', margin: '4px 6px' }} />
            <button onClick={() => { exportMindMapPng(titleDraft || '墨图导图', doc, themeVariant, dark); setTopMoreOpen(false); }}>
              <DownloadSimple size={14} />
              <span>导出高清 PNG</span>
            </button>
            <button onClick={() => { exportMindMapSvg(titleDraft || '墨图导图', doc, themeVariant, dark); setTopMoreOpen(false); }}>
              <DownloadSimple size={14} />
              <span>导出无损 SVG</span>
            </button>
            <button onClick={() => { downloadText(`${titleDraft || '墨图导图'}.opml`, mindMapToOpml(titleDraft, doc.nodes)); setTopMoreOpen(false); }}>
              <DownloadSimple size={14} />
              <span>导出 OPML 大纲</span>
            </button>
            <button onClick={() => { downloadText(`${titleDraft || '墨图导图'}.md`, mindMapToMarkdown(titleDraft, doc.nodes)); setTopMoreOpen(false); }}>
              <DownloadSimple size={14} />
              <span>导出 Markdown</span>
            </button>
            {doc.strokes.length > 0 && (
              <button className="danger" onClick={() => { commitDoc({ ...doc, strokes: [] }); setTopMoreOpen(false); }}>
                <Trash size={14} />
                <span>清空全部画布墨迹</span>
              </button>
            )}
          </div>
        )}
        </div>

        {/* 连线引导胶囊 */}
        {linkFromId && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 66,
              transform: 'translateX(-50%)',
              padding: '7px 14px',
              borderRadius: 999,
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              fontSize: 13,
              fontWeight: 600,
              boxShadow: 'var(--shadow-float)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              zIndex: 28
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <ArrowRight size={15} />
            <span>请点选目标卡片完成关联</span>
            <button onClick={() => setLinkFromId(null)} style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.22)', fontSize: 12 }}>
              取消
            </button>
          </div>
        )}

        {/* 关系线编辑 bar */}
        {selectedRelId && isHand && (
          <div className="ctx-float-bar" style={{ left: '50%', top: 68, transform: 'translateX(-50%)' }} onPointerDown={(e) => e.stopPropagation()}>
            <button
              onClick={() => {
                const cur = doc.relations.find((r) => r.id === selectedRelId);
                if (!cur) return;
                const a = boxMap.get(cur.fromId);
                const b = boxMap.get(cur.toId);
                if (!a || !b) return;
                const { lx, ly } = buildRelationPath(a, b);
                setEditingEdge({ kind: 'rel', id: cur.id, x: lx, y: ly, draft: cur.label ?? '' });
              }}
            >
              编辑连线内容
            </button>
            <button
              onClick={() => {
                commitDoc({
                  ...doc,
                  relations: doc.relations.map((r) =>
                    r.id === selectedRelId ? { ...r, arrow: r.arrow === 'to' ? 'both' : r.arrow === 'both' ? 'none' : 'to' } : r
                  )
                });
              }}
            >
              切换箭头
            </button>
            <button style={{ color: 'var(--danger)' }} onClick={deleteSelection}>
              <Trash size={14} />
              <span>删除连线</span>
            </button>
            <button
              type="button"
              className="ctx-bar-close"
              onClick={() => setSelectedRelId(null)}
              title="关闭工具栏"
            >
              <X size={14} weight="bold" />
            </button>
          </div>
        )}

        {/* 精简近场浮条（支持左端拖拽移开、右端 × 一键关闭、点任意空白处自动消失） */}
        {contextBarPos && selectedNode && !inlineMath && (
          <div
            ref={ctxBarRef}
            className="ctx-float-bar"
            style={{ left: contextBarPos.left, top: contextBarPos.top }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="ctx-bar-grip"
              data-ctx-grip
              onPointerDown={startCtxBarDrag}
              title="按住可拖动此浮动工具栏"
            >
              <DotsSixVertical size={14} weight="bold" />
            </button>
            <button onClick={() => setStyleOpen(true)} style={{ fontWeight: 600 }}>
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: '50%',
                  background: nodeAccentHex(selectedNode, themeVariant, dark),
                  display: 'inline-block'
                }}
              />
              <span>样式</span>
            </button>
            <span style={{ width: 1, height: 16, background: 'var(--line-subtle)', margin: '0 2px' }} />
            <button onClick={() => { setEditingId(selectedNode.id); setEditingText(selectedNode.title); }}>
              <PencilSimple size={14} />
              <span>编辑</span>
            </button>
            <button onClick={() => setLinkFromId(selectedNode.id)}>
              <ArrowBendUpRight size={14} />
              <span>连线</span>
            </button>
            {selectedNode.parentId && (
              <button
                onClick={() => {
                  const pb = boxMap.get(selectedNode.parentId!);
                  const cb = boxMap.get(selectedNode.id);
                  if (!pb || !cb) return;
                  const { mx, my } = buildTreeBezierPath(pb, cb, doc.layout);
                  setEditingEdge({ kind: 'tree', id: selectedNode.id, x: mx, y: my, draft: selectedNode.edgeLabel ?? '' });
                }}
                title="在连向此卡片的导图分支线上加文字或 $公式$"
              >
                <PencilSimple size={14} />
                <span>连线加字</span>
              </button>
            )}
            <button
              onClick={() => {
                if (onOpenMediaModal) {
                  onOpenMediaModal({
                    mode: 'any',
                    title: '为当前导图卡片插入图片或视频',
                    onApply: (res) => {
                      if (res.kind === 'video') patchNode(selectedNode.id, { videoUrl: res.src });
                      else if (res.kind === 'image') patchNode(selectedNode.id, { imageUrl: res.src });
                    }
                  });
                } else {
                  fileInputRef.current?.click();
                }
              }}
              title="为当前卡片插入图片或视频"
            >
              <ImageIcon size={14} />
              <span>图片/视频</span>
            </button>
            <span style={{ width: 1, height: 16, background: 'var(--line-subtle)', margin: '0 2px' }} />
            <div style={{ position: 'relative' }}>
              <button onClick={() => setCtxMoreOpen((o) => !o)} style={{ padding: '0 7px' }}>
                <DotsThree size={16} weight="bold" />
              </button>
              {ctxMoreOpen && (
                <div className="popover-menu" style={{ position: 'absolute', right: 0, bottom: 40, top: 'auto' }}>
                  <button
                    onClick={() => {
                      setDetailOpen(true);
                      setShapesOpen(false);
                      setCtxMoreOpen(false);
                    }}
                  >
                    <SlidersHorizontal size={14} />
                    <span>详情、待办与标签</span>
                  </button>
                  <button
                    onClick={() => {
                      patchNode(selectedNode.id, {
                        todos: [...(selectedNode.todos ?? []), { id: uid('ntd'), text: '新建检查项', checked: false }]
                      });
                      setCtxMoreOpen(false);
                    }}
                  >
                    <CheckSquare size={14} />
                    <span>添加卡片待办项</span>
                  </button>
                  <button
                    onClick={() => {
                      insertSummaryBracket();
                      setCtxMoreOpen(false);
                    }}
                  >
                    <TreeStructure size={14} />
                    <span>加分支括弧总结 &#123; &#125;</span>
                  </button>
                  <button onClick={() => { duplicateSelected(); setCtxMoreOpen(false); }}>
                    <Copy size={14} />
                    <span>复制卡片</span>
                  </button>
                  {doc.nodes.some((n) => n.parentId === selectedNode.id) && (
                    <button onClick={() => { patchNode(selectedNode.id, { collapsed: !selectedNode.collapsed }); setCtxMoreOpen(false); }}>
                      <TreeStructure size={14} />
                      <span>{selectedNode.collapsed ? '展开子树' : '折叠子树'}</span>
                    </button>
                  )}
                  <button onClick={() => { focusBranch(selectedNode.id); setCtxMoreOpen(false); }}>
                    <CornersOut size={14} />
                    <span>聚焦当前分支</span>
                  </button>
                  <button className="danger" onClick={() => { deleteSelection(); setCtxMoreOpen(false); }}>
                    <Trash size={14} />
                    <span>删除卡片</span>
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              className="ctx-bar-close"
              data-ctx-close
              onClick={() => setCtxBarHiddenForId(selectedNode.id)}
              title="关闭浮动工具栏（点击空白处同样可取消）"
              aria-label="关闭浮动工具栏"
            >
              <X size={14} weight="bold" />
            </button>
          </div>
        )}

        {/* 套索圈选笔迹 -> 转公式卡 / 建空白卡 / 清除悬浮条 */}
        {(lassoIds.length > 0 || ocrStatusMsg) && (
          <div className="lasso-float-pill" onPointerDown={(e) => e.stopPropagation()}>
            {lassoIds.length > 0 && (
              <>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '0 6px' }}>已圈选 {lassoIds.length} 笔</span>
                <button className="btn-primary" style={{ height: 28, fontSize: 12, padding: '0 10px' }} disabled={ocrBusy} onClick={() => void handleRecognizeLassoToCard()}>
                  <FunctionIcon size={13} weight="bold" />
                  <span>{ocrBusy ? '识别中...' : '识为公式卡'}</span>
                </button>
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                  onClick={() => {
                    const picked = doc.strokes.filter((s) => lassoIds.includes(s.id));
                    const pts = picked.flatMap((s) => s.points);
                    const cx = pts.length ? (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2 - 60 : 200;
                    const cy = pts.length ? (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2 - 20 : 200;
                    addFreeCard(cx, cy);
                    setLassoIds([]);
                  }}
                >
                  <Plus size={12} />
                  <span>转空白卡</span>
                </button>
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                  onClick={() =>
                    commitDoc({
                      ...doc,
                      strokes: doc.strokes.map((s) => (lassoIds.includes(s.id) ? { ...s, color: '#2351C6' } : s))
                    })
                  }
                >
                  群青墨
                </button>
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12, padding: '0 10px', color: 'var(--danger)' }}
                  onClick={() => {
                    commitDoc({ ...doc, strokes: doc.strokes.filter((s) => !lassoIds.includes(s.id)) });
                    setLassoIds([]);
                  }}
                >
                  删除
                </button>
              </>
            )}
            {ocrStatusMsg && <span style={{ fontSize: 12, color: 'var(--accent)', padding: '0 6px' }}>{ocrStatusMsg}</span>}
          </div>
        )}

        {/* 左侧悬浮大纲 */}
        {outlineOpen && (
          <OutlineFloatPanel
            nodes={doc.nodes}
            selectedId={selectedId}
            dark={dark}
            onSelect={focusNode}
            onRename={(id, t) => patchNode(id, { title: t })}
            onClose={() => setOutlineOpen(false)}
          />
        )}

        {/* 悬浮节点检索框 */}
        {searchOpen && (
          <div className="map-detail-drawer" style={{ top: 64, right: 14, bottom: 'auto', width: 290, maxHeight: 320 }} onPointerDown={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <span>检索卡片 ({doc.nodes.length})</span>
              <button className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={() => setSearchOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="drawer-body" style={{ padding: 10, gap: 8 }}>
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="输入关键词、公式或页码..."
                style={{
                  width: '100%',
                  height: 34,
                  borderRadius: 9,
                  border: '1px solid var(--line-strong)',
                  background: 'var(--bg-paper)',
                  color: 'var(--text-primary)',
                  padding: '0 10px',
                  fontSize: 13
                }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 210, overflowY: 'auto' }}>
                {doc.nodes
                  .filter((n) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      n.title.toLowerCase().includes(q) ||
                      (n.formula ?? '').toLowerCase().includes(q) ||
                      (n.body ?? '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 18)
                  .map((n) => (
                    <button key={n.id} type="button" className="tree-row" onClick={() => { selectNode(n.id); focusNode(n.id); }}>
                      <span style={{ width: 7, height: 7, borderRadius: 99, background: nodeAccentHex(n, themeVariant, dark), flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.title || '(空白卡片)'}</span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* 右侧卡片详情抽屉 */}
        {detailOpen && selectedNode && (
          <aside className="map-detail-drawer" onPointerDown={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <span>卡片详情与公式属性</span>
              <button className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={() => setDetailOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="drawer-body">
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>卡片标题（支持 $行内公式$）</div>
                <input
                  value={selectedNode.title}
                  placeholder="输入卡片内容（可留空）"
                  onChange={(e) => patchNode(selectedNode.id, { title: e.target.value })}
                  style={{
                    width: '100%',
                    height: 36,
                    borderRadius: 10,
                    border: '1px solid var(--line-strong)',
                    background: 'var(--bg-paper)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 13.5
                  }}
                />
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>卡片详细批注</div>
                <textarea
                  rows={3}
                  value={selectedNode.body ?? ''}
                  placeholder="补充推导过程、思考或课本摘录..."
                  onChange={(e) => patchNode(selectedNode.id, { body: e.target.value })}
                  style={{
                    width: '100%',
                    borderRadius: 10,
                    border: '1px solid var(--line-subtle)',
                    background: 'var(--bg-paper)',
                    color: 'var(--text-primary)',
                    padding: '8px 10px',
                    fontSize: 12.5,
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* 卡片内多媒体：图片与视频附件 */}
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 6 }}>卡片图片 / 视频挂载</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {onOpenMediaModal && (
                    <>
                      <button
                        type="button"
                        className="pill-tab"
                        style={{ fontSize: 11.5, padding: '4px 9px' }}
                        onClick={() =>
                          onOpenMediaModal({
                            mode: 'image',
                            title: '为节点插入图片',
                            onApply: (res) => patchNode(selectedNode.id, { imageUrl: res.src })
                          })
                        }
                      >
                        {selectedNode.imageUrl ? '更换图片' : '+ 配图'}
                      </button>
                      <button
                        type="button"
                        className="pill-tab"
                        style={{ fontSize: 11.5, padding: '4px 9px' }}
                        onClick={() =>
                          onOpenMediaModal({
                            mode: 'video',
                            title: '为节点挂载视频播放器',
                            onApply: (res) => patchNode(selectedNode.id, { videoUrl: res.src })
                          })
                        }
                      >
                        {selectedNode.videoUrl ? '更换视频' : '+ 视频'}
                      </button>
                    </>
                  )}
                  {selectedNode.imageUrl && (
                    <button
                      type="button"
                      className="pill-tab"
                      style={{ fontSize: 11, color: 'var(--danger)' }}
                      onClick={() => patchNode(selectedNode.id, { imageUrl: undefined })}
                    >
                      移除图片
                    </button>
                  )}
                  {selectedNode.videoUrl && (
                    <button
                      type="button"
                      className="pill-tab"
                      style={{ fontSize: 11, color: 'var(--danger)' }}
                      onClick={() => patchNode(selectedNode.id, { videoUrl: undefined })}
                    >
                      移除视频
                    </button>
                  )}
                </div>
              </div>

              {/* 卡片内待办事项管理 */}
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>卡片内待办清单 ({selectedNode.todos?.length ?? 0})</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
                  {(selectedNode.todos ?? []).map((td) => (
                    <div key={td.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={td.checked}
                        onChange={() =>
                          patchNode(selectedNode.id, {
                            todos: (selectedNode.todos ?? []).map((x) => (x.id === td.id ? { ...x, checked: !x.checked } : x))
                          })
                        }
                      />
                      <input
                        value={td.text}
                        onChange={(e) =>
                          patchNode(selectedNode.id, {
                            todos: (selectedNode.todos ?? []).map((x) => (x.id === td.id ? { ...x, text: e.target.value } : x))
                          })
                        }
                        style={{
                          flex: 1,
                          fontSize: 12,
                          background: 'var(--bg-paper)',
                          border: '1px solid var(--line-subtle)',
                          borderRadius: 6,
                          padding: '3px 6px',
                          color: 'var(--text-primary)'
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          patchNode(selectedNode.id, {
                            todos: (selectedNode.todos ?? []).filter((x) => x.id !== td.id)
                          })
                        }
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={newTodoDraft}
                    onChange={(e) => setNewTodoDraft(e.target.value)}
                    placeholder="新增待办项..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newTodoDraft.trim()) {
                        patchNode(selectedNode.id, {
                          todos: [...(selectedNode.todos ?? []), { id: uid('ntd'), text: newTodoDraft.trim(), checked: false }]
                        });
                        setNewTodoDraft('');
                      }
                    }}
                    style={{
                      flex: 1,
                      height: 30,
                      borderRadius: 8,
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-paper)',
                      padding: '0 8px',
                      fontSize: 12,
                      color: 'var(--text-primary)'
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                    onClick={() => {
                      if (!newTodoDraft.trim()) return;
                      patchNode(selectedNode.id, {
                        todos: [...(selectedNode.todos ?? []), { id: uid('ntd'), text: newTodoDraft.trim(), checked: false }]
                      });
                      setNewTodoDraft('');
                    }}
                  >
                    添加
                  </button>
                </div>
              </div>

              {/* 卡片标签徽章 */}
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>卡片徽章标签</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                  {(selectedNode.tags ?? []).map((tg, i) => (
                    <span
                      key={`${tg}_${i}`}
                      className="pill-tab"
                      style={{ fontSize: 11, padding: '2px 8px', gap: 4 }}
                    >
                      #{tg}
                      <button
                        type="button"
                        onClick={() =>
                          patchNode(selectedNode.id, {
                            tags: (selectedNode.tags ?? []).filter((_, idx) => idx !== i)
                          })
                        }
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={newTagDraft}
                    onChange={(e) => setNewTagDraft(e.target.value)}
                    placeholder="输入标签，如：必考 / 推导..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newTagDraft.trim()) {
                        patchNode(selectedNode.id, {
                          tags: Array.from(new Set([...(selectedNode.tags ?? []), newTagDraft.trim()]))
                        });
                        setNewTagDraft('');
                      }
                    }}
                    style={{
                      flex: 1,
                      height: 30,
                      borderRadius: 8,
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-paper)',
                      padding: '0 8px',
                      fontSize: 12,
                      color: 'var(--text-primary)'
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                    onClick={() => {
                      if (!newTagDraft.trim()) return;
                      patchNode(selectedNode.id, {
                        tags: Array.from(new Set([...(selectedNode.tags ?? []), newTagDraft.trim()]))
                      });
                      setNewTagDraft('');
                    }}
                  >
                    打标签
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>优先级</div>
                  <select
                    value={selectedNode.priority ?? ''}
                    onChange={(e) =>
                      patchNode(selectedNode.id, {
                        priority: e.target.value ? (Number(e.target.value) as 1 | 2 | 3 | 4) : undefined
                      })
                    }
                    style={{
                      width: '100%',
                      height: 34,
                      borderRadius: 9,
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-paper)',
                      color: 'var(--text-primary)',
                      fontSize: 12.5,
                      padding: '0 8px'
                    }}
                  >
                    <option value="">无优先级</option>
                    <option value="1">P1 · 核心重点</option>
                    <option value="2">P2 · 重要</option>
                    <option value="3">P3 · 常规</option>
                    <option value="4">P4 · 拓展</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>
                    掌握度 ({selectedNode.progress ?? 0}%)
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={25}
                    value={selectedNode.progress ?? 0}
                    onChange={(e) => patchNode(selectedNode.id, { progress: Number(e.target.value) })}
                    style={{ width: '100%', marginTop: 6 }}
                  />
                </div>
              </div>

              {selectedNode.pdfPage && (
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--accent-soft)', fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>关联 PDF 第 {selectedNode.pdfPage} 页</div>
                  {selectedNode.pdfQuote && <div style={{ color: 'var(--text-secondary)', marginBottom: 6 }}>{selectedNode.pdfQuote}</div>}
                  {onJumpToPdfPage && (
                    <button type="button" className="btn-primary" style={{ height: 28, fontSize: 11.5, padding: '0 10px' }} onClick={() => onJumpToPdfPage(selectedNode.pdfPage!)}>
                      跳回 PDF 第 {selectedNode.pdfPage} 页
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* 右侧矢量图形工作台抽屉 */}
        {shapesOpen && shapesCatalog.length > 0 && (
          <aside className="map-detail-drawer" onPointerDown={(e) => e.stopPropagation()}>
            <Suspense fallback={<div role="status">正在加载图形…</div>}>
              <ShapeStudioPanel
                shapes={shapesCatalog}
                dark={dark}
                onSelect={insertCanvasShape}
                onClose={() => setShapesOpen(false)}
              />
            </Suspense>
          </aside>
        )}

        {/* 底部右下角缩略图（双分屏时隐藏避免挤占笔盒） */}
        {!embedded && !compact && (
          <div className="minimap-box" onPointerDown={(e) => e.stopPropagation()}>
            <div className="seg-capsule" style={{ padding: '2px 4px', fontSize: 11.5 }}>
              <button onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}>−</button>
              <span style={{ padding: '3px 7px', fontWeight: 600 }}>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}>＋</button>
            </div>
            <div className="minimap-card" onClick={() => fitAll()} title="点击适应全图">
              <svg width="100%" height="100%" viewBox="0 0 140 86" fill="none">
                {visibleNodes.slice(0, 16).map((n) => {
                  const color = nodeAccentHex(n, themeVariant, dark);
                  const mx = Math.max(4, Math.min(116, n.x * 0.13 + 8));
                  const my = Math.max(6, Math.min(72, n.y * 0.14 + 4));
                  return <rect key={n.id} x={mx} y={my} width={n.parentId ? 18 : 24} height={8} rx={3} fill={color} />;
                })}
              </svg>
            </div>
          </div>
        )}

        {/* 底部常驻 Apple PencilKit 拟真立体笔盒（支持四边停靠、折叠，分屏非聚焦侧自动隐藏） */}
        {!hidePenDock && (
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 36 }}>
            <PenCaseDock
              settings={activeBrush}
              onChange={(next) => setBrush(next)}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              dark={dark}
              compact={embedded || compact}
              initialPopoverOpen={initialPenPopoverOpen}
            />
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file || !selectedNode) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                patchNode(selectedNode.id, { imageUrl: reader.result });
              }
            };
            reader.readAsDataURL(file);
            e.target.value = '';
          }}
        />
      </div>

      {styleOpen && selectedNode && (
        <CardStyleModal
          node={selectedNode}
          dark={dark}
          onPatch={(patch) => patchNode(selectedNode.id, patch)}
          onReset={() =>
            patchNode(selectedNode.id, {
              shape: 'rounded',
              fill: selectedNode.parentId === null ? 'solid' : 'soft',
              borderW: selectedNode.parentId === null ? 0 : 1,
              lineDash: false,
              lineW: 2,
              fontSize: undefined,
              bold: false,
              italic: false,
              underline: false,
              textColor: undefined
            })
          }
          onClose={() => setStyleOpen(false)}
        />
      )}

      {themeOpen && (
        <ThemeSwatchModal
          themes={themes}
          activeThemeId={note.themeId}
          dark={dark}
          onSelect={(themeId) => onUpdateNote({ themeId, updatedAt: Date.now() })}
          onClose={() => setThemeOpen(false)}
        />
      )}

      <InlineMathToolbar
        open={Boolean(inlineMath)}
        anchorRect={inlineMath?.anchorRect ?? null}
        latex={inlineMath?.latex ?? ''}
        targetLabel={inlineMath?.mode === 'node-inline' ? '卡片文字公式' : '画布浮动公式'}
        canDetachFloating={inlineMath?.mode === 'node-inline'}
        aiVision={aiVision}
        onChangeLatex={updateInlineMathLatex}
        onDetachFloating={detachInlineMathFloating}
        onClose={() => setInlineMath(null)}
      />
    </div>
  );
};
