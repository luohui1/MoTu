import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Highlighter,
  Lasso,
  PanelLeft,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  Sigma,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Wand2
} from 'lucide-react';
import {
  AiVisionPrefs,
  InkDocument,
  InkPage,
  InkStroke,
  InkTextItem,
  MaskTapeItem,
  NoteItem,
  PaperCatalogItem,
  StrokeTool,
  TEXT_INK_COLORS
} from '../types';
import { drawInkStroke, exportInkPagePng, hitTestStroke } from './strokeRenderer';
import { uid } from '../store/storage';
import { MathView } from '../formula/MathView';
import { recognizeStrokesFormula } from '../formula/formulaOcr';

interface InkNoteEditorProps {
  note: NoteItem;
  papers: PaperCatalogItem[];
  dark: boolean;
  aiVision?: AiVisionPrefs;
  onOpenFormulaStudio?: (opts: {
    initialLatex: string;
    initialTab?: 'symbols' | 'handwrite';
    onApply: (latex: string) => void;
  }) => void;
  onBack: () => void;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
}

type ToolOrUtility = StrokeTool | 'eraser' | 'lasso';

const PAGE_W = 860;
const PAGE_H = 1140;

export const InkNoteEditor: React.FC<InkNoteEditorProps> = ({
  note,
  papers,
  dark,
  aiVision,
  onOpenFormulaStudio,
  onBack,
  onUpdateNote
}) => {
  const initialDoc: InkDocument = note.inkDoc?.pages?.length
    ? note.inkDoc
    : { pages: [{ id: uid('pg'), paperId: note.paperId || 'ruled-7mm', strokes: [] }] };

  const [doc, setDoc] = useState<InkDocument>(initialDoc);
  const [undoStack, setUndoStack] = useState<InkDocument[]>([]);
  const [redoStack, setRedoStack] = useState<InkDocument[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<ToolOrUtility>('fountain');
  const [penColor, setPenColor] = useState(dark ? '#EDF0F5' : '#17191E');
  const [penWidth, setPenWidth] = useState(3.2);
  const [paperModal, setPaperModal] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [lassoIds, setLassoIds] = useState<string[]>([]);
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [laserStrokes, setLaserStrokes] = useState<InkStroke[]>([]);
  const [maskDraft, setMaskDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const draggingLassoRef = useRef<{ startX: number; startY: number } | null>(null);

  const curPage: InkPage = doc.pages[Math.min(pageIdx, doc.pages.length - 1)];
  const activePaperId = curPage.paperId || note.paperId || 'ruled-7mm';
  const activePaper = papers.find((p) => p.id === activePaperId);
  const paperUrl = activePaper ? (dark ? activePaper.darkUrl : activePaper.lightUrl) : '';

  useEffect(() => {
    setTitleDraft(note.title);
  }, [note.id, note.title]);

  const commitDoc = (next: InkDocument) => {
    setUndoStack((prev) => [...prev.slice(-29), doc]);
    setRedoStack([]);
    setDoc(next);
    onUpdateNote({ inkDoc: next, updatedAt: Date.now() });
  };

  const patchCurPage = (updater: (p: InkPage) => InkPage, pushUndo = true) => {
    const nextPages = doc.pages.map((p, idx) => (idx === pageIdx ? updater(p) : p));
    if (pushUndo) {
      commitDoc({ pages: nextPages });
    } else {
      setDoc({ pages: nextPages });
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, doc]);
    setDoc(prev);
    onUpdateNote({ inkDoc: prev, updatedAt: Date.now() });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, doc]);
    setDoc(next);
    onUpdateNote({ inkDoc: next, updatedAt: Date.now() });
  };

  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 2;
    if (canvas.width !== PAGE_W * dpr || canvas.height !== PAGE_H * dpr) {
      canvas.width = PAGE_W * dpr;
      canvas.height = PAGE_H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, PAGE_W, PAGE_H);

    for (const s of curPage.strokes) {
      drawInkStroke(ctx, s);
      if (lassoIds.includes(s.id)) {
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs) - 6;
        const maxX = Math.max(...xs) + 6;
        const minY = Math.min(...ys) - 6;
        const maxY = Math.max(...ys) + 6;
        ctx.save();
        ctx.strokeStyle = dark ? '#60A5FA' : '#245BDB';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }
    }
    for (const ls of laserStrokes) {
      drawInkStroke(ctx, ls);
    }
    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current);
    }
    if (lassoPoly.length > 1) {
      ctx.save();
      ctx.strokeStyle = dark ? '#60A5FA' : '#245BDB';
      ctx.fillStyle = dark ? 'rgba(96,165,250,0.12)' : 'rgba(36,91,219,0.08)';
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
      ctx.strokeStyle = '#E59917';
      ctx.fillStyle = 'rgba(229, 153, 23, 0.35)';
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

  const toLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * PAGE_W,
      y: ((e.clientY - rect.top) / rect.height) * PAGE_H,
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.6
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLocalCoords(e);
    setOcrMsg('');

    if (tool === 'eraser') {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        patchCurPage((p) => ({ ...p, strokes: remaining }));
      }
      return;
    }

    if (tool === 'mask') {
      setMaskDraft({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
      return;
    }

    if (tool === 'lasso') {
      if (lassoIds.length > 0 && curPage.strokes.some((s) => lassoIds.includes(s.id) && hitTestStroke(s, pt.x, pt.y, 24))) {
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        return;
      }
      setLassoIds([]);
      setLassoPoly([{ x: pt.x, y: pt.y }]);
      return;
    }

    activeStrokeRef.current = {
      id: uid('st'),
      tool,
      color: penColor,
      width: tool === 'highlighter' ? Math.max(16, penWidth * 4.5) : tool === 'laser' ? 4.5 : penWidth,
      points: [pt]
    };
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLocalCoords(e);

    if (tool === 'eraser' && e.buttons > 0) {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        patchCurPage((p) => ({ ...p, strokes: remaining }));
      }
      return;
    }

    if (tool === 'mask' && maskDraft) {
      setMaskDraft((prev) => (prev ? { ...prev, x1: pt.x, y1: pt.y } : null));
      return;
    }

    if (tool === 'lasso' && e.buttons > 0) {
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
          false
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
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
      pts.push(pt);
      redrawCanvas();
    }
  };

  const handlePointerUp = () => {
    if (maskDraft) {
      const x = Math.min(maskDraft.x0, maskDraft.x1);
      const y = Math.min(maskDraft.y0, maskDraft.y1);
      const w = Math.abs(maskDraft.x1 - maskDraft.x0);
      const h = Math.abs(maskDraft.y1 - maskDraft.y0);
      setMaskDraft(null);
      if (w > 24 && h > 16) {
        const tape: MaskTapeItem = { id: uid('msk'), x, y, w, h, color: '#F59E0B', revealed: false };
        patchCurPage((p) => ({ ...p, masks: [...(p.masks ?? []), tape] }));
      }
      return;
    }

    if (draggingLassoRef.current) {
      draggingLassoRef.current = null;
      onUpdateNote({ inkDoc: doc, updatedAt: Date.now() });
      return;
    }
    if (tool === 'lasso' && lassoPoly.length > 2) {
      const xs = lassoPoly.map((p) => p.x);
      const ys = lassoPoly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const picked = curPage.strokes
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
      const sticker: InkTextItem = {
        id: uid('itx'),
        x: Math.max(40, Math.min(PAGE_W - 260, minX)),
        y: Math.min(PAGE_H - 90, maxY + 18),
        text: '识别公式',
        latex: res.latex,
        color: '#245BDB',
        fontSize: 18
      };
      patchCurPage((p) => ({ ...p, texts: [...(p.texts ?? []), sticker] }));
      setOcrMsg(`已识别公式 (${res.elapsedMs}ms)`);
      setLassoIds([]);
    } catch (e) {
      setOcrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setOcrBusy(false);
    }
  };

  return (
    <div className="editor-shell" style={{ background: 'var(--bg-canvas)' }}>
      {/* 单行 50px 顶部导航控制条 */}
      <header className="editor-topbar">
        <div className="editor-left">
          <button className="icon-round-btn" onClick={onBack} title="返回书架">
            <ChevronLeft size={20} />
          </button>
          <button
            className={`icon-round-btn ${railOpen ? 'active' : ''}`}
            onClick={() => setRailOpen((r) => !r)}
            title="页面缩略图栏"
          >
            <PanelLeft size={17} />
          </button>
          <Pencil size={17} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <input
            className="editor-title-input"
            value={titleDraft}
            placeholder="未命名手写笔记"
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => onUpdateNote({ title: titleDraft.trim() || '未命名手写笔记' })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onUpdateNote({ title: titleDraft.trim() || '未命名手写笔记' });
                e.currentTarget.blur();
              }
            }}
          />
          <span className="saved-chip">第 {pageIdx + 1} / {doc.pages.length} 页</span>
        </div>

        <div className="editor-right">
          <button className="icon-round-btn" disabled={undoStack.length === 0} onClick={handleUndo} title="撤销">
            <Undo2 size={17} />
          </button>
          <button className="icon-round-btn" disabled={redoStack.length === 0} onClick={handleRedo} title="重做">
            <Redo2 size={17} />
          </button>
          {onOpenFormulaStudio && (
            <button
              className="top-label-btn"
              onClick={() =>
                onOpenFormulaStudio({
                  initialLatex: '',
                  initialTab: 'handwrite',
                  onApply: (latex) => {
                    if (!latex) return;
                    const sticker: InkTextItem = {
                      id: uid('itx'),
                      x: 160,
                      y: 120 + (curPage.texts?.length ?? 0) * 68,
                      text: '公式贴纸',
                      latex,
                      color: penColor,
                      fontSize: 18
                    };
                    patchCurPage((p) => ({ ...p, texts: [...(p.texts ?? []), sticker] }));
                  }
                })
              }
              title="插入 KaTeX 公式贴纸或手写识图"
            >
              <Sigma size={15} />
              <span>公式贴纸</span>
            </button>
          )}
          <button className="top-label-btn" onClick={() => setPaperModal(true)}>
            <FileText size={15} />
            <span>{activePaper?.name ?? '纸张'}</span>
          </button>
          <button className="top-label-btn" onClick={addPage}>
            <Plus size={15} />
            <span>加一页</span>
          </button>
          <button
            className="icon-round-btn"
            onClick={() => exportInkPagePng(titleDraft || note.title, curPage, dark)}
            title="导出本页 PNG"
          >
            <Download size={17} />
          </button>
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        {/* 左侧折叠页面缩略图导航 */}
        {railOpen && (
          <aside
            style={{
              width: 170,
              borderRight: '1px solid var(--line-subtle)',
              background: 'var(--bg-sidebar)',
              padding: 12,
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
                    color: 'var(--text-tertiary)'
                  }}
                >
                  第 {idx + 1} 页 ({pg.strokes.length} 笔)
                </div>
              </button>
            ))}
            <button className="btn-secondary" style={{ height: 32, fontSize: 12 }} onClick={addPage}>
              <Plus size={13} />
              <span>新增空白页</span>
            </button>
          </aside>
        )}

        {/* 手写纸张视口 */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            justifyContent: 'center',
            padding: '24px 86px 56px',
            position: 'relative'
          }}
        >
          <div
            style={{
              width: PAGE_W,
              maxWidth: '100%',
              aspectRatio: `${PAGE_W} / ${PAGE_H}`,
              borderRadius: 16,
              backgroundColor: 'var(--bg-paper)',
              backgroundImage: paperUrl ? `url("${paperUrl}")` : undefined,
              backgroundSize: 'cover',
              backgroundPosition: 'top center',
              boxShadow: 'var(--shadow-float)',
              border: '1px solid var(--line-subtle)',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            <canvas
              ref={canvasRef}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                touchAction: 'none',
                cursor: tool === 'eraser' ? 'cell' : 'crosshair'
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            />

            {/* 记忆胶带遮挡块：点击翻开自测或删去 */}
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
                  background: m.revealed ? 'rgba(245, 158, 11, 0.16)' : '#F59E0B',
                  border: '1.5px solid #D97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: m.revealed ? '#B45309' : '#FFFFFF',
                  cursor: 'pointer',
                  userSelect: 'none'
                }}
                title="单击切换遮挡/查看，双击移除胶带"
              >
                {m.revealed ? <Eye size={13} /> : <EyeOff size={13} />}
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
                  backdropFilter: 'blur(8px)',
                  border: '1px solid var(--line-subtle)',
                  boxShadow: 'var(--shadow-card)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  maxWidth: '72%'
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
                  style={{ fontSize: 12, color: 'var(--text-tertiary)' }}
                  title="移除公式贴纸"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          {/* 套索选中浮动菜单：识别公式 / 换色 / 删除 */}
          {(lassoIds.length > 0 || ocrMsg) && (
            <div
              className="bottom-dock-pill"
              style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', zIndex: 40 }}
            >
              {lassoIds.length > 0 && (
                <>
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '0 6px' }}>已圈选 {lassoIds.length} 笔</span>
                  <button
                    className="primary"
                    disabled={ocrBusy}
                    onClick={() => void handleRecognizeLasso()}
                  >
                    <Sparkles size={13} />
                    <span>{ocrBusy ? '识别中...' : '识别公式贴纸'}</span>
                  </button>
                  <button
                    onClick={() => {
                      patchCurPage((p) => ({
                        ...p,
                        strokes: p.strokes.map((s) => (lassoIds.includes(s.id) ? { ...s, color: '#245BDB' } : s))
                      }));
                    }}
                  >
                    染蓝色
                  </button>
                  <button
                    style={{ color: 'var(--danger)' }}
                    onClick={() => {
                      patchCurPage((p) => ({
                        ...p,
                        strokes: p.strokes.filter((s) => !lassoIds.includes(s.id))
                      }));
                      setLassoIds([]);
                    }}
                  >
                    删除笔迹
                  </button>
                </>
              )}
              {ocrMsg && <span style={{ fontSize: 12, padding: '0 8px', color: 'var(--accent)' }}>{ocrMsg}</span>}
            </div>
          )}

          {/* 右侧悬浮 Pen Kit 3.0 笔栏 */}
          <div className="ink-dock">
            <button
              className={`ink-nib-btn ${tool === 'fountain' ? 'active' : ''}`}
              onClick={() => setTool('fountain')}
              title="钢笔（支持压感笔锋）"
            >
              <PenTool size={18} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'ballpoint' ? 'active' : ''}`}
              onClick={() => setTool('ballpoint')}
              title="圆珠笔（均匀滑顺）"
            >
              <Pencil size={18} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'highlighter' ? 'active' : ''}`}
              onClick={() => setTool('highlighter')}
              title="荧光笔（半透明高亮）"
            >
              <Highlighter size={18} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'laser' ? 'active' : ''}`}
              onClick={() => setTool('laser')}
              title="演示激光笔（轨迹自动渐隐）"
            >
              <Wand2 size={18} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'mask' ? 'active' : ''}`}
              onClick={() => setTool('mask')}
              title="记忆遮挡胶带（拖拽覆盖重点自测）"
            >
              <Square size={17} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'eraser' ? 'active' : ''}`}
              onClick={() => setTool('eraser')}
              title="笔画橡皮擦"
            >
              <Eraser size={18} />
            </button>
            <button
              className={`ink-nib-btn ${tool === 'lasso' ? 'active' : ''}`}
              onClick={() => setTool('lasso')}
              title="套索框选（支持移动与 AI 识别手写公式）"
            >
              <Lasso size={18} />
            </button>

            <div style={{ width: 28, height: 1, background: 'var(--line-subtle)' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'center' }}>
              {[2, 3.5, 6].map((w) => (
                <button
                  key={w}
                  onClick={() => setPenWidth(w)}
                  title={`线宽 ${w}`}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: Math.abs(penWidth - w) < 0.8 ? 'var(--accent-soft)' : 'transparent'
                  }}
                >
                  <span
                    style={{
                      width: w * 2.1,
                      height: w * 2.1,
                      borderRadius: '50%',
                      background: 'var(--text-primary)'
                    }}
                  />
                </button>
              ))}
            </div>

            <div style={{ width: 28, height: 1, background: 'var(--line-subtle)' }} />

            {TEXT_INK_COLORS.slice(0, 6).map((c) => {
              const actual = c === '#17191E' && dark ? '#EDF0F5' : c;
              return (
                <button
                  key={c}
                  className={`color-swatch-dot ${penColor === actual ? 'active' : ''}`}
                  style={{ background: actual }}
                  onClick={() => setPenColor(actual)}
                  title={actual}
                />
              );
            })}

            {curPage.strokes.length > 0 && (
              <button
                className="ink-nib-btn"
                style={{ color: 'var(--danger)' }}
                title="清空本页笔迹"
                onClick={() => patchCurPage((p) => ({ ...p, strokes: [] }))}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 手写纸张切换弹窗 */}
      {paperModal && (
        <div className="modal-backdrop" onClick={() => setPaperModal(false)}>
          <div className="modal-card" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong style={{ fontSize: 16 }}>选择手写纸张（共 {papers.length} 种）</strong>
              <button className="icon-round-btn" onClick={() => setPaperModal(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                {papers.map((p) => {
                  const selected = p.id === activePaperId;
                  return (
                    <button
                      key={p.id}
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
                          backgroundImage: `url("${dark ? p.darkUrl : p.lightUrl}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'top center'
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
