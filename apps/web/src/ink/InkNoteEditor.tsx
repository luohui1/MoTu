import React, { lazy, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Eye,
  EyeSlash,
  FileText,
  Function as FunctionIcon,
  Image as ImageIcon,
  MagicWand,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Note as NoteIcon,
  Plus,
  Shapes,
  SidebarSimple,
  Sparkle,
  Trash,
  X
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  BrushSettings,
  CanvasMediaItem,
  FormulaWidgetItem,
  InkDocument,
  InkPage,
  InkShapeItem,
  InkStroke,
  MaskTapeItem,
  NoteItem,
  PaperCatalogItem,
  ShapeCatalogItem,
  StickyNoteItem,
  StrokeTool
} from '../types';
import { drawFadingLaserTrails, drawInkStroke, exportInkPagePng, hitTestStroke } from './strokeRenderer';
import { useLaserTrails } from './useLaserTrails';
import { paperBackgroundStyle } from '../store/paperStyle';
import { useDismiss } from '../hooks/useDismiss';
import { pointerTool } from './pointerTool';
import { cardAt, CardBox, moveCardInk } from './cardInk';
import { EASTERN_INKS, PenCaseDock } from './PenCaseDock';
import { uid } from '../store/storage';
import { MathView } from '../formula/MathView';
import { recognizeStrokesFormula } from '../formula/formulaOcr';
import { MediaInsertResult, MediaModalMode } from '../components/MediaInsertModal';
import { mediaDrop } from '../components/mediaDrop';
import { createHtmlCard, HtmlFileChoices, type HtmlCardInsertHandler } from '../components/HtmlCard';
import type { SelectedShapePayload, ShapeStyleConfig } from '../components/ShapeStudioPanel';
import { CanvasWidgetsOverlay } from '../components/CanvasWidgetsOverlay';
import { FormulaWidgetsLayer } from '../formula/FormulaWidgetsLayer';
import { InlineFormulaAnchor, InlineMathToolbar } from '../formula/InlineMathToolbar';

const ShapeStudioPanel = lazy(() => import('../components/ShapeStudioPanel').then((module) => ({ default: module.ShapeStudioPanel })));

interface InkNoteEditorProps {
  htmlInsertRef?: React.Ref<HtmlCardInsertHandler>;
  note: NoteItem;
  papers: PaperCatalogItem[];
  shapesCatalog?: ShapeCatalogItem[];
  dark: boolean;
  brush?: BrushSettings;
  onChangeBrush?: (next: BrushSettings) => void;
  hidePenDock?: boolean;
  compact?: boolean;
  aiVision?: AiVisionPrefs;
  initialPenPopoverOpen?: boolean;
  onOpenMediaModal?: (opts: {
    mode: MediaModalMode;
    title?: string;
    onApply: (res: MediaInsertResult) => void;
  }) => void;
  onOpenDemoHub?: () => void;
  onBack: () => void;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
}

const PAGE_W = 860;
const PAGE_H = 1140;

export const InkNoteEditor: React.FC<InkNoteEditorProps> = ({
  note,
  papers,
  shapesCatalog = [],
  dark,
  brush,
  onChangeBrush,
  hidePenDock = false,
  compact = false,
  aiVision,
  initialPenPopoverOpen,
  onOpenMediaModal,
  onOpenDemoHub,
  htmlInsertRef,
  onBack: _onBack,
  onUpdateNote
}) => {
  const initialDoc: InkDocument = note.inkDoc?.pages?.length
    ? note.inkDoc
    : { pages: [{ id: uid('pg'), paperId: note.paperId || 'ruled-7mm', strokes: [] }] };

  const [doc, setDoc] = useState<InkDocument>(initialDoc);
  const [undoStack, setUndoStack] = useState<InkDocument[]>([]);
  const [redoStack, setRedoStack] = useState<InkDocument[]>([]);
  const [selectedPageIdx, setPageIdx] = useState(0);
  const pageIdx = Math.min(selectedPageIdx, doc.pages.length - 1);

  const [localBrush, setLocalBrush] = useState<BrushSettings>(() => ({
    tool: 'fountain',
    lastPen: 'fountain',
    color: dark ? '#F3F4F6' : '#1C1B19',
    size: 3.5,
    thinning: 0.62,
    streamline: 0.52,
    opacity: 1
  }));
  const activeBrush = brush ?? localBrush;
  const setBrush = onChangeBrush ?? setLocalBrush;

  const [paperModal, setPaperModal] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [shapesOpen, setShapesOpen] = useState(false);
  const [insertOpen, setInsertOpen] = useState(false);
  const shapesBtnRef = useRef<HTMLButtonElement>(null);
  const shapesPopoverRef = useRef<HTMLDivElement>(null);
  const insertBtnRef = useRef<HTMLButtonElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  useDismiss(insertOpen || shapesOpen, () => {
    setInsertOpen(false);
    setShapesOpen(false);
  }, [insertBtnRef, insertMenuRef, shapesBtnRef, shapesPopoverRef]);
  const [selectedWidget, setSelectedWidget] = useState<
    | { kind: 'shape'; id: string }
    | { kind: 'media'; id: string }
    | { kind: 'sticky'; id: string }
    | null
  >(null);
  const [selectedFormulaId, setSelectedFormulaId] = useState<string | null>(null);
  const [inlineMath, setInlineMath] = useState<{
    widgetId: string;
    latex: string;
    anchorRect: InlineFormulaAnchor;
  } | null>(null);
  const [pageScale, setPageScale] = useState(1);
  const [inkZoom, setInkZoom] = useState(1);

  const [titleDraft, setTitleDraft] = useState(note.title);
  const [inkLasso, setInkLasso] = useState<{
    strokeIds: string[];
    shapeIds: string[];
    formulaIds: string[];
    stickyIds: string[];
    mediaIds: string[];
  }>({ strokeIds: [], shapeIds: [], formulaIds: [], stickyIds: [], mediaIds: [] });
  const lassoIds = inkLasso.strokeIds;
  const clearInkLasso = () =>
    setInkLasso({ strokeIds: [], shapeIds: [], formulaIds: [], stickyIds: [], mediaIds: [] });
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const { trailsRef: laserTrailsRef, pushLaserTrail } = useLaserTrails(() => redrawCanvas());
  const [maskDraft, setMaskDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const inkScrollRef = useRef<HTMLDivElement | null>(null);
  const inkPinchMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const inkPinchBaseRef = useRef<{ dist: number; zoom: number } | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const draggingLassoRef = useRef<{ startX: number; startY: number } | null>(null);
  const docRef = useRef<InkDocument>(doc);
  docRef.current = doc;
  const inlineMathRef = useRef(inlineMath);
  inlineMathRef.current = inlineMath;

  const curPage: InkPage = doc.pages[pageIdx];
  const activePaperId = curPage.paperId || note.paperId || 'ruled-7mm';
  const activePaper = papers.find((p) => p.id === activePaperId);
  const paperUrl = activePaper ? (dark ? activePaper.darkUrl : activePaper.lightUrl) : '';

  const inkLassoTotalCount =
    inkLasso.strokeIds.length +
    inkLasso.shapeIds.length +
    inkLasso.formulaIds.length +
    inkLasso.stickyIds.length +
    inkLasso.mediaIds.length;

  const inkLassoBounds = useMemo(() => {
    if (inkLassoTotalCount === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const expand = (x0: number, y0: number, x1: number, y1: number) => {
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    };
    for (const s of curPage.strokes) {
      if (!inkLasso.strokeIds.includes(s.id)) continue;
      for (const p of s.points) expand(p.x, p.y, p.x, p.y);
    }
    for (const shp of curPage.shapes ?? []) {
      if (inkLasso.shapeIds.includes(shp.id)) expand(shp.x, shp.y, shp.x + shp.w, shp.y + shp.h);
    }
    for (const fw of curPage.formulas ?? []) {
      if (inkLasso.formulaIds.includes(fw.id)) expand(fw.x, fw.y, fw.x + 136, fw.y + 48);
    }
    for (const st of curPage.stickies ?? []) {
      if (inkLasso.stickyIds.includes(st.id)) expand(st.x, st.y, st.x + st.w, st.y + st.h);
    }
    for (const m of curPage.media ?? []) {
      if (inkLasso.mediaIds.includes(m.id)) expand(m.x, m.y, m.x + m.w, m.y + m.h);
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX - 10, y: minY - 10, w: maxX - minX + 20, h: maxY - minY + 20 };
  }, [curPage, inkLasso, inkLassoTotalCount]);

  useEffect(() => {
    setTitleDraft(note.title);
  }, [note.id, note.title]);

  useEffect(() => {
    clearInkLasso();
    setLassoPoly([]);
    setSelectedWidget(null);
    setSelectedFormulaId(null);
    inlineMathRef.current = null;
    setInlineMath(null);
  }, [curPage.id]);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth || PAGE_W;
      setPageScale(w / PAGE_W);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commitDoc = (next: InkDocument, pushUndo = true) => {
    if (pushUndo) {
      const previous = docRef.current;
      setUndoStack((prev) => [...prev.slice(-29), previous]);
      setRedoStack([]);
    }
    docRef.current = next;
    setDoc(next);
    onUpdateNote({ inkDoc: next, updatedAt: Date.now() });
  };

  const patchCurPage = (updater: (p: InkPage) => InkPage, mode: 'undoable' | 'save' | 'preview' = 'undoable') => {
    const nextPages = docRef.current.pages.map((p, idx) => (idx === pageIdx ? updater(p) : p));
    const next = { pages: nextPages };
    if (mode === 'preview') {
      docRef.current = next;
      setDoc(next);
    } else {
      commitDoc(next, mode === 'undoable');
    }
  };

  const saveFormulas = (formulas: FormulaWidgetItem[]) => {
    const currentPage = docRef.current.pages[pageIdx];
    const nextById = new Map(formulas.map((formula) => [formula.id, formula]));
    const changes = new Map<string, FormulaWidgetItem | undefined>();
    for (const formula of currentPage.formulas ?? []) {
      const next = nextById.get(formula.id);
      if (next !== formula) changes.set(formula.id, next);
    }
    const updateHistory = (history: InkDocument[]) =>
      history.map((snapshot) => ({
        pages: snapshot.pages.map((page) =>
          page.id === currentPage.id && page.formulas?.some((formula) => changes.has(formula.id))
            ? {
                ...page,
                formulas: page.formulas.flatMap((formula) => {
                  const replacement = changes.has(formula.id) ? changes.get(formula.id) : formula;
                  return replacement ? [replacement] : [];
                })
              }
            : page
        )
      }));
    if (changes.size) {
      setUndoStack(updateHistory);
      setRedoStack(updateHistory);
    }
    patchCurPage((page) => ({ ...page, formulas }), 'save');
  };

  const syncCardHistory = (
    key: 'media' | 'stickies',
    pageId: string,
    changedCards: Array<CanvasMediaItem | StickyNoteItem>
  ) => {
    if (!changedCards.length) return;
    const byId = new Map(changedCards.map((card) => [card.id, card]));
    const updateHistory = (history: InkDocument[]) =>
      history.map((snapshot) => ({
        pages: snapshot.pages.map((page) => {
          const previous = page[key] ?? [];
          if (page.id !== pageId || !previous.some((card) => byId.has(card.id))) return page;
          const next = previous.map((card) => byId.get(card.id) ?? card);
          return { ...page, [key]: next, strokes: moveCardInk(page.strokes, previous, next) };
        })
      }));
    setUndoStack(updateHistory);
    setRedoStack(updateHistory);
  };

  const changeCards = <K extends 'media' | 'stickies'>(key: K, cards: NonNullable<InkPage[K]>, preview = false) => {
    const currentPage = docRef.current.pages[pageIdx];
    const previous = currentPage[key] ?? [];
    let removed = false;
    if (!preview) {
      const nextById = new Map(cards.map((card) => [card.id, card]));
      removed = previous.some((card) => !nextById.has(card.id));
      if (!removed) {
        const previousById = new Map(previous.map((card) => [card.id, card]));
        syncCardHistory(key, currentPage.id, cards.filter((card) => previousById.has(card.id) && previousById.get(card.id) !== card));
      }
    }
    patchCurPage((page) => ({
      ...page,
      [key]: cards,
      strokes: moveCardInk(page.strokes, previous, cards)
    }), preview ? 'preview' : removed ? 'undoable' : 'save');
  };

  const finishCardDrag = (kind: 'media' | 'sticky', initial: CardBox) => {
    const key = kind === 'media' ? 'media' : 'stickies';
    const currentPage = docRef.current.pages[pageIdx];
    const card = currentPage[key]?.find((item) => item.id === initial.id);
    if (!card || (card.x === initial.x && card.y === initial.y && card.w === initial.w && card.h === initial.h)) return;
    syncCardHistory(key, currentPage.id, [card]);
    commitDoc(docRef.current, false);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, doc]);
    setPageIdx((idx) => Math.min(idx, prev.pages.length - 1));
    commitDoc(prev, false);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, doc]);
    setPageIdx((idx) => Math.min(idx, next.pages.length - 1));
    commitDoc(next, false);
  };

  useEffect(() => {
    const el = inkScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0022);
      setInkZoom((prev) => Math.min(5, Math.max(0.2, Number((prev * factor).toFixed(3)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rawDpr = window.devicePixelRatio || 2;
    const dpr = Math.max(1, Math.min(3840 / PAGE_H, rawDpr * Math.max(1, inkZoom)));
    const targetW = Math.round(PAGE_W * dpr);
    const targetH = Math.round(PAGE_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, PAGE_W, PAGE_H);

    for (const s of curPage.strokes) {
      drawInkStroke(ctx, s);
      if (lassoIds.includes(s.id) && s.points.length > 0) {
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs) - 6;
        const maxX = Math.max(...xs) + 6;
        const minY = Math.min(...ys) - 6;
        const maxY = Math.max(...ys) + 6;
        ctx.save();
        ctx.strokeStyle = dark ? '#689BFF' : '#2351C6';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }
    }
    drawFadingLaserTrails(ctx, laserTrailsRef.current);
    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current, true);
    }
    if (lassoPoly.length > 1) {
      ctx.save();
      ctx.strokeStyle = dark ? '#689BFF' : '#2351C6';
      ctx.fillStyle = dark ? 'rgba(104,155,255,0.12)' : 'rgba(35,81,198,0.08)';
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
    if (maskDraft) {
      ctx.save();
      ctx.strokeStyle = '#D98816';
      ctx.fillStyle = 'rgba(217, 136, 22, 0.35)';
      ctx.setLineDash([5, 4]);
      const x = Math.min(maskDraft.x0, maskDraft.x1);
      const y = Math.min(maskDraft.y0, maskDraft.y1);
      const w = Math.abs(maskDraft.x1 - maskDraft.x0);
      const h = Math.abs(maskDraft.y1 - maskDraft.y0);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  };

  useEffect(() => {
    redrawCanvas();
  });

  const toLocalCoords = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * PAGE_W,
      y: ((e.clientY - rect.top) / rect.height) * PAGE_H,
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.6
    };
  };

  const inkPointer = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button === 2) return;
    if ((e.target as Element).closest('[data-lasso-box]')) return;
    const effective = pointerTool(e.pointerType, activeBrush);
    if (effective === 'hand' || inkPointer.current !== null) return;
    if (e.pointerType === 'mouse' && effective !== 'eraser' && effective !== 'lasso' &&
      (e.target as Element).closest('.formula-drag-handle')) return;

    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    inkPointer.current = e.pointerId;
    const pt = toLocalCoords(e);
    setOcrMsg('');

    if (effective === 'eraser') {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        patchCurPage((p) => ({ ...p, strokes: remaining }));
      }
      return;
    }

    if (effective === 'mask') {
      setMaskDraft({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
      return;
    }

    if (effective === 'lasso') {
      clearInkLasso();
      setLassoPoly([{ x: pt.x, y: pt.y }]);
      return;
    }

    clearInkLasso();

    const strokeTool = effective as StrokeTool;
    activeStrokeRef.current = {
      id: uid('st'),
      cardId: strokeTool === 'laser' ? undefined : cardAt([...(curPage.media ?? []), ...(curPage.stickies ?? [])], pt.x, pt.y),
      tool: strokeTool,
      color: activeBrush.color,
      width: strokeTool === 'laser' ? Math.max(4, activeBrush.size * 1.25) : activeBrush.size,
      thinning: activeBrush.thinning,
      streamline: activeBrush.streamline,
      opacity: strokeTool === 'highlighter' ? Math.min(0.45, activeBrush.opacity) : activeBrush.opacity,
      points: [pt]
    };
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (inkPointer.current !== e.pointerId) return;
    const effective = pointerTool(e.pointerType, activeBrush);

    const pt = toLocalCoords(e);

    if (effective === 'eraser' && e.buttons > 0) {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        patchCurPage((p) => ({ ...p, strokes: remaining }));
      }
      return;
    }

    if (effective === 'mask' && maskDraft) {
      setMaskDraft((prev) => (prev ? { ...prev, x1: pt.x, y1: pt.y } : null));
      return;
    }

    if (effective === 'lasso' && e.buttons > 0) {
      if (draggingLassoRef.current) {
        const dx = pt.x - draggingLassoRef.current.startX;
        const dy = pt.y - draggingLassoRef.current.startY;
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        patchCurPage(
          (p) => ({
            ...p,
            strokes: p.strokes.map((s) =>
              lassoIds.includes(s.id)
                ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
                : s
            )
          }),
          'preview'
        );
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
      redrawCanvas();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (inkPointer.current !== e.pointerId) return;
    inkPointer.current = null;
    if (maskDraft) {
      const x = Math.min(maskDraft.x0, maskDraft.x1);
      const y = Math.min(maskDraft.y0, maskDraft.y1);
      const w = Math.abs(maskDraft.x1 - maskDraft.x0);
      const h = Math.abs(maskDraft.y1 - maskDraft.y0);
      setMaskDraft(null);
      if (w > 24 && h > 16) {
        const tape: MaskTapeItem = { id: uid('msk'), x, y, w, h, color: '#D98816', revealed: false };
        patchCurPage((p) => ({ ...p, masks: [...(p.masks ?? []), tape] }));
      }
      return;
    }

    if (draggingLassoRef.current) {
      draggingLassoRef.current = null;
      onUpdateNote({ inkDoc: docRef.current, updatedAt: Date.now() });
      return;
    }

    if (activeBrush.tool === 'lasso' && lassoPoly.length > 2) {
      const xs = lassoPoly.map((p) => p.x);
      const ys = lassoPoly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const boxHit = (bx: number, by: number, bw: number, bh: number) => {
        const ix = Math.max(0, Math.min(bx + bw, maxX) - Math.max(bx, minX));
        const iy = Math.max(0, Math.min(by + bh, maxY) - Math.max(by, minY));
        return ix * iy >= Math.max(1, bw * bh) * 0.38;
      };
      setInkLasso({
        strokeIds: curPage.strokes
          .filter((s) => s.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY))
          .map((s) => s.id),
        shapeIds: (curPage.shapes ?? []).filter((s) => boxHit(s.x, s.y, s.w, s.h)).map((s) => s.id),
        formulaIds: (curPage.formulas ?? []).filter((f) => boxHit(f.x, f.y, 136, 48)).map((f) => f.id),
        stickyIds: (curPage.stickies ?? []).filter((st) => boxHit(st.x, st.y, st.w, st.h)).map((st) => st.id),
        mediaIds: (curPage.media ?? []).filter((m) => boxHit(m.x, m.y, m.w, m.h)).map((m) => m.id)
      });
      setSelectedWidget(null);
      setSelectedFormulaId(null);
      setLassoPoly([]);
      return;
    }
    setLassoPoly([]);

    const finished = activeStrokeRef.current;
    if (!finished) return;
    activeStrokeRef.current = null;

    if (finished.tool === 'laser') {
      pushLaserTrail(finished);
      return;
    }

    patchCurPage((p) => ({ ...p, strokes: [...p.strokes, finished] }));
  };

  const addPage = () => {
    const nextPages = [...doc.pages, { id: uid('pg'), paperId: activePaperId, strokes: [] }];
    commitDoc({ pages: nextPages });
    setPageIdx(nextPages.length - 1);
  };

  const applyPaper = (paperId: string) => {
    patchCurPage((p) => ({ ...p, paperId }));
    onUpdateNote({ paperId, updatedAt: Date.now() });
    setPaperModal(false);
  };

  const insertShapeToPage = (shp: SelectedShapePayload, style: ShapeStyleConfig) => {
    const offset = ((curPage.shapes?.length ?? 0) % 5) * 32;
    const item: InkShapeItem = {
      id: uid('ishp'),
      shapeId: shp.id,
      name: shp.name,
      viewBox: shp.viewBox,
      paths: shp.paths,
      x: 220 + offset,
      y: 240 + offset,
      w: shp.defaultSize?.w ? Math.round(shp.defaultSize.w) : 144,
      h: shp.defaultSize?.h ? Math.round(shp.defaultSize.h) : 96,
      color: style.color,
      fillColor: style.fillColor,
      strokeStyle: style.strokeStyle,
      label: '',
      parametric: shp.parametric
    };
    patchCurPage((p) => ({ ...p, shapes: [...(p.shapes ?? []), item] }));
    setBrush({ ...activeBrush, tool: 'hand' });
    setSelectedWidget({ kind: 'shape', id: item.id });
    setShapesOpen(false);
  };

  const insertStickyToPage = () => {
    const offset = ((curPage.stickies?.length ?? 0) % 5) * 28;
    const st: StickyNoteItem = {
      id: uid('stk'),
      text: '重点批注便签（切回手势双击可修改）',
      color: 'butter',
      x: 240 + offset,
      y: 280 + offset,
      w: 220,
      h: 130
    };
    patchCurPage((p) => ({ ...p, stickies: [...(p.stickies ?? []), st] }));
    setBrush({ ...activeBrush, tool: 'hand' });
    setSelectedWidget({ kind: 'sticky', id: st.id });
  };

  const getInkWidgetAnchor = (widgetId: string): InlineFormulaAnchor => {
    const el = document.querySelector(`[data-formula-id="${widgetId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return { left: window.innerWidth / 2 - 120, top: 200, width: 240, height: 48 };
  };

  const insertFormulaWidgetToPage = (latex: string, x?: number, y?: number): string | null => {
    const clean = latex.trim() || '\\square';
    const count = curPage.formulas?.length ?? 0;
    const fw: FormulaWidgetItem = {
      id: uid('fwi'),
      latex: clean,
      x: x ?? 150 + (count % 3) * 32,
      y: y ?? 130 + (count % 6) * 68,
      fontSize: 20,
      color: activeBrush.color
    };
    patchCurPage((p) => ({ ...p, formulas: [...(p.formulas ?? []), fw] }));
    setBrush({ ...activeBrush, tool: 'hand' });
    setSelectedWidget(null);
    setSelectedFormulaId(fw.id);
    return fw.id;
  };

  const openInlineMathOnInkPage = () => {
    const newId = insertFormulaWidgetToPage('\\square');
    if (newId) {
      requestAnimationFrame(() => {
        setInlineMath({
          widgetId: newId,
          latex: '\\square',
          anchorRect: getInkWidgetAnchor(newId)
        });
      });
    }
  };

  const handleRecognizeLasso = async () => {
    const selectedStrokes = curPage.strokes.filter((s) => lassoIds.includes(s.id));
    if (selectedStrokes.length === 0) return;
    setOcrBusy(true);
    setOcrMsg('正在调用 AI 公式识别...');
    try {
      const res = await recognizeStrokesFormula(selectedStrokes, aiVision, (p) => setOcrMsg(p.message));
      const allPts = selectedStrokes.flatMap((s) => s.points);
      const maxY = Math.max(...allPts.map((p) => p.y));
      const minX = Math.min(...allPts.map((p) => p.x));
      insertFormulaWidgetToPage(
        res.latex,
        Math.round(Math.max(40, Math.min(PAGE_W - 260, minX))),
        Math.round(Math.min(PAGE_H - 90, maxY + 18))
      );
      setOcrMsg(`已转为可编辑公式 (${res.elapsedMs}ms)`);
      clearInkLasso();
    } catch (e) {
      setOcrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setOcrBusy(false);
    }
  };

  const isHandMode = activeBrush.tool === 'hand';
  const canvasCursor = isHandMode ? 'grab' : activeBrush.tool === 'eraser' ? 'cell' : 'crosshair';

  const insertHtmlFile: HtmlCardInsertHandler = (file) => {
    const offset = ((curPage.media?.length ?? 0) % 5) * 24;
    const card = createHtmlCard(file, 180 + offset, 220 + offset);
    patchCurPage((page) => ({ ...page, media: [...(page.media ?? []), card] }));
    setSelectedWidget({ kind: 'media', id: card.id });
    setInsertOpen(false);
  };
  useImperativeHandle(htmlInsertRef, () => insertHtmlFile);

  const insertMedia = (results: MediaInsertResult[]) => {
    const pageId = doc.pages[pageIdx].id;
    const current = docRef.current;
    if (!current.pages.some((page) => page.id === pageId)) return;
    const items = results.flatMap((res, index): CanvasMediaItem[] => res.kind === 'audio' ? [] : [{
      id: uid('imed'), kind: res.kind, src: res.src, caption: res.caption,
      x: 180 + index * 24, y: 220 + index * 24,
      w: res.kind === 'video' ? 320 : 280, h: res.kind === 'video' ? 210 : 190
    }]);
    if (!items.length) return;
    commitDoc({ ...current, pages: current.pages.map((page) => page.id === pageId
      ? { ...page, media: [...(page.media ?? []), ...items] }
      : page) });
    setBrush({ ...activeBrush, tool: 'hand' });
    setSelectedWidget({ kind: 'media', id: items[items.length - 1].id });
  };

  return (
    <div
      className="editor-shell"
      {...mediaDrop(insertMedia)}
      style={{ position: 'relative', height: '100%', flex: 1, minWidth: 0, overflow: 'hidden', background: 'var(--bg-canvas)' }}
    >
      {/* 统一三段式液态玻璃浮岛：左页码导航 · 中插入创作 · 右底纸与导出（返回与改名统一收归顶部全局页签栏） */}
      <header className="unified-topbar">
        <div className="unified-topbar-left">
          <button
            type="button"
            className={`icon-round-btn ${railOpen ? 'active' : ''}`}
            style={{ width: 30, height: 30 }}
            onClick={() => setRailOpen((r) => !r)}
            title="页面缩略图栏"
          >
            <SidebarSimple size={15} />
          </button>
          {doc.pages.length > 1 && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              disabled={pageIdx <= 0}
              onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
              title="上一页"
            >
              <CaretLeft size={13} />
            </button>
          )}
          <span className="saved-chip" style={{ fontVariantNumeric: 'tabular-nums' }}>
            第 {pageIdx + 1} / {doc.pages.length} 页
          </span>
          {doc.pages.length > 1 && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              disabled={pageIdx >= doc.pages.length - 1}
              onClick={() => setPageIdx((i) => Math.min(doc.pages.length - 1, i + 1))}
              title="下一页"
            >
              <CaretRight size={13} />
            </button>
          )}
          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 28, height: 28 }}
            onClick={addPage}
            title="新增空白手写页"
          >
            <Plus size={14} weight="bold" />
          </button>

          <span style={{ width: 1, height: 14, background: 'var(--line-subtle)', margin: '0 2px' }} />

          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setInkZoom((z) => Math.max(0.2, Number((z / 1.18).toFixed(2))))}
            title="缩小画纸"
          >
            <MagnifyingGlassMinus size={13} />
          </button>
          <button
            type="button"
            className="pure-pdf-zoom-readout"
            onClick={() => setInkZoom(1)}
            title="点击恢复 100% 纸宽（支持双指捏合 / Ctrl+滚轮 20%~500% 自由缩放）"
          >
            {Math.round(inkZoom * 100)}%
          </button>
          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setInkZoom((z) => Math.min(5, Number((z * 1.18).toFixed(2))))}
            title="放大画纸"
          >
            <MagnifyingGlassPlus size={13} />
          </button>
        </div>

        <div className="unified-tool-island">
          <button
            type="button"
            className="unified-tool-btn"
            onClick={() => {
              setInsertOpen(false);
              setShapesOpen(false);
              openInlineMathOnInkPage();
            }}
            title="原地插入公式"
          >
            <FunctionIcon size={14} weight="bold" />
            <span>公式</span>
          </button>
          <button
            ref={shapesBtnRef}
            type="button"
            className={`unified-tool-btn ${shapesOpen ? 'active' : ''}`}
            aria-expanded={shapesOpen}
            onClick={() => {
              setShapesOpen((v) => !v);
              setInsertOpen(false);
            }}
            title="打开流程图、学术绘图与数学几何面板"
          >
            <Shapes size={14} weight="bold" />
            <span>线框·图形</span>
          </button>
          <button
            type="button"
            className="unified-tool-btn"
            onClick={() => {
              setInsertOpen(false);
              setShapesOpen(false);
              insertStickyToPage();
            }}
            title="贴入便利贴"
          >
            <NoteIcon size={14} />
            <span>便签</span>
          </button>
          <button
            ref={insertBtnRef}
            type="button"
            className={`unified-tool-btn ${insertOpen ? 'active' : ''}`}
            aria-expanded={insertOpen}
            onClick={() => {
              setInsertOpen((open) => !open);
              setShapesOpen(false);
            }}
          >
            <Plus size={14} weight="bold" />
            <span>插入</span>
          </button>
        </div>

        <div className="unified-topbar-right">
          <button type="button" className="unified-tool-btn" onClick={() => setPaperModal(true)} title="切换手写底纸">
            <FileText size={14} />
            <span>{activePaper?.name ?? '纸张'}</span>
          </button>
          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => exportInkPagePng(titleDraft || note.title, curPage, dark)}
            title="导出本页 PNG"
          >
            <DownloadSimple size={15} />
          </button>
          {curPage.strokes.length > 0 && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 30, height: 30, color: 'var(--danger)' }}
              title="清空本页笔迹"
              onClick={() => patchCurPage((p) => ({ ...p, strokes: [] }))}
            >
              <Trash size={15} />
            </button>
          )}
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        {/* 左侧可折叠页面缩略图导航 */}
        {railOpen && (
          <aside
            style={{
              width: 174,
              borderRight: '1px solid var(--line-subtle)',
              background: 'var(--bg-elevated)',
              backdropFilter: 'blur(18px)',
              padding: '72px 12px 110px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              flexShrink: 0
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-tertiary)' }}>
              页面导航 ({doc.pages.length})
            </div>
            {doc.pages.map((pg, idx) => (
              <button
                key={pg.id}
                type="button"
                onClick={() => setPageIdx(idx)}
                style={{
                  borderRadius: 10,
                  padding: 6,
                  border: idx === pageIdx ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                  background: 'var(--bg-content)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  textAlign: 'left'
                }}
              >
                <div
                  style={{
                    height: 86,
                    width: '100%',
                    borderRadius: 6,
                    background: 'var(--bg-paper)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontVariantNumeric: 'tabular-nums',
                    color: 'var(--text-tertiary)'
                  }}
                >
                  第 {idx + 1} 页 ({pg.strokes.length} 笔)
                </div>
              </button>
            ))}
            <button type="button" className="btn-secondary" style={{ height: 32, fontSize: 12 }} onClick={addPage}>
              <Plus size={13} />
              <span>新增空白页</span>
            </button>
          </aside>
        )}

        {/* 全幅手写纸张视口（支持双指捏合与 Ctrl+滚轮 20%~500% 自由缩放） */}
        <div
          ref={inkScrollRef}
          onPointerDownCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            inkPinchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (inkPinchMapRef.current.size === 2) {
              inkPointer.current = null;
              activeStrokeRef.current = null;
              const pts = [...inkPinchMapRef.current.values()];
              const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
              inkPinchBaseRef.current = { dist, zoom: inkZoom };
            }
          }}
          onPointerMoveCapture={(e) => {
            if (e.pointerType !== 'touch' || !inkPinchMapRef.current.has(e.pointerId)) return;
            inkPinchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (inkPinchMapRef.current.size === 2 && inkPinchBaseRef.current) {
              const pts = [...inkPinchMapRef.current.values()];
              const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
              setInkZoom(Math.min(5, Math.max(0.2, Number((inkPinchBaseRef.current.zoom * (dist / inkPinchBaseRef.current.dist)).toFixed(3)))));
            }
          }}
          onPointerUpCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            inkPinchMapRef.current.delete(e.pointerId);
            if (inkPinchMapRef.current.size < 2) inkPinchBaseRef.current = null;
          }}
          onPointerCancelCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            inkPinchMapRef.current.delete(e.pointerId);
            if (inkPinchMapRef.current.size < 2) inkPinchBaseRef.current = null;
          }}
          onPointerDown={() => {
            setSelectedWidget(null);
            setSelectedFormulaId(null);
            setInlineMath(null);
          }}
          style={{
            flex: 1,
            overflow: 'auto',
            overscrollBehavior: 'contain',
            display: 'flex',
            justifyContent: inkZoom > 1.05 ? 'flex-start' : 'center',
            alignItems: 'flex-start',
            padding: '70px 28px 132px',
            position: 'relative'
          }}
        >
          <div
            ref={sheetRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerDownCapture={handlePointerDown}
            onPointerDown={() => {
              setSelectedWidget(null);
              setSelectedFormulaId(null);
              setInlineMath(null);
            }}
            style={{
              width: Math.round(PAGE_W * inkZoom),
              maxWidth: inkZoom > 1 ? 'none' : '100%',
              flexShrink: 0,
              margin: inkZoom > 1.05 ? '0 auto' : undefined,
              aspectRatio: `${PAGE_W} / ${PAGE_H}`,
              borderRadius: 16,
              backgroundColor: 'var(--bg-paper)',
              ...paperBackgroundStyle(activePaper?.id, paperUrl, 'page'),
              boxShadow: 'var(--shadow-float)',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* 矢量图形 / 图片视频贴纸 / 便签层（按真实画纸缩放映射） */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: PAGE_W,
                height: PAGE_H,
                transformOrigin: '0 0',
                transform: `scale(${pageScale})`,
                zIndex: isHandMode ? 6 : 2,
                pointerEvents: 'none'
              }}
            >
              <CanvasWidgetsOverlay
                shapes={curPage.shapes ?? []}
                mediaItems={curPage.media ?? []}
                files={note.files}
                stickies={curPage.stickies ?? []}
                dark={dark}
                interactive={isHandMode}
                touchDrag
                scale={pageScale}
                selected={selectedWidget}
                onSelect={(w) => {
                  setSelectedWidget(w);
                  if (w) setSelectedFormulaId(null);
                }}
                onChangeShapes={(shapes) => patchCurPage((p) => ({ ...p, shapes }), 'save')}
                onChangeMedia={(media, preview) => changeCards('media', media, preview)}
                onChangeStickies={(stickies, preview) => changeCards('stickies', stickies, preview)}
                onCardDragEnd={finishCardDrag}
              />
            </div>

            <canvas
              ref={canvasRef}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                position: 'absolute',
                inset: 0,
                zIndex: isHandMode ? 7 : 3,
                pointerEvents: 'none',
                cursor: canvasCursor
              }}
            />

            {/* 独立公式浮层：始终位于手写画布之上（空白处 pointerEvents:none 放行钢笔落笔，卡片本身在非橡皮/套索模式下均可自由拖动与改数） */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: PAGE_W,
                height: PAGE_H,
                transformOrigin: '0 0',
                transform: `scale(${pageScale})`,
                zIndex: 8,
                pointerEvents: 'none'
              }}
            >
              <FormulaWidgetsLayer
                formulas={curPage.formulas ?? []}
                interactive={activeBrush.tool !== 'eraser' && activeBrush.tool !== 'lasso'}
                scale={pageScale}
                dark={dark}
                selectedId={selectedFormulaId}
                onSelect={(fid) => {
                  setSelectedFormulaId(fid);
                  if (fid) setSelectedWidget(null);
                }}
                onChange={saveFormulas}
                onEditWithModal={(fw) =>
                  setInlineMath({
                    widgetId: fw.id,
                    latex: fw.latex,
                    anchorRect: getInkWidgetAnchor(fw.id)
                  })
                }
              />

              {inkLassoBounds && (
                <div
                  className="lasso-selection-box"
                  data-lasso-box
                  style={{
                    left: inkLassoBounds.x,
                    top: inkLassoBounds.y,
                    width: inkLassoBounds.w,
                    height: inkLassoBounds.h,
                    zIndex: 28
                  }}
                  title="按住虚线框内任意位置即可整体平移所圈元素"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const pid = e.pointerId;
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const baseDoc = docRef.current;
                    const basePage = baseDoc.pages[pageIdx];
                    const strokeSet = new Set(inkLasso.strokeIds);
                    const shapeSet = new Set(inkLasso.shapeIds);
                    const formulaSet = new Set(inkLasso.formulaIds);
                    const stickySet = new Set(inkLasso.stickyIds);
                    const mediaSet = new Set(inkLasso.mediaIds);
                    let snapshotted = false;

                    const onMove = (ev: PointerEvent) => {
                      if (ev.pointerId !== pid) return;
                      const dx = (ev.clientX - startX) / Math.max(0.05, pageScale);
                      const dy = (ev.clientY - startY) / Math.max(0.05, pageScale);
                      if (!snapshotted && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 2) {
                        snapshotted = true;
                        setUndoStack((prev) => [...prev.slice(-29), baseDoc]);
                        setRedoStack([]);
                      }
                      const nextPage: InkPage = {
                        ...basePage,
                        strokes: basePage.strokes.map((s) =>
                          strokeSet.has(s.id) || (s.cardId && (stickySet.has(s.cardId) || mediaSet.has(s.cardId)))
                            ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
                            : s
                        ),
                        shapes: basePage.shapes?.map((shp) =>
                          shapeSet.has(shp.id) ? { ...shp, x: Math.round(shp.x + dx), y: Math.round(shp.y + dy) } : shp
                        ),
                        formulas: basePage.formulas?.map((fw) =>
                          formulaSet.has(fw.id) ? { ...fw, x: Math.round(fw.x + dx), y: Math.round(fw.y + dy) } : fw
                        ),
                        stickies: basePage.stickies?.map((st) =>
                          stickySet.has(st.id) ? { ...st, x: Math.round(st.x + dx), y: Math.round(st.y + dy) } : st
                        ),
                        media: basePage.media?.map((m) =>
                          mediaSet.has(m.id) ? { ...m, x: Math.round(m.x + dx), y: Math.round(m.y + dy) } : m
                        )
                      };
                      const nextDoc = {
                        pages: baseDoc.pages.map((p, idx) => (idx === pageIdx ? nextPage : p))
                      };
                      docRef.current = nextDoc;
                      setDoc(nextDoc);
                    };

                    const onUp = (ev: PointerEvent) => {
                      if (ev.pointerId !== pid) return;
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp, true);
                      window.removeEventListener('pointercancel', onUp, true);
                      if (snapshotted) {
                        onUpdateNote({ inkDoc: docRef.current, updatedAt: Date.now() });
                      }
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp, true);
                    window.addEventListener('pointercancel', onUp, true);
                  }}
                >
                  <span className="lasso-selection-badge">按住整体移动</span>
                </div>
              )}
            </div>

            {/* 画笔切换或纸面手写捕获透明层（当 isHandMode 时让点击穿透到 CanvasWidgetsOverlay / 纸上按钮，Apple Pencil 则触发落笔） */}
            {isHandMode && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 0,
                  pointerEvents: 'none'
                }}
              />
            )}

            {/* 记忆胶带遮挡块：点击翻开自测或双击移除 */}
            {(curPage.masks ?? []).map((m) => (
              <div
                key={m.id}
                onClick={() =>
                  patchCurPage((p) => ({
                    ...p,
                    masks: (p.masks ?? []).map((x) => (x.id === m.id ? { ...x, revealed: !x.revealed } : x))
                  }))
                }
                onDoubleClick={() =>
                  patchCurPage((p) => ({
                    ...p,
                    masks: (p.masks ?? []).filter((x) => x.id !== m.id)
                  }))
                }
                style={{
                  position: 'absolute',
                  left: `${(m.x / PAGE_W) * 100}%`,
                  top: `${(m.y / PAGE_H) * 100}%`,
                  width: `${(m.w / PAGE_W) * 100}%`,
                  height: `${(m.h / PAGE_H) * 100}%`,
                  borderRadius: 8,
                  background: m.revealed ? 'rgba(217, 136, 22, 0.16)' : '#D98816',
                  border: '1.5px solid #B45309',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: m.revealed ? '#B45309' : '#FFFFFF',
                  cursor: 'pointer',
                  userSelect: 'none',
                  zIndex: 4
                }}
                title="单击切换遮挡/查看，双击移除胶带"
              >
                {m.revealed ? <Eye size={13} /> : <EyeSlash size={13} />}
                <span>{m.revealed ? '点击盖回' : '记忆遮挡中'}</span>
              </div>
            ))}

            {/* KaTeX 公式与富文本贴纸叠加层 */}
            {(curPage.texts ?? []).map((tx) => (
              <div
                key={tx.id}
                style={{
                  position: 'absolute',
                  left: `${(tx.x / PAGE_W) * 100}%`,
                  top: `${(tx.y / PAGE_H) * 100}%`,
                  padding: '6px 12px',
                  borderRadius: 12,
                  background: 'var(--bg-elevated)',
                  backdropFilter: 'blur(10px)',
                  boxShadow: 'var(--shadow-card)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  maxWidth: '72%',
                  zIndex: 4
                }}
              >
                <div style={{ fontSize: 14, color: tx.color }}>
                  {tx.latex ? <MathView latex={tx.latex} /> : tx.text}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    patchCurPage((p) => ({
                      ...p,
                      texts: (p.texts ?? []).filter((x) => x.id !== tx.id)
                    }))
                  }
                  style={{ color: 'var(--text-tertiary)', display: 'inline-flex', padding: 2 }}
                  title="移除公式贴纸"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {insertOpen && (
        <div ref={insertMenuRef} className="popover-menu" style={{ position: 'absolute', top: 62, left: '50%', transform: 'translateX(-50%)', zIndex: 180 }}>
          {onOpenDemoHub && (
            <button type="button" title="输入短口令导入演示动画库里的互动 HTML" onClick={() => { setInsertOpen(false); onOpenDemoHub(); }}>
              <Sparkle size={14} weight="duotone" style={{ color: 'var(--accent)' }} />口令导入演示
            </button>
          )}
          <HtmlFileChoices files={note.files} onInsert={insertHtmlFile} />
          {onOpenMediaModal && (
            <button type="button" title="插入图片或视频贴纸" onClick={() => {
              setInsertOpen(false);
              onOpenMediaModal({ mode: 'any', title: '向手账插入图片或教学视频', onApply: (res) => insertMedia([res]) });
            }}>
              <ImageIcon size={14} />图片 / 视频
            </button>
          )}
        </div>
      )}

      {/* 居中极简图形面板浮层（与思维导图画布一致） */}
      {shapesOpen && (
        <div ref={shapesPopoverRef} className="shape-studio-popover" onPointerDown={(e) => e.stopPropagation()}>
          <Suspense fallback={<div role="status" style={{ padding: 18, fontSize: 12 }}>正在加载图形…</div>}>
            <ShapeStudioPanel
              shapes={shapesCatalog}
              dark={dark}
              onSelect={insertShapeToPage}
              onClose={() => setShapesOpen(false)}
            />
          </Suspense>
        </div>
      )}

      {/* 套索选中浮动条：支持全类型元素整体移动 / 识别公式贴纸 / 东方墨染 / 删除 */}
      {(inkLassoTotalCount > 0 || ocrMsg) && (
        <div className="lasso-float-pill">
          {inkLassoTotalCount > 0 && (
            <>
              <span style={{ fontSize: 12, fontWeight: 700, padding: '0 6px', fontVariantNumeric: 'tabular-nums' }}>
                已圈选 {inkLassoTotalCount} 项 · 拖框移位
              </span>
              {lassoIds.length > 0 && (
                <>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                    disabled={ocrBusy}
                    onClick={() => void handleRecognizeLasso()}
                  >
                    <MagicWand size={13} weight="duotone" />
                    <span>{ocrBusy ? '识别中...' : '识别公式贴纸'}</span>
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 4px' }}>
                    {EASTERN_INKS.slice(0, 4).map((ink) => (
                      <button
                        key={ink.hex}
                        type="button"
                        className="inkwell-dot small"
                        style={{ background: ink.hex }}
                        title={`改色：${ink.name}`}
                        onClick={() =>
                          patchCurPage((p) => ({
                            ...p,
                            strokes: p.strokes.map((s) => (lassoIds.includes(s.id) ? { ...s, color: ink.hex } : s))
                          }))
                        }
                      />
                    ))}
                  </div>
                </>
              )}
              <button
                type="button"
                className="pencase-action-btn"
                style={{ color: 'var(--danger)' }}
                onClick={() => {
                  patchCurPage((p) => ({
                    ...p,
                    strokes: p.strokes.filter((s) => !inkLasso.strokeIds.includes(s.id)),
                    shapes: p.shapes?.filter((shp) => !inkLasso.shapeIds.includes(shp.id)),
                    formulas: p.formulas?.filter((fw) => !inkLasso.formulaIds.includes(fw.id)),
                    stickies: p.stickies?.filter((st) => !inkLasso.stickyIds.includes(st.id)),
                    media: p.media?.filter((m) => !inkLasso.mediaIds.includes(m.id))
                  }));
                  clearInkLasso();
                }}
              >
                <Trash size={14} />
                <span>删除</span>
              </button>
              <button type="button" className="pencase-action-btn" onClick={clearInkLasso} title="取消圈选">
                <X size={13} />
              </button>
            </>
          )}
          {ocrMsg && <span style={{ fontSize: 12, padding: '0 8px', color: 'var(--accent)' }}>{ocrMsg}</span>}
        </div>
      )}

      <InlineMathToolbar
        open={Boolean(inlineMath)}
        anchorRect={inlineMath?.anchorRect ?? null}
        latex={inlineMath?.latex ?? ''}
        targetLabel="手账公式"
        aiVision={aiVision}
        onChangeLatex={(nextLx) => {
          const current = inlineMathRef.current;
          if (!current || current.widgetId !== inlineMath?.widgetId) return;
          const cleanNext = nextLx || '\\square';
          const formulas = docRef.current.pages[pageIdx]?.formulas;
          if (!formulas?.some((formula) => formula.id === current.widgetId)) return;
          saveFormulas(
            formulas.map((x) =>
              x.id === current.widgetId ? { ...x, latex: cleanNext } : x
            )
          );
          setInlineMath({
            ...current,
            latex: cleanNext,
            anchorRect: getInkWidgetAnchor(current.widgetId)
          });
        }}
        onClose={() => {
          inlineMathRef.current = null;
          setInlineMath(null);
        }}
      />

      {/* 底部常驻 Apple PencilKit 立体笔盒（支持套索识公式与四边停靠/折叠） */}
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
            allowMask
            compact={compact}
            initialPopoverOpen={initialPenPopoverOpen}
          />
        </div>
      )}

      {/* 手写纸张切换弹窗 */}
      {paperModal && (
        <div className="modal-backdrop" onClick={() => setPaperModal(false)}>
          <div className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong style={{ fontSize: 16 }}>选择手写纸张（共 {papers.length} 种）</strong>
              <button type="button" className="icon-round-btn" onClick={() => setPaperModal(false)}>
                <X size={17} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                {papers.map((p) => {
                  const selected = p.id === activePaperId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPaper(p.id)}
                      style={{
                        borderRadius: 12,
                        overflow: 'hidden',
                        border: selected ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                        background: 'var(--bg-content)',
                        textAlign: 'left'
                      }}
                    >
                      <div
                        style={{
                          height: 112,
                          backgroundColor: 'var(--bg-paper)',
                          ...paperBackgroundStyle(p.id, dark ? p.darkUrl : p.lightUrl, 'scroll')
                        }}
                      />
                      <div style={{ padding: '7px 10px', fontSize: 12.5, fontWeight: selected ? 700 : 500 }}>
                        {p.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
