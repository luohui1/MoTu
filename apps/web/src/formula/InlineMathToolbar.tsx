import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowCounterClockwise,
  Check,
  Code,
  Eraser,
  Function as FunctionIcon,
  PenNib,
  X
} from '@phosphor-icons/react';
import { AiVisionPrefs, InkStroke } from '../types';
import { drawInkStroke } from '../ink/strokeRenderer';
import { FormulaModelLoadError, recognizeStrokesFormula } from './formulaOcr';
import { insertStructureSnippet, WORD_FORMULA_TEMPLATES, WORD_SYMBOL_PALETTE } from './formulaAst';
import { useDismiss } from '../hooks/useDismiss';

export interface InlineFormulaAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface InlineMathToolbarProps {
  open: boolean;
  anchorRect: InlineFormulaAnchor | null;
  latex: string;
  targetLabel?: string;
  canDetachFloating?: boolean;
  aiVision?: AiVisionPrefs;
  onChangeLatex: (nextLatex: string) => void;
  onDetachFloating?: (latex: string) => void;
  onClose: () => void;
}

const MINI_PAD_W = 380;
const MINI_PAD_H = 128;

/**
 * 原地内联公式浮动工具条（零全屏弹窗遮罩）：
 * 紧贴当前文本块、导图卡片或选中公式上方/下方浮现，一键插入模板/希腊符号或按需展开小手写识别板。
 */
export const InlineMathToolbar: React.FC<InlineMathToolbarProps> = ({
  open,
  anchorRect,
  latex,
  targetLabel = '原地公式',
  canDetachFloating = false,
  aiVision,
  onChangeLatex,
  onDetachFloating,
  onClose
}) => {
  const [handwriteOpen, setHandwriteOpen] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [ocrStatus, setOcrStatus] = useState('');
  const [recognizing, setRecognizing] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  // 点工具条以外任意处 / 按 Esc 收起（之前只能点 × 关闭）
  useDismiss(open && Boolean(anchorRect), onClose, [barRef]);
  const drawingRef = useRef<InkStroke | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setHandwriteOpen(false);
      setRawOpen(false);
      setStrokes([]);
      setOcrStatus('');
      return;
    }
  }, [open]);

  const redrawPad = useCallback((list: InkStroke[], active: InkStroke | null = null) => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, MINI_PAD_W, MINI_PAD_H);
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 42; y < MINI_PAD_H; y += 42) {
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(MINI_PAD_W - 12, y);
      ctx.stroke();
    }
    ctx.restore();
    list.forEach((s) => drawInkStroke(ctx, s, false));
    if (active) drawInkStroke(ctx, active, true);
  }, []);

  useEffect(() => {
    if (!handwriteOpen) return;
    const raf = requestAnimationFrame(() => redrawPad(strokes, null));
    return () => cancelAnimationFrame(raf);
  }, [handwriteOpen, strokes, redrawPad]);

  const recognizeStrokes = useCallback(
    async (list: InkStroke[]) => {
      if (list.length === 0) return;
      setRecognizing(true);
      try {
        const res = await recognizeStrokesFormula(list, aiVision);
        const recognized = res.latex.trim();
        if (recognized) {
          onChangeLatex(recognized);
          setOcrStatus('已转写');
        }
      } catch (error) {
        setOcrStatus(error instanceof FormulaModelLoadError ? error.message : '未识别出公式，请补写笔画后重试。');
      } finally {
        setRecognizing(false);
      }
    },
    [aiVision, onChangeLatex]
  );

  const scheduleRecognize = (list: InkStroke[]) => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void recognizeStrokes(list);
    }, 520);
  };

  if (!open || !anchorRect) return null;

  const estHeight = handwriteOpen ? 290 : rawOpen ? 168 : 118;
  const barWidth = Math.min(460, window.innerWidth - 24);
  const preferTop = anchorRect.top - estHeight - 12;
  const top =
    preferTop >= 62
      ? preferTop
      : Math.min(window.innerHeight - estHeight - 14, anchorRect.top + anchorRect.height + 10);
  const left = Math.max(
    12,
    Math.min(window.innerWidth - barWidth - 12, anchorRect.left + anchorRect.width / 2 - barWidth / 2)
  );

  const insertSnippet = (snippet: string, isStructure = false) => {
    const cleanCur = latex === '\\square' ? '' : latex;
    onChangeLatex(insertStructureSnippet(cleanCur, snippet, null, isStructure));
  };

  return (
    <AnimatePresence>
      <motion.div
        ref={barRef}
        className="inline-math-toolbar"
        style={{ left, top, width: barWidth }}
        initial={{ opacity: 0, y: 6, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 4, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 480, damping: 32 }}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
      >
        {/* 头部模式切换 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
            <FunctionIcon size={13} style={{ color: 'var(--accent)' }} />
            <span>{targetLabel}</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className={`pill-tab ${handwriteOpen ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setHandwriteOpen((v) => !v)}
              title="按需展开手写转公式面板"
            >
              <PenNib size={12} />
              <span>手写</span>
            </button>
            <button
              type="button"
              className={`pill-tab ${rawOpen ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setRawOpen((v) => !v)}
              title="编辑 LaTeX 源码"
            >
              <Code size={12} />
              <span>源码</span>
            </button>
            {canDetachFloating && onDetachFloating && (
              <button
                type="button"
                className="pill-tab"
                style={{ fontSize: 11, padding: '2px 8px' }}
                onClick={() => onDetachFloating(latex || '\\frac{a}{b}')}
                title="脱离文字框成为可自由拖放的画布公式"
              >
                浮为独立公式
              </button>
            )}
            <button
              type="button"
              className="pencase-action-btn active"
              style={{ height: 24, padding: '0 8px', fontSize: 11, background: 'var(--accent)', color: '#fff', gap: 3 }}
              onClick={onClose}
              title="完成公式编辑"
            >
              <Check size={12} weight="bold" />
              <span>完成</span>
            </button>
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 24, height: 24 }}
              onClick={onClose}
              title="关闭"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* 第一行：常用结构一键填入 */}
        <div className="inline-math-row">
          {WORD_FORMULA_TEMPLATES.slice(0, 8).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="inline-math-tpl"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet(tpl.latex, true)}
              title={tpl.desc}
            >
              <span style={{ fontFamily: 'serif' }}>{tpl.preview}</span>
              <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>{tpl.label}</span>
            </button>
          ))}
        </div>

        {/* 第二行：常用希腊字母与运算符号 */}
        <div className="inline-math-row" style={{ gap: 2 }}>
          {WORD_SYMBOL_PALETTE.map((sym) => (
            <button
              key={sym.latex}
              type="button"
              className="inline-math-sym"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet(sym.latex)}
              title={sym.title}
            >
              {sym.display}
            </button>
          ))}
        </div>

        {/* 按需展开：LaTeX 原码行 */}
        {rawOpen && (
          <input
            type="text"
            value={latex}
            placeholder="输入 LaTeX，例如 \frac{1}{2} + x^2"
            onChange={(e) => onChangeLatex(e.target.value)}
            style={{
              height: 30,
              borderRadius: 8,
              border: '1px solid var(--line-subtle)',
              background: 'var(--bg-content)',
              padding: '0 10px',
              fontSize: 12.5,
              fontFamily: 'ui-monospace, Consolas, monospace',
              color: 'var(--text-primary)'
            }}
          />
        )}

        {/* 按需展开：紧凑手写识别板 */}
        {handwriteOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <canvas
              ref={canvasRef}
              width={MINI_PAD_W}
              height={MINI_PAD_H}
              style={{
                width: '100%',
                height: 118,
                borderRadius: 10,
                background: 'var(--bg-paper)',
                border: '1px solid var(--line-subtle)',
                touchAction: 'none',
                cursor: 'crosshair'
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = MINI_PAD_W / Math.max(1, rect.width);
                const sy = MINI_PAD_H / Math.max(1, rect.height);
                const pt = {
                  x: (e.clientX - rect.left) * sx,
                  y: (e.clientY - rect.top) * sy,
                  p: e.pressure > 0 ? e.pressure : 0.55
                };
                drawingRef.current = {
                  id: `mhw_${Date.now()}`,
                  tool: 'fountain',
                  color: '#1E293B',
                  width: 3.4,
                  thinning: 0.45,
                  streamline: 0.42,
                  opacity: 1,
                  points: [pt]
                };
                redrawPad(strokes, drawingRef.current);
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = MINI_PAD_W / Math.max(1, rect.width);
                const sy = MINI_PAD_H / Math.max(1, rect.height);
                drawingRef.current.points.push({
                  x: (e.clientX - rect.left) * sx,
                  y: (e.clientY - rect.top) * sy,
                  p: e.pressure > 0 ? e.pressure : 0.55
                });
                redrawPad(strokes, drawingRef.current);
              }}
              onPointerUp={() => {
                if (!drawingRef.current) return;
                const finished = drawingRef.current;
                drawingRef.current = null;
                if (finished.points.length < 2) return;
                const nextList = [...strokes, finished];
                setStrokes(nextList);
                scheduleRecognize(nextList);
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-tertiary)' }}>
              <span>{recognizing ? '正在识别公式...' : ocrStatus || '手写公式，停笔半秒自动插入'}</span>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  className="pill-tab"
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  onClick={() => {
                    const next = strokes.slice(0, -1);
                    setStrokes(next);
                    if (next.length > 0) scheduleRecognize(next);
                  }}
                >
                  <ArrowCounterClockwise size={11} />
                  <span>撤一笔</span>
                </button>
                <button
                  type="button"
                  className="pill-tab"
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  onClick={() => {
                    setStrokes([]);
                    setOcrStatus('');
                  }}
                >
                  <Eraser size={11} />
                  <span>清空</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
};
