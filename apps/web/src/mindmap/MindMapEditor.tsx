import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  Copy,
  Download,
  Eraser,
  Eye,
  FoldHorizontal,
  GitBranch,
  GraduationCap,
  Grid,
  Highlighter,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  ListTree,
  Maximize2,
  MoreHorizontal,
  Palette,
  PanelRight,
  PenTool,
  Plus,
  Redo2,
  Search,
  Shapes,
  Sigma,
  Sparkles,
  SquareDashed,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import {
  InkShapeItem,
  InkStroke,
  MapDocument,
  MapLayout,
  MindFrame,
  MindNode,
  NoteItem,
  SEMANTIC_COLORS,
  SemanticColor,
  ShapeCatalogItem,
  TEXT_INK_COLORS,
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
import { downloadText, uid } from '../store/storage';
import { MathView, RichInlineText } from '../formula/MathView';

interface MindMapEditorProps {
  note: NoteItem;
  themes: ThemeCatalogItem[];
  shapesCatalog?: ShapeCatalogItem[];
  dark: boolean;
  embedded?: boolean;
  externalSyncTick?: number;
  selectedIdOverride?: string | null;
  onSelectNodeId?: (id: string | null) => void;
  onJumpToPdfPage?: (page: number) => void;
  onOpenFormulaStudio?: (opts: { initialLatex: string; initialTab?: 'symbols' | 'handwrite'; onApply: (latex: string) => void }) => void;
  onStartReview?: () => void;
  onBack: () => void;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
}

type EditorMode = 'select' | 'annotate';

export const MindMapEditor: React.FC<MindMapEditorProps> = ({
  note,
  themes,
  shapesCatalog = [],
  dark,
  embedded = false,
  externalSyncTick,
  selectedIdOverride,
  onSelectNodeId,
  onJumpToPdfPage,
  onOpenFormulaStudio,
  onStartReview,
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
  const [undoStack, setUndoStack] = useState<MapDocument[]>([]);
  const [redoStack, setRedoStack] = useState<MapDocument[]>([]);
  const [mode, setMode] = useState<EditorMode>('select');
  const [selectedId, setSelectedId] = useState<string | null>(
    embedded ? null : initialDoc.nodes[0]?.id ?? null
  );
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [linkFromId, setLinkFromId] = useState<string | null>(null);

  const [pan, setPan] = useState<{ x: number; y: number }>(initialDoc.view ? { x: initialDoc.view.panX, y: initialDoc.view.panY } : { x: 40, y: 20 });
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(note.title);

  // 批注笔设置
  const [inkTool, setInkTool] = useState<'fountain' | 'highlighter' | 'eraser'>('fountain');
  const [inkColor, setInkColor] = useState('#E04457');
  const [inkWidth, setInkWidth] = useState(3.2);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);

  const [vpSize, setVpSize] = useState({ w: 1000, h: 660 });
  const [dragState, setDragState] = useState<
    | null
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'node'; nodeId: string; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'frame'; frameId: string; startX: number; startY: number; origX: number; origY: number }
  >(null);

  const themeVariant = useMemo(
    () => resolveThemeVariant(themes, note.themeId, dark ? 'dark' : 'light'),
    [themes, note.themeId, dark]
  );

  useEffect(() => {
    setTitleDraft(note.title);
  }, [note.id, note.title]);

  // 协同分屏学习集外挂同步（PDF 摘录直推导图节点时即时刷新）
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
    onSelectNodeId?.(id);
  };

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

  const commitDoc = (next: MapDocument) => {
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
  const boxMap = useMemo(() => {
    const m = new Map<string, NodeBox>();
    visibleNodes.forEach((n) => m.set(n.id, measureNodeBox(n)));
    return m;
  }, [visibleNodes]);

  const selectedNode = doc.nodes.find((n) => n.id === selectedId) ?? null;

  // 新建子卡片（保持彻底空白，绝不填入默认字样，方便连续搭树）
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
    setSelectedId(child.id);
    setSelectedRelId(null);
    setSelectedFrameId(null);
    setEditingId(null);
  };

  // 新建同级卡片（同样保持彻底空白）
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
    setSelectedId(sib.id);
    setEditingId(null);
  };

  const addFreeCard = () => {
    const cx = (vpSize.w / 2 - pan.x) / zoom - 64;
    const cy = (vpSize.h / 2 - pan.y) / zoom - 22;
    const free: MindNode = {
      id: uid('node'),
      parentId: null,
      title: '',
      x: Math.round(cx),
      y: Math.round(cy),
      color: SEMANTIC_COLORS[doc.nodes.length % SEMANTIC_COLORS.length].key
    };
    commitDoc({ ...doc, nodes: [...doc.nodes, free] });
    setSelectedId(free.id);
    setEditingId(free.id);
    setEditingText('');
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
    const f: MindFrame = { id: uid('frm'), title: '分组容器', x: Math.round(x), y: Math.round(y), w, h, color: 'sky' };
    commitDoc({ ...doc, frames: [...doc.frames, f] });
    setSelectedFrameId(f.id);
  };

  const patchNode = (id: string, patch: Partial<MindNode>) => {
    const nextNodes = doc.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    commitDoc({ ...doc, nodes: nextNodes });
  };

  const commitInlineEdit = () => {
    if (!editingId) return;
    const targetId = editingId;
    const clean = editingText.trim();
    setEditingId(null);
    const target = doc.nodes.find((n) => n.id === targetId);
    if (!target) return;

    const nextNodes = doc.nodes.map((n) => (n.id === targetId ? { ...n, title: clean } : n));
    const isRoot = target.parentId === null && doc.nodes[0]?.id === target.id;
    const untitled = !note.title || note.title === '未命名' || note.title === '未命名导图';
    const nextDoc = { ...doc, nodes: nextNodes };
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
    // 禁止删除唯一的根卡片，改为清空内容
    if (doc.nodes.length === 1) {
      patchNode(target.id, { title: '', body: '', imageUrl: undefined });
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
    setSelectedId(target.parentId && !toRemove.has(target.parentId) ? target.parentId : remNodes[0]?.id ?? null);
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
    setSelectedId(clone.id);
  };

  const fitAll = (focusIds?: string[]) => {
    const targets = focusIds?.length
      ? visibleNodes.filter((n) => focusIds.includes(n.id))
      : visibleNodes;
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
      maxY = Math.max(maxY, b.y + b.h);
    });
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const leftPad = outlineOpen ? 304 : 60;
    const availW = Math.max(240, vpSize.w - leftPad - 60);
    const availH = Math.max(200, vpSize.h - 120);
    const nextZoom = Math.min(1.4, Math.max(0.35, Math.min(availW / bw, availH / bh)));
    const nextPanX = leftPad + (availW - bw * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = 48 + (availH - bh * nextZoom) / 2 - minY * nextZoom;
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
  };

  const focusNode = (id: string) => {
    setSelectedId(id);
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

  // 键盘快捷键（Tab 子级，Enter 同级，F2 编辑，Delete 删除，Ctrl+Z 撤销）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mode !== 'select' || !selectedId) return;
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
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setEditingId(selectedId);
        setEditingText((selectedNode?.title ?? '') + e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // 批注笔迹 Canvas 重绘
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
    doc.strokes.forEach((s) => drawInkStroke(ctx, s));
    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current);
    }
    ctx.restore();
  };

  useEffect(() => {
    redrawOverlayStrokes();
  });

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setCtxMoreOpen(false);
    setTopMoreOpen(false);
    if (mode === 'annotate') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = e.currentTarget.getBoundingClientRect();
      const wx = (e.clientX - rect.left - pan.x) / zoom;
      const wy = (e.clientY - rect.top - pan.y) / zoom;
      const wp = e.pressure && e.pressure > 0 ? e.pressure : 0.6;
      if (inkTool === 'eraser') {
        const rem = doc.strokes.filter((s) => !hitTestStroke(s, wx, wy, 18 / zoom));
        if (rem.length !== doc.strokes.length) {
          commitDoc({ ...doc, strokes: rem });
        }
        return;
      }
      activeStrokeRef.current = {
        id: uid('mk'),
        tool: inkTool,
        color: inkColor,
        width: inkTool === 'highlighter' ? Math.max(18, inkWidth * 4.5) : inkWidth,
        points: [{ x: wx, y: wy, p: wp }]
      };
      redrawOverlayStrokes();
      return;
    }

    setSelectedId(null);
    setSelectedRelId(null);
    setSelectedFrameId(null);
    setLinkFromId(null);
    setDragState({ kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode === 'annotate') {
      const rect = e.currentTarget.getBoundingClientRect();
      const wx = (e.clientX - rect.left - pan.x) / zoom;
      const wy = (e.clientY - rect.top - pan.y) / zoom;
      if (inkTool === 'eraser' && e.buttons > 0) {
        const rem = doc.strokes.filter((s) => !hitTestStroke(s, wx, wy, 18 / zoom));
        if (rem.length !== doc.strokes.length) {
          commitDoc({ ...doc, strokes: rem });
        }
        return;
      }
      if (!activeStrokeRef.current) return;
      activeStrokeRef.current.points.push({ x: wx, y: wy, p: e.pressure && e.pressure > 0 ? e.pressure : 0.6 });
      redrawOverlayStrokes();
      return;
    }

    if (!dragState) return;
    if (dragState.kind === 'pan') {
      setPan({
        x: dragState.origX + (e.clientX - dragState.startX),
        y: dragState.origY + (e.clientY - dragState.startY)
      });
    } else if (dragState.kind === 'node') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      const snap = (val: number) => (gridSnap ? Math.round(val / 8) * 8 : Math.round(val));
      const nx = snap(dragState.origX + dx);
      const ny = snap(dragState.origY + dy);
      setDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === dragState.nodeId ? { ...n, x: nx, y: ny } : n))
      }));
    } else if (dragState.kind === 'frame') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        frames: prev.frames.map((f) =>
          f.id === dragState.frameId ? { ...f, x: Math.round(dragState.origX + dx), y: Math.round(dragState.origY + dy) } : f
        )
      }));
    }
  };

  const handleViewportPointerUp = () => {
    if (mode === 'annotate') {
      if (activeStrokeRef.current) {
        const s = activeStrokeRef.current;
        activeStrokeRef.current = null;
        commitDoc({ ...doc, strokes: [...doc.strokes, s] });
      }
      return;
    }
    if (dragState && (dragState.kind === 'node' || dragState.kind === 'frame')) {
      onUpdateNote({ mapDoc: doc, updatedAt: Date.now() });
    }
    setDragState(null);
  };

  // 计算近场悬浮条坐标
  const contextBarPos = useMemo(() => {
    if (!selectedNode || editingId || mode !== 'select' || linkFromId) return null;
    const b = boxMap.get(selectedNode.id);
    if (!b) return null;
    const sx = b.x * zoom + pan.x + (b.w * zoom) / 2;
    const sy = b.y * zoom + pan.y;
    const barW = 368;
    const left = Math.max(14, Math.min(vpSize.w - barW - 14, sx - barW / 2));
    const top = sy < 72 ? sy + b.h * zoom + 16 : sy - 54;
    return { left: Math.round(left), top: Math.max(12, Math.min(vpSize.h - 60, Math.round(top))) };
  }, [selectedNode, editingId, mode, linkFromId, boxMap, zoom, pan, vpSize]);

  const canvasBg = themeVariant?.canvas.background ?? (dark ? '#151820' : '#F7F6F2');
  const canvasDot = themeVariant?.canvas.patternColor ?? (dark ? '#262C3A' : '#D9D5C9');
  const dotGap = (themeVariant?.canvas.patternGap ?? 24) * zoom;

  return (
    <div className="editor-shell">
      {/* ★ 唯一单行 50px 顶部控制栏 */}
      <header className="editor-topbar">
        <div className="editor-left">
          {!embedded && (
            <button className="icon-round-btn" onClick={onBack} title="返回首页">
              <ChevronLeft size={20} />
            </button>
          )}
          <GitBranch size={17} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          {!embedded ? (
            <input
              className="editor-title-input"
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
          ) : (
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
              思维导图
            </span>
          )}
          {!embedded && <span className="saved-chip">已自动保存</span>}
        </div>

        {/* 居中 [导图 | 批注] 模式分段胶囊 */}
        <div className="seg-capsule">
          <button className={mode === 'select' ? 'active' : ''} onClick={() => setMode('select')}>
            导图
          </button>
          <button className={mode === 'annotate' ? 'active' : ''} onClick={() => { setMode('annotate'); setEditingId(null); }}>
            批注
          </button>
        </div>

        <div className="editor-right">
          <button className="icon-round-btn" disabled={undoStack.length === 0} onClick={handleUndo} title="撤销 (Ctrl+Z)">
            <Undo2 size={17} />
          </button>
          <button className="icon-round-btn" disabled={redoStack.length === 0} onClick={handleRedo} title="重做 (Ctrl+Shift+Z)">
            <Redo2 size={17} />
          </button>
          <button
            className={`icon-round-btn ${searchOpen ? 'active' : ''}`}
            onClick={() => setSearchOpen((v) => !v)}
            title="节点搜索"
          >
            <Search size={16} />
          </button>
          <div style={{ position: 'relative' }}>
            <button
              className={`top-label-btn ${layoutOpen ? 'active' : ''}`}
              onClick={() => setLayoutOpen((o) => !o)}
              title="切换导图布局结构"
            >
              <LayoutGrid size={15} />
              <span>布局</span>
            </button>
            {layoutOpen && (
              <div className="popover-menu" style={{ top: 44, right: 160, position: 'fixed' }} onPointerDown={(e) => e.stopPropagation()}>
                {(
                  [
                    ['logic-right', '右向逻辑图'],
                    ['mind-bi', '双侧平衡脑图'],
                    ['org-down', '向下组织结构图'],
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
          </div>
          <button
            className={`top-label-btn ${detailOpen ? 'active' : ''}`}
            onClick={() => { setDetailOpen((d) => !d); setShapesOpen(false); }}
            title="卡片详情、公式与学习进度"
          >
            <PanelRight size={15} />
            <span>详情</span>
          </button>
          {shapesCatalog.length > 0 && (
            <button
              className={`icon-round-btn ${shapesOpen ? 'active' : ''}`}
              onClick={() => { setShapesOpen((s) => !s); setDetailOpen(false); }}
              title="标准矢量图形库"
            >
              <Shapes size={16} />
            </button>
          )}
          {onStartReview && (
            <button className="top-label-btn" onClick={onStartReview} title="挖空记忆与闪卡复习">
              <GraduationCap size={15} />
              <span>复习</span>
            </button>
          )}
          <button className={`top-label-btn ${outlineOpen ? 'active' : ''}`} onClick={() => setOutlineOpen((o) => !o)}>
            <ListTree size={15} />
            <span>大纲</span>
          </button>
          <button className="top-label-btn" onClick={() => setThemeOpen(true)}>
            <Palette size={15} />
            <span>主题</span>
          </button>
          <div style={{ position: 'relative' }}>
            <button
              className={`icon-round-btn ${exportOpen ? 'active' : ''}`}
              onClick={() => setExportOpen((o) => !o)}
              title="导出导图 (.png / .svg / .opml / .md)"
            >
              <Download size={17} />
            </button>
            {exportOpen && (
              <div className="popover-menu" style={{ top: 44, right: 48, position: 'fixed' }} onPointerDown={(e) => e.stopPropagation()}>
                <button onClick={() => { exportMindMapPng(titleDraft || '墨图导图', doc, themeVariant, dark); setExportOpen(false); }}>
                  <span>导出高清 PNG 位图</span>
                </button>
                <button onClick={() => { exportMindMapSvg(titleDraft || '墨图导图', doc, themeVariant, dark); setExportOpen(false); }}>
                  <span>导出矢量 SVG</span>
                </button>
                <button onClick={() => { downloadText(`${titleDraft || '墨图导图'}.opml`, mindMapToOpml(titleDraft, doc.nodes)); setExportOpen(false); }}>
                  <span>导出 OPML 2.0 大纲</span>
                </button>
                <button onClick={() => { downloadText(`${titleDraft || '墨图导图'}.md`, mindMapToMarkdown(titleDraft, doc.nodes)); setExportOpen(false); }}>
                  <span>导出 Markdown 大纲</span>
                </button>
              </div>
            )}
          </div>
          <div style={{ position: 'relative' }}>
            <button className="icon-round-btn" onClick={() => setTopMoreOpen((o) => !o)} title="画布选项">
              <MoreHorizontal size={17} />
            </button>
            {topMoreOpen && (
              <div className="popover-menu" style={{ top: 44, right: 14, position: 'fixed' }} onPointerDown={(e) => e.stopPropagation()}>
                <button onClick={() => { setGridSnap((g) => !g); setTopMoreOpen(false); }}>
                  <Grid size={14} />
                  <span>{gridSnap ? '✓ 网格吸附：开' : '网格吸附：关'}</span>
                </button>
                <button onClick={() => { setShowStrokes((s) => !s); setTopMoreOpen(false); }}>
                  <Eye size={14} />
                  <span>{showStrokes ? '✓ 显示手写批注层' : '显示手写批注层'}</span>
                </button>
                <button onClick={() => { fitAll(); setTopMoreOpen(false); }}>
                  <Maximize2 size={14} />
                  <span>适应全图视图</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 无边界视口 */}
      <div
        ref={viewportRef}
        className="map-viewport"
        style={{ backgroundColor: canvasBg, cursor: mode === 'annotate' ? 'crosshair' : dragState?.kind === 'pan' ? 'grabbing' : 'default' }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.08 : 0.92;
            setZoom((z) => Number(Math.max(0.35, Math.min(2.2, z * factor)).toFixed(2)));
          } else {
            setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
          }
        }}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
      >
        {/* 缩放跟随点阵底纹 */}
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
          {/* 分组容器 */}
          {doc.frames.map((f) => {
            const c = nodeAccentHex({ id: f.id, parentId: null, title: '', x: 0, y: 0, color: f.color }, themeVariant, dark);
            const isSel = selectedFrameId === f.id;
            return (
              <div
                key={f.id}
                onPointerDown={(e) => {
                  if (mode !== 'select') return;
                  e.stopPropagation();
                  setSelectedFrameId(f.id);
                  setSelectedId(null);
                  setDragState({ kind: 'frame', frameId: f.id, startX: e.clientX, startY: e.clientY, origX: f.x, origY: f.y });
                }}
                style={{
                  position: 'absolute',
                  left: f.x,
                  top: f.y,
                  width: f.w,
                  height: f.h,
                  borderRadius: 16,
                  border: `${isSel ? 2 : 1.2}px dashed ${c}`,
                  background: dark ? 'rgba(96,165,250,0.07)' : 'rgba(36,91,219,0.05)',
                  padding: '8px 12px'
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, color: c }}>{f.title}</span>
              </div>
            );
          })}

          {/* SVG 贝塞尔树线与关系线 */}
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
                const { d } = buildTreeBezierPath(pb, cb, doc.layout);
                const hex = nodeAccentHex(n, themeVariant, dark);
                const lw = n.lineW ?? (n.parentId === 'root' ? 2.6 : 2);
                return (
                  <path
                    key={`e_${n.id}`}
                    d={d}
                    stroke={hex}
                    strokeWidth={lw}
                    strokeDasharray={n.lineDash ? '7 5' : undefined}
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}

              {doc.relations.map((rel) => {
                const a = boxMap.get(rel.fromId);
                const b = boxMap.get(rel.toId);
                if (!a || !b) return null;
                const { d, lx, ly, x2, y2 } = buildRelationPath(a, b);
                const sel = selectedRelId === rel.id;
                const col = sel ? (dark ? '#60A5FA' : '#245BDB') : dark ? '#64748B' : '#94A3B8';
                return (
                  <g
                    key={rel.id}
                    style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedRelId(rel.id);
                      setSelectedId(null);
                    }}
                  >
                    <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
                    <path d={d} stroke={col} strokeWidth={sel ? 2.4 : 1.7} strokeDasharray="6 5" fill="none" />
                    {(rel.arrow === 'to' || rel.arrow === 'both') && (
                      <circle cx={x2} cy={y2} r={3.5} fill={col} />
                    )}
                    {rel.label && (
                      <g transform={`translate(${lx}, ${ly})`}>
                        <rect x={-38} y={-11} width={76} height={22} rx={11} fill={dark ? '#1E232D' : '#FFFFFF'} stroke={col} />
                        <text x={0} y={4} textAnchor="middle" fontSize={11.5} fill={dark ? '#EDF0F5' : '#475569'}>
                          {rel.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
              {(doc.shapes ?? []).map((shp) => (
                <g
                  key={shp.id}
                  transform={`translate(${shp.x}, ${shp.y})`}
                  style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    commitDoc({ ...doc, shapes: (doc.shapes ?? []).filter((x) => x.id !== shp.id) });
                  }}
                >
                  <svg width={shp.w} height={shp.h} viewBox={shp.viewBox}>
                    {shp.paths.map((p, idx) => (
                      <path
                        key={idx}
                        d={p.d}
                        fill={dark ? 'rgba(96,165,250,0.12)' : 'rgba(36,91,219,0.08)'}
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
                      fill={dark ? '#EDF0F5' : '#17191E'}
                    >
                      {shp.label}
                    </text>
                  )}
                </g>
              ))}
            </g>
          </svg>

          {/* 导图卡片列表 */}
          {visibleNodes.map((n) => {
            const box = boxMap.get(n.id)!;
            const isRoot = n.parentId === null;
            const isSel = selectedId === n.id && mode === 'select';
            const isEdit = editingId === n.id;
            const foldCount = hiddenCounts.get(n.id) ?? 0;
            const accent = nodeAccentHex(n, themeVariant, dark);
            const soft = nodeSoftHex(n, themeVariant, dark);
            const shape = n.shape ?? 'rounded';
            const fill = n.fill ?? (isRoot ? 'solid' : 'soft');
            const solid = fill === 'solid';
            const bg =
              shape === 'underline' || shape === 'none' || fill === 'none'
                ? 'transparent'
                : solid
                  ? accent
                  : n.fill === 'soft'
                    ? soft
                    : dark
                      ? '#1E232D'
                      : '#FFFFFF';

            const borderColor = isSel ? 'var(--accent)' : solid ? accent : accent;
            const bw = n.borderW ?? (isRoot ? 0 : 1.4);

            return (
              <div
                key={n.id}
                className="map-node"
                onPointerDown={(e) => {
                  if (mode !== 'select') return;
                  e.stopPropagation();
                  setCtxMoreOpen(false);
                  if (linkFromId && linkFromId !== n.id) {
                    const rel = { id: uid('rel'), fromId: linkFromId, toId: n.id, label: '关联', arrow: 'to' as const };
                    commitDoc({ ...doc, relations: [...doc.relations, rel] });
                    setLinkFromId(null);
                    setSelectedId(n.id);
                    return;
                  }
                  setSelectedId(n.id);
                  onSelectNodeId?.(n.id);
                  setSelectedRelId(null);
                  setSelectedFrameId(null);
                }}
                onDoubleClick={(e) => {
                  if (mode !== 'select') return;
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
                  border:
                    shape === 'underline' || shape === 'none'
                      ? isSel
                        ? '2px solid var(--accent)'
                        : 'none'
                      : `${isSel ? 2 : bw}px solid ${borderColor}`,
                  borderBottom: shape === 'underline' && !isSel ? `2.5px solid ${accent}` : undefined,
                  padding: isRoot ? '11px 20px' : '9px 16px 9px 18px',
                  boxShadow: isSel
                    ? '0 0 0 5px rgba(36,91,219,0.16), 0 8px 22px rgba(36,91,219,0.16)'
                    : isRoot
                      ? '0 10px 26px rgba(36,91,219,0.24)'
                      : 'var(--shadow-card)',
                  color: n.textColor ?? (solid ? '#FFFFFF' : 'var(--text-primary)')
                }}
              >
                {/* 非实心非下划线卡片左侧色条 */}
                {!solid && shape !== 'underline' && shape !== 'none' && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 2,
                      top: 8,
                      bottom: 8,
                      width: 3.5,
                      borderRadius: 2,
                      background: accent
                    }}
                  />
                )}

                {n.imageUrl && (
                  <img
                    src={n.imageUrl}
                    alt=""
                    style={{
                      width: '100%',
                      height: 82,
                      objectFit: 'cover',
                      borderRadius: 8,
                      marginBottom: 6
                    }}
                  />
                )}

                {isEdit ? (
                  <input
                    autoFocus
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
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
                    {/* 空卡片选中时显示细光标提示可输入，彻底无默认占位字；支持行内 $LaTeX$、卡内公式与 PDF 跳回胶囊 */}
                    {n.title.length > 0 ? (
                      n.title.includes('$') ? <RichInlineText text={n.title} /> : n.title
                    ) : isSel ? (
                      <span style={{ display: 'inline-block', width: 2, height: 18, background: 'var(--accent)', verticalAlign: 'middle' }} />
                    ) : null}
                  </div>
                )}

                {n.formula && !isEdit && (
                  <div style={{ marginTop: 4, overflowX: 'auto', fontSize: 13 }}>
                    <MathView latex={n.formula} />
                  </div>
                )}

                {(n.priority || n.progress !== undefined || n.pdfPage || n.flashcard) && (
                  <div className="node-meta-chips">
                    {n.priority && (
                      <span className="node-meta-pill" style={{ background: solid ? 'rgba(255,255,255,0.22)' : 'rgba(224,68,87,0.14)', color: solid ? '#fff' : '#e04457' }}>
                        P{n.priority}
                      </span>
                    )}
                    {n.progress !== undefined && (
                      <span className="node-meta-pill" style={{ background: solid ? 'rgba(255,255,255,0.22)' : 'rgba(28,168,114,0.14)', color: solid ? '#fff' : '#1ca872' }}>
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
                    {n.flashcard && (
                      <span className="node-meta-pill" style={{ background: solid ? 'rgba(255,255,255,0.22)' : 'rgba(229,153,23,0.16)', color: solid ? '#fff' : 'var(--star-gold)' }}>
                        ★ 闪卡
                      </span>
                    )}
                  </div>
                )}

                {/* 折叠子孙计数气泡 */}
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

                {/* 选中态操作把手：左侧 3 点细胶囊拖动手柄 + 右 + 子级 + 底 + 同级 */}
                {isSel && !isEdit && (
                  <>
                    <div
                      className="map-grip-pill"
                      title="拖动调整节点位置"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          kind: 'node',
                          nodeId: n.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: n.x,
                          origY: n.y
                        });
                      }}
                    >
                      <span />
                      <span />
                      <span />
                    </div>
                    <button
                      className="map-port-btn right"
                      title="新增空白子卡片 (Tab)"
                      onPointerDown={(e) => {
                        e.stopPropagation();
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
                          e.stopPropagation();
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
        </div>

        {/* 手写批注叠层 Canvas */}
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

        {/* 连线引导提示胶囊 */}
        {linkFromId && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 16,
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
            <span>请点击另一张卡片以建立关系连线</span>
            <button
              onClick={() => setLinkFromId(null)}
              style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.22)', fontSize: 12 }}
            >
              取消
            </button>
          </div>
        )}

        {/* 选中关系线快捷条 */}
        {selectedRelId && mode === 'select' && (
          <div
            className="ctx-float-bar"
            style={{ left: '50%', top: 18, transform: 'translateX(-50%)' }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => {
                const cur = doc.relations.find((r) => r.id === selectedRelId);
                const nextLabel = window.prompt('关系标签（留空可清除）：', cur?.label ?? '');
                if (nextLabel !== null) {
                  commitDoc({
                    ...doc,
                    relations: doc.relations.map((r) => (r.id === selectedRelId ? { ...r, label: nextLabel.trim() } : r))
                  });
                }
              }}
            >
              编辑标签
            </button>
            <button
              onClick={() => {
                commitDoc({
                  ...doc,
                  relations: doc.relations.map((r) =>
                    r.id === selectedRelId
                      ? { ...r, arrow: r.arrow === 'to' ? 'both' : r.arrow === 'both' ? 'none' : 'to' }
                      : r
                  )
                });
              }}
            >
              切换箭头
            </button>
            <button style={{ color: 'var(--danger)' }} onClick={deleteSelection}>
              <Trash2 size={14} />
              <span>删除连线</span>
            </button>
          </div>
        )}

        {/* ★ 6 项精简近场浮条（不遮挡周围分支） */}
        {contextBarPos && selectedNode && (
          <div
            className="ctx-float-bar"
            style={{ left: contextBarPos.left, top: contextBarPos.top }}
            onPointerDown={(e) => e.stopPropagation()}
          >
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
              <span>✎ 编辑</span>
            </button>
            <button onClick={() => setLinkFromId(selectedNode.id)}>
              <span>↗ 连线</span>
            </button>
            <button onClick={() => setMode('annotate')}>
              <span>✍ 批注</span>
            </button>
            <button onClick={() => fileInputRef.current?.click()} title="插入图片到卡片">
              <ImageIcon size={14} />
              <span>图片</span>
            </button>
            <span style={{ width: 1, height: 16, background: 'var(--line-subtle)', margin: '0 2px' }} />
            <div style={{ position: 'relative' }}>
              <button onClick={() => setCtxMoreOpen((o) => !o)} style={{ padding: '0 7px' }}>
                <MoreHorizontal size={15} />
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
                    <PanelRight size={14} />
                    <span>卡片详情与进度</span>
                  </button>
                  {onOpenFormulaStudio && (
                    <button
                      onClick={() => {
                        setCtxMoreOpen(false);
                        onOpenFormulaStudio({
                          initialLatex: selectedNode.formula ?? '',
                          initialTab: 'handwrite',
                          onApply: (latex) => patchNode(selectedNode.id, { formula: latex || undefined })
                        });
                      }}
                    >
                      <Sigma size={14} />
                      <span>编辑 / 手写识别公式</span>
                    </button>
                  )}
                  <button onClick={() => { duplicateSelected(); setCtxMoreOpen(false); }}>
                    <Copy size={14} />
                    <span>复制卡片</span>
                  </button>
                  {doc.nodes.some((n) => n.parentId === selectedNode.id) && (
                    <button onClick={() => { patchNode(selectedNode.id, { collapsed: !selectedNode.collapsed }); setCtxMoreOpen(false); }}>
                      <FoldHorizontal size={14} />
                      <span>{selectedNode.collapsed ? '展开子树' : '折叠子树'}</span>
                    </button>
                  )}
                  <button onClick={() => { focusBranch(selectedNode.id); setCtxMoreOpen(false); }}>
                    <Maximize2 size={14} />
                    <span>聚焦当前分支</span>
                  </button>
                  <button className="danger" onClick={() => { deleteSelection(); setCtxMoreOpen(false); }}>
                    <Trash2 size={14} />
                    <span>删除</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 左侧悬浮圆角大纲 */}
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
          <div
            className="map-detail-drawer"
            style={{ top: 14, right: 14, bottom: 'auto', width: 290, maxHeight: 320 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <span>搜索导图卡片 ({doc.nodes.length})</span>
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
                    <button
                      key={n.id}
                      type="button"
                      className="tree-row"
                      onClick={() => {
                        selectNode(n.id);
                        focusNode(n.id);
                      }}
                    >
                      <span style={{ width: 7, height: 7, borderRadius: 99, background: nodeAccentHex(n, themeVariant, dark), flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {n.title || '(空白卡片)'}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* 右侧卡片详情、公式与学习属性抽屉 */}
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
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>专属数学公式 (LaTeX)</span>
                  {onOpenFormulaStudio && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="pill-tab"
                        style={{ fontSize: 11, padding: '2px 7px' }}
                        onClick={() =>
                          onOpenFormulaStudio({
                            initialLatex: selectedNode.formula ?? '',
                            initialTab: 'symbols',
                            onApply: (latex) => patchNode(selectedNode.id, { formula: latex || undefined })
                          })
                        }
                      >
                        符号盘
                      </button>
                      <button
                        type="button"
                        className="pill-tab"
                        style={{ fontSize: 11, padding: '2px 7px' }}
                        onClick={() =>
                          onOpenFormulaStudio({
                            initialLatex: selectedNode.formula ?? '',
                            initialTab: 'handwrite',
                            onApply: (latex) => patchNode(selectedNode.id, { formula: latex || undefined })
                          })
                        }
                      >
                        手写识别
                      </button>
                    </div>
                  )}
                </div>
                {selectedNode.formula && (
                  <div style={{ padding: 8, borderRadius: 10, background: 'var(--bg-paper)', border: '1px solid var(--line-subtle)', marginBottom: 6, overflowX: 'auto' }}>
                    <MathView latex={selectedNode.formula} displayMode />
                  </div>
                )}
                <input
                  value={selectedNode.formula ?? ''}
                  placeholder="输入 LaTeX 或点击上方符号盘/手写识别"
                  onChange={(e) => patchNode(selectedNode.id, { formula: e.target.value || undefined })}
                  style={{
                    width: '100%',
                    height: 34,
                    borderRadius: 9,
                    border: '1px solid var(--line-subtle)',
                    background: 'var(--bg-paper)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 12.5,
                    fontFamily: 'monospace'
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

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>优先级标签</div>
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
                    <option value="1">P1 · 必考/极高</option>
                    <option value="2">P2 · 重点</option>
                    <option value="3">P3 · 常规</option>
                    <option value="4">P4 · 拓展</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>
                    掌握进度 ({selectedNode.progress ?? 0}%)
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

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(selectedNode.flashcard)}
                  onChange={(e) => patchNode(selectedNode.id, { flashcard: e.target.checked })}
                />
                <span>加入 FSRS 间隔复习闪卡队列</span>
              </label>

              {selectedNode.pdfPage && (
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--accent-soft)', fontSize: 12 }}>
                  <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                    关联 PDF 第 {selectedNode.pdfPage} 页
                  </div>
                  {selectedNode.pdfQuote && (
                    <div style={{ color: 'var(--text-secondary)', marginBottom: 6 }}>{selectedNode.pdfQuote}</div>
                  )}
                  {onJumpToPdfPage && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                      onClick={() => onJumpToPdfPage(selectedNode.pdfPage!)}
                    >
                      跳回 PDF 第 {selectedNode.pdfPage} 页
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* 右侧 96 款学科标准矢量图形库抽屉 */}
        {shapesOpen && shapesCatalog.length > 0 && (
          <aside className="map-detail-drawer" onPointerDown={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <span>矢量图形库 ({shapesCatalog.length})</span>
              <button className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={() => setShapesOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="drawer-body">
              <div className="shapes-grid">
                {shapesCatalog.map((shp) => (
                  <button
                    key={shp.id}
                    type="button"
                    className="shape-tile"
                    onClick={() => {
                      const cx = Math.round((vpSize.w / 2 - pan.x) / zoom - 55);
                      const cy = Math.round((vpSize.h / 2 - pan.y) / zoom - 35);
                      const item: InkShapeItem = {
                        id: uid('mshp'),
                        shapeId: shp.id,
                        name: shp.name,
                        viewBox: shp.viewBox,
                        paths: shp.paths,
                        x: cx,
                        y: cy,
                        w: shp.defaultSize?.w ? Math.min(130, shp.defaultSize.w) : 110,
                        h: shp.defaultSize?.h ? Math.min(84, shp.defaultSize.h) : 70,
                        color: dark ? '#60A5FA' : '#245BDB',
                        label: shp.name
                      };
                      commitDoc({ ...doc, shapes: [...(doc.shapes ?? []), item] });
                    }}
                  >
                    <svg width={34} height={26} viewBox={shp.viewBox}>
                      {shp.paths.map((p, idx) => (
                        <path key={idx} d={p.d} fill="none" stroke="currentColor" strokeWidth={2} />
                      ))}
                    </svg>
                    <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {shp.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* 底部居中悬浮创作岛 */}
        {mode === 'select' && (
          <div className="bottom-dock-pill" onPointerDown={(e) => e.stopPropagation()}>
            <button className="primary" onClick={addFreeCard}>
              <Plus size={14} />
              <span>自由卡片</span>
            </button>
            <button onClick={addFrame}>
              <SquareDashed size={14} />
              <span>加容器</span>
            </button>
            <button onClick={() => commitDoc({ ...doc, nodes: autoLayoutNodes(doc.nodes, doc.layout ?? 'logic-right') })}>
              <Sparkles size={14} />
              <span>自动整理</span>
            </button>
            <button onClick={() => fitAll()}>
              <Maximize2 size={14} />
              <span>适应全图</span>
            </button>
          </div>
        )}

        {/* 右下角缩略图 + 缩放 */}
        {mode === 'select' && (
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

        {/* 批注态右侧 Pen Kit 笔栏 */}
        {mode === 'annotate' && (
          <div className="ink-dock" onPointerDown={(e) => e.stopPropagation()}>
            <button
              className={`ink-nib-btn ${inkTool === 'fountain' ? 'active' : ''}`}
              onClick={() => setInkTool('fountain')}
              title="钢笔圈注"
            >
              <PenTool size={18} />
            </button>
            <button
              className={`ink-nib-btn ${inkTool === 'highlighter' ? 'active' : ''}`}
              onClick={() => setInkTool('highlighter')}
              title="荧光笔高亮"
            >
              <Highlighter size={18} />
            </button>
            <button
              className={`ink-nib-btn ${inkTool === 'eraser' ? 'active' : ''}`}
              onClick={() => setInkTool('eraser')}
              title="擦除批注"
            >
              <Eraser size={18} />
            </button>
            <div style={{ width: 28, height: 1, background: 'var(--line-subtle)' }} />
            {[2.5, 4, 6].map((w) => (
              <button
                key={w}
                onClick={() => setInkWidth(w)}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: Math.abs(inkWidth - w) < 0.8 ? 'var(--accent-soft)' : 'transparent'
                }}
              >
                <span style={{ width: w * 2, height: w * 2, borderRadius: '50%', background: 'var(--text-primary)' }} />
              </button>
            ))}
            <div style={{ width: 28, height: 1, background: 'var(--line-subtle)' }} />
            {TEXT_INK_COLORS.slice(0, 5).map((c) => {
              const actual = c === '#17191E' && dark ? '#EDF0F5' : c;
              return (
                <button
                  key={c}
                  className={`color-swatch-dot ${inkColor === actual ? 'active' : ''}`}
                  style={{ background: actual }}
                  onClick={() => setInkColor(actual)}
                />
              );
            })}
            {doc.strokes.length > 0 && (
              <button
                className="ink-nib-btn"
                style={{ color: 'var(--danger)' }}
                onClick={() => commitDoc({ ...doc, strokes: [] })}
                title="清空所有批注笔迹"
              >
                <Layers size={16} />
              </button>
            )}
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

      {/* 样式抽屉 & 主题色卡弹窗 */}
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
    </div>
  );
};
