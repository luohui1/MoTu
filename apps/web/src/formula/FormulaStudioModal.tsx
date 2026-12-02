import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretUp,
  Check,
  Code,
  Eraser,
  Function as FunctionIcon,
  Image as ImageIcon,
  PenNib,
  Sparkle,
  X
} from '@phosphor-icons/react';
import { AiVisionPrefs, InkStroke, SymbolGroup } from '../types';
import { drawInkStroke } from '../ink/strokeRenderer';
import {
  FormulaModelLoadError,
  HANDWRITE_FORMULA_PRESETS,
  recognizeFormulaCanvas,
  recognizeFormulaVisionApi,
  recognizeStrokesFormula
} from './formulaOcr';
import {
  insertStructureSnippet,
  WORD_FORMULA_TEMPLATES,
  WORD_SYMBOL_PALETTE
} from './formulaAst';
import { EditableMathBox } from './EditableMathBox';

interface FormulaStudioModalProps {
  open: boolean;
  initialLatex: string;
  initialTab?: 'symbols' | 'handwrite';
  inlineTargetLabel?: string;
  symbolGroups?: SymbolGroup[];
  aiVision?: AiVisionPrefs;
  onClose: () => void;
  onConfirm: (latex: string) => void;
  onConfirmFloating?: (latex: string) => void;
}

const PAD_W = 580;
const PAD_H = 185;

export const FormulaStudioModal: React.FC<FormulaStudioModalProps> = ({
  open,
  initialLatex,
  initialTab,
  inlineTargetLabel,
  symbolGroups = [],
  aiVision,
  onClose,
  onConfirm,
  onConfirmFloating
}) => {
  const [latex, setLatex] = useState(initialLatex || '');
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [showRawLatex, setShowRawLatex] = useState(false);
  const [showMoreSymbols, setShowMoreSymbols] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const drawingStrokeRef = useRef<InkStroke | null>(null);
  const debounceRef = useRef<number | null>(null);
  const dirtyStrokesRef = useRef(false);
  const inFlightPromiseRef = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex || '');
    setActiveSlotId(null);
    setStrokes([]);
    setRecognizing(false);
    setOcrStatus('');
    setShowRawLatex(false);
    setShowMoreSymbols(initialTab === 'symbols');
    dirtyStrokesRef.current = false;
    drawingStrokeRef.current = null;
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, [open, initialLatex, initialTab]);

  const redrawPad = useCallback((list: InkStroke[], activeStroke: InkStroke | null = null) => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, PAD_W, PAD_H);

    // 淡雅信笺横线辅助书写基线
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 145, 168, 0.14)';
    ctx.lineWidth = 1;
    for (let y = 46; y < PAD_H; y += 46) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(PAD_W - 16, y);
      ctx.stroke();
    }
    ctx.restore();

    list.forEach((st) => drawInkStroke(ctx, st, false));
    if (activeStroke) drawInkStroke(ctx, activeStroke, true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => redrawPad(strokes, null));
    return () => cancelAnimationFrame(raf);
  }, [open, strokes, redrawPad]);

  const runAutoRecognize = useCallback(
    async (strokeList: InkStroke[]): Promise<string | null> => {
      if (strokeList.length === 0) return null;
      dirtyStrokesRef.current = false;
      setRecognizing(true);
      setOcrStatus('正在识别手写公式…');

    const task = (async (): Promise<string | null> => {
        try {
          const res = await recognizeStrokesFormula(strokeList, aiVision, (prog) => {
            setOcrStatus(
              prog.percent !== undefined ? `${prog.message} ${Math.round(prog.percent)}%` : prog.message
            );
          });
          if (res.latex) {
            setLatex(res.latex);
            setOcrStatus('手写已转成可编辑公式');
            return res.latex;
          }
          setOcrStatus('暂未识别，请补写笔画或直接点上方结构模板');
          return null;
        } catch (error) {
          setOcrStatus(error instanceof FormulaModelLoadError ? error.message : '未识别出公式，可补写笔画或选用上方结构模板。');
          return null;
        } finally {
          setRecognizing(false);
          inFlightPromiseRef.current = null;
        }
      })();

      inFlightPromiseRef.current = task;
      return task;
    },
    [aiVision]
  );

  const scheduleAutoRecognize = useCallback(
    (nextList: InkStroke[]) => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (nextList.length === 0) {
        dirtyStrokesRef.current = false;
        setOcrStatus('');
        return;
      }
      dirtyStrokesRef.current = true;
      setOcrStatus('停笔后自动识别…');
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        void runAutoRecognize(nextList);
      }, 650);
    },
    [runAutoRecognize]
  );

  if (!open) return null;

  const mapPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cvs = canvasRef.current!;
    const rect = cvs.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * PAD_W) / Math.max(1, rect.width),
      y: ((e.clientY - rect.top) * PAD_H) / Math.max(1, rect.height),
      p: e.pressure > 0 && e.pressure !== 0.5 ? e.pressure : 0.65
    };
  };

  const handlePadDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const pt = mapPointer(e);
    const stroke: InkStroke = {
      id: `fw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: 'fountain',
      color: '#1E293B',
      width: 3.4,
      points: [{ x: pt.x, y: pt.y, p: pt.p }]
    };
    drawingStrokeRef.current = stroke;
    redrawPad(strokes, stroke);
  };

  const handlePadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = drawingStrokeRef.current;
    if (!cur) return;
    const pt = mapPointer(e);
    const prev = cur.points[cur.points.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) return;
    cur.points.push({ x: pt.x, y: pt.y, p: pt.p });
    redrawPad(strokes, cur);
  };

  const handlePadUp = () => {
    const cur = drawingStrokeRef.current;
    drawingStrokeRef.current = null;
    if (!cur) return;
    if (cur.points.length < 2) {
      cur.points.push({ x: cur.points[0].x + 1, y: cur.points[0].y + 0.5, p: cur.points[0].p });
    }
    const nextList = [...strokes, cur];
    setStrokes(nextList);
    scheduleAutoRecognize(nextList);
  };

  const handleUndoStroke = () => {
    const nextList = strokes.slice(0, -1);
    setStrokes(nextList);
    scheduleAutoRecognize(nextList);
  };

  const handleClearPad = () => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    dirtyStrokesRef.current = false;
    setStrokes([]);
    setOcrStatus('');
  };

  const handleApplyPreset = (presetIdx: number) => {
    const preset = HANDWRITE_FORMULA_PRESETS[presetIdx];
    if (!preset) return;
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const scaled = preset.strokes.map((st) => ({
      ...st,
      color: '#1E293B',
      width: Math.min(3.6, st.width),
      points: st.points.map((pt) => ({ ...pt, x: pt.x * 0.96, y: pt.y * 0.72 }))
    }));
    setStrokes(scaled);
    setLatex(preset.previewFormula);
    setOcrStatus('已载入手写示例，正在同步识别校验…');
    void runAutoRecognize(scaled);
  };

  const handleImageUpload = async (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const cvs = document.createElement('canvas');
        cvs.width = PAD_W;
        cvs.height = PAD_H;
        const ctx = cvs.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, PAD_W, PAD_H);
        const ratio = Math.min((PAD_W - 24) / img.width, (PAD_H - 20) / img.height);
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, (PAD_W - dw) / 2, (PAD_H - dh) / 2, dw, dh);
        setRecognizing(true);
        setOcrStatus('正在识别上传图片中的公式…');
        try {
          let res;
          if (aiVision?.enabled && aiVision.apiKey) {
            try {
              res = await recognizeFormulaVisionApi(cvs, aiVision);
            } catch {
              res = await recognizeFormulaCanvas(cvs, (p) => setOcrStatus(p.message));
            }
          } else {
            res = await recognizeFormulaCanvas(cvs, (p) => setOcrStatus(p.message));
          }
          if (res.latex) {
            setLatex(res.latex);
            setOcrStatus('图片公式已提取，可直接点选内部数字修改');
          } else {
            setOcrStatus('未能从图片识别到明确公式');
          }
        } catch (error) {
          setOcrStatus(error instanceof FormulaModelLoadError ? error.message : '未从图片识别出公式。');
        } finally {
          setRecognizing(false);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleInsertClick = async (asFloating = false) => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    let finalLatex = latex.trim();
    // 若用户刚手写完且尚未有可读公式结果，才等待本次识别完成；若已有公式内容则立刻插入不阻塞
    if (!finalLatex && inFlightPromiseRef.current) {
      const awaited = await Promise.race([
        inFlightPromiseRef.current,
        new Promise<null>((r) => setTimeout(() => r(null), 6000))
      ]);
      if (awaited) finalLatex = awaited.trim();
    } else if (!finalLatex && dirtyStrokesRef.current && strokes.length > 0) {
      const recognized = await Promise.race([
        runAutoRecognize(strokes),
        new Promise<null>((r) => setTimeout(() => r(null), 6000))
      ]);
      if (recognized) finalLatex = recognized.trim();
    }
    if (!finalLatex) {
      finalLatex = '\\square';
    }
    if (asFloating && onConfirmFloating) {
      onConfirmFloating(finalLatex);
    } else {
      onConfirm(finalLatex);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 180 }} onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 'min(680px, 95vw)', padding: 20, gap: 14, maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FunctionIcon size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              公式编辑器 · 手写直插
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {ocrStatus && (
              <span
                style={{
                  fontSize: 11,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: recognizing ? 'var(--accent-soft)' : 'var(--bg-pill)',
                  color: recognizing ? 'var(--accent)' : 'var(--text-secondary)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  maxWidth: 185,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {ocrStatus}
              </span>
            )}
            <button
              type="button"
              className="chip-action"
              onClick={() => fileInputRef.current?.click()}
              title="从本地公式截图导入识别"
            >
              <ImageIcon size={14} />
              <span>传图识别</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImageUpload(file);
              }}
            />
            <button type="button" className="icon-round-btn" style={{ width: 30, height: 30 }} onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 第一层：类 Word 结构模板带 */}
        <div className="word-formula-ribbon">
          {WORD_FORMULA_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="word-tpl-btn"
              title={tpl.desc}
              onClick={() => {
                setLatex((cur) => insertStructureSnippet(cur, tpl.latex, activeSlotId, true));
                setActiveSlotId(null);
              }}
            >
              <span style={{ fontFamily: 'Cambria Math, serif', fontSize: 13.5, fontWeight: 700 }}>
                {tpl.preview}
              </span>
              <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>{tpl.label}</span>
            </button>
          ))}
        </div>

        {/* 常用符号快捷键与可选扩展符号 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {WORD_SYMBOL_PALETTE.map((sym) => (
            <button
              key={sym.latex}
              type="button"
              className="chip-action"
              style={{ height: 28, padding: '0 9px', fontFamily: 'Cambria Math, serif', fontSize: 14 }}
              title={sym.title}
              onClick={() => {
                setLatex((cur) => insertStructureSnippet(cur, sym.latex, activeSlotId));
                setActiveSlotId(null);
              }}
            >
              {sym.display}
            </button>
          ))}
          {symbolGroups.length > 0 && (
            <button
              type="button"
              className="chip-action"
              style={{ height: 28, fontSize: 11.5 }}
              onClick={() => setShowMoreSymbols((v) => !v)}
            >
              <span>更多符号</span>
              {showMoreSymbols ? <CaretUp size={12} /> : <CaretDown size={12} />}
            </button>
          )}
        </div>

        {showMoreSymbols && symbolGroups.length > 0 && (
          <div
            style={{
              padding: 10,
              borderRadius: 12,
              background: 'var(--bg-paper)',
              border: '1px solid var(--line-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              maxHeight: 130,
              overflowY: 'auto'
            }}
          >
            {symbolGroups.map((grp) => (
              <div key={grp.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)', minWidth: 52 }}>{grp.name}</span>
                {grp.items.map((item) => (
                  <button
                    key={`${grp.id}_${item.latex}`}
                    type="button"
                    className="pill-tab"
                    style={{ padding: '2px 7px', fontSize: 12.5 }}
                    onClick={() => setLatex((cur) => insertStructureSnippet(cur, item.latex, activeSlotId))}
                    title={item.label || item.latex}
                  >
                    {item.glyph || item.label || item.latex}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* 第二层：类 Word 可点改数字公式预览框 */}
        <div
          style={{
            minHeight: 88,
            padding: '16px 18px',
            borderRadius: 16,
            background: 'var(--bg-content)',
            border: '1.5px solid var(--line-strong)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            position: 'relative'
          }}
        >
          <EditableMathBox
            latex={latex}
            editable
            fontSize={25}
            onChangeLatex={setLatex}
            onActiveSlotChange={setActiveSlotId}
          />

          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 6,
              borderTop: '1px dashed var(--line-subtle)',
              paddingTop: 8
            }}
          >
            <button
              type="button"
              className="pill-tab"
              style={{ fontSize: 11, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setShowRawLatex((v) => !v)}
            >
              <Code size={12} />
              <span>{showRawLatex ? '收起源码' : 'LaTeX 源码'}</span>
            </button>
            <button
              type="button"
              className="pill-tab"
              style={{ fontSize: 11, padding: '2px 8px' }}
              onClick={() => setLatex('')}
            >
              清空公式
            </button>
          </div>

          {showRawLatex && (
            <input
              type="text"
              value={latex}
              onChange={(e) => setLatex(e.target.value)}
              placeholder="如：\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: 9,
                border: '1px solid var(--line-subtle)',
                background: 'var(--bg-paper)',
                color: 'var(--text-primary)',
                fontFamily: 'ui-monospace, Consolas, monospace',
                fontSize: 12.5,
                outline: 'none'
              }}
            />
          )}
        </div>

        {/* 第三层：即写即插手写板（停笔自动识别） */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
              <PenNib size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>手写公式区（停笔即转公式，直接点插入即可）</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {HANDWRITE_FORMULA_PRESETS.slice(0, 3).map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className="pill-tab"
                  style={{ fontSize: 11, padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  onClick={() => handleApplyPreset(i)}
                  title="写入示例手写笔画测试识别"
                >
                  <Sparkle size={11} />
                  <span>{p.label.split(' ')[0]}</span>
                </button>
              ))}
              <button type="button" className="chip-action" style={{ height: 26, fontSize: 11.5 }} onClick={handleUndoStroke}>
                <ArrowCounterClockwise size={12} />
                <span>撤销</span>
              </button>
              <button type="button" className="chip-action" style={{ height: 26, fontSize: 11.5 }} onClick={handleClearPad}>
                <Eraser size={12} />
                <span>清空笔迹</span>
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={PAD_W}
            height={PAD_H}
            onPointerDown={handlePadDown}
            onPointerMove={handlePadMove}
            onPointerUp={handlePadUp}
            onPointerCancel={handlePadUp}
            style={{
              width: '100%',
              height: 170,
              borderRadius: 14,
              border: '1.5px solid var(--line-subtle)',
              background: '#FFFDF7',
              touchAction: 'none',
              cursor: 'crosshair'
            }}
          />
        </div>

        {/* 底部操作条 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
            点击任意数字或虚线框 □ 可直接编辑，支持 Tab 切换槽位
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            {inlineTargetLabel && onConfirmFloating && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleInsertClick(true)}
                title="作为独立可拖拽公式组件摆放在画布空白处"
              >
                放为独立浮动公式
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => void handleInsertClick(false)}>
              <Check size={15} weight="bold" />
              <span>
                {inlineTargetLabel
                  ? `插入到${inlineTargetLabel}`
                  : initialLatex.trim()
                    ? '保存公式'
                    : '插入公式'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
