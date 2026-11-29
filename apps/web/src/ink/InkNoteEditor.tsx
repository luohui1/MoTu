import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Download,
  Eraser,
  FileText,
  Highlighter,
  Lasso,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2
} from 'lucide-react';
import {
  InkDocument,
  InkStroke,
  NoteItem,
  PaperCatalogItem,
  StrokeTool,
  TEXT_INK_COLORS
} from '../types';
import { drawInkStroke, exportInkPagePng, hitTestStroke } from './strokeRenderer';
import { uid } from '../store/storage';

interface InkNoteEditorProps {
  note: NoteItem;
  papers: PaperCatalogItem[];
  dark: boolean;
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
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [lassoIds, setLassoIds] = useState<string[]>([]);
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const draggingLassoRef = useRef<{ startX: number; startY: number } | null>(null);

  const curPage = doc.pages[Math.min(pageIdx, doc.pages.length - 1)];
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

    if (tool === 'eraser') {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        const nextPages = doc.pages.map((p, idx) => (idx === pageIdx ? { ...p, strokes: remaining } : p));
        commitDoc({ pages: nextPages });
      }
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
      width: tool === 'highlighter' ? Math.max(16, penWidth * 4.5) : penWidth,
      points: [pt]
    };
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLocalCoords(e);

    if (tool === 'eraser' && e.buttons > 0) {
      const remaining = curPage.strokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curPage.strokes.length) {
        const nextPages = doc.pages.map((p, idx) => (idx === pageIdx ? { ...p, strokes: remaining } : p));
        commitDoc({ pages: nextPages });
      }
      return;
    }

    if (tool === 'lasso' && e.buttons > 0) {
      if (draggingLassoRef.current) {
        const dx = pt.x - draggingLassoRef.current.startX;
        const dy = pt.y - draggingLassoRef.current.startY;
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        const nextPages = doc.pages.map((p, idx) =>
          idx === pageIdx
            ? {
                ...p,
                strokes: p.strokes.map((s) =>
                  lassoIds.includes(s.id)
                    ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
                    : s
                )
              }
            : p
        );
        setDoc({ pages: nextPages });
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
    const nextPages = doc.pages.map((p, idx) =>
      idx === pageIdx ? { ...p, strokes: [...p.strokes, finished] } : p
    );
    commitDoc({ pages: nextPages });
  };

  const addPage = () => {
    const nextPages = [...doc.pages, { id: uid('pg'), paperId: activePaperId, strokes: [] }];
    commitDoc({ pages: nextPages });
    setPageIdx(nextPages.length - 1);
  };

  const applyPaper = (paperId: string) => {
    const nextPages = doc.pages.map((p, idx) => (idx === pageIdx ? { ...p, paperId } : p));
    commitDoc({ pages: nextPages });
    onUpdateNote({ paperId, updatedAt: Date.now() });
    setPaperModal(false);
  };

  return (
    <div className="editor-shell" style={{ background: 'var(--bg-canvas)' }}>
      {/* 单行 50px 顶部导航控制条 */}
      <header className="editor-topbar">
        <div className="editor-left">
          <button className="icon-round-btn" onClick={onBack} title="返回书架">
            <ChevronLeft size={20} />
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
          <button className="top-label-btn" onClick={() => setPaperModal(true)}>
            <FileText size={15} />
            <span>{activePaper?.name ?? '纸张'}</span>
          </button>
          <button className="top-label-btn" onClick={addPage}>
            <Plus size={15} />
            <span>加一页</span>
          </button>
          {doc.pages.length > 1 && (
            <div style={{ display: 'inline-flex', gap: 3, margin: '0 4px' }}>
              {doc.pages.map((pg, idx) => (
                <button
                  key={pg.id}
                  onClick={() => setPageIdx(idx)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 600,
                    background: idx === pageIdx ? 'var(--accent)' : 'var(--bg-pill)',
                    color: idx === pageIdx ? 'var(--on-accent)' : 'var(--text-secondary)'
                  }}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          )}
          <button
            className="icon-round-btn"
            onClick={() => exportInkPagePng(titleDraft || note.title, curPage, dark)}
            title="导出本页 PNG"
          >
            <Download size={17} />
          </button>
        </div>
      </header>

      {/* 手写纸张视口（书写时不暗屏不闪动） */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          justifyContent: 'center',
          padding: '24px 86px 40px',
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
              cursor: tool === 'eraser' ? 'cell' : tool === 'lasso' ? 'crosshair' : 'crosshair'
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          />
        </div>

        {/* 右侧悬浮 Pen Kit 笔栏 */}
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
            className={`ink-nib-btn ${tool === 'eraser' ? 'active' : ''}`}
            onClick={() => setTool('eraser')}
            title="笔画橡皮擦"
          >
            <Eraser size={18} />
          </button>
          <button
            className={`ink-nib-btn ${tool === 'lasso' ? 'active' : ''}`}
            onClick={() => setTool('lasso')}
            title="套索框选移动"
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
              onClick={() => {
                const nextPages = doc.pages.map((p, idx) => (idx === pageIdx ? { ...p, strokes: [] } : p));
                commitDoc({ pages: nextPages });
              }}
            >
              <Trash2 size={17} />
            </button>
          )}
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
