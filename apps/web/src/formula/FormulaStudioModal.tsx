import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, RotateCcw, Sigma, Sparkles, Upload, X } from 'lucide-react';
import { AiVisionPrefs, InkStroke, SymbolGroup } from '../types';
import { MathView } from './MathView';
import {
  HANDWRITE_FORMULA_PRESETS,
  isMfrModelCached,
  MfrProgress,
  recognizeFormulaCanvas,
  recognizeFormulaVisionApi,
  recognizeStrokesFormula
} from './formulaOcr';

interface FormulaStudioModalProps {
  open: boolean;
  initialLatex?: string;
  initialTab?: 'symbols' | 'handwrite';
  symbolGroups: SymbolGroup[];
  aiVision?: AiVisionPrefs;
  onClose: () => void;
  onConfirm: (latex: string) => void;
}

const QUICK_FORMULAS: Array<{ label: string; latex: string }> = [
  { label: '分式', latex: '\\frac{a}{b}' },
  { label: '定积分', latex: '\\int_{a}^{b} f(x)\\,dx' },
  { label: '求根公式', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: '级数和', latex: '\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}' },
  { label: '矩阵', latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
  { label: '极限定义', latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1' }
];

export const FormulaStudioModal: React.FC<FormulaStudioModalProps> = ({
  open,
  initialLatex = '',
  initialTab = 'symbols',
  symbolGroups,
  aiVision,
  onClose,
  onConfirm
}) => {
  const [tab, setTab] = useState<'symbols' | 'handwrite'>(initialTab);
  const [latex, setLatex] = useState(initialLatex);
  const [activeGroupId, setActiveGroupId] = useState(symbolGroups[0]?.id ?? 'common');
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<MfrProgress | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modelCached, setModelCached] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<InkStroke | null>(null);
  const latexInputRef = useRef<HTMLTextAreaElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setLatex(initialLatex);
      setTab(initialTab);
      setErrorMsg('');
      setStatusNote('');
      if (symbolGroups.length > 0 && !symbolGroups.some((g) => g.id === activeGroupId)) {
        setActiveGroupId(symbolGroups[0].id);
      }
      isMfrModelCached().then(setModelCached).catch(() => setModelCached(false));
    }
  }, [open, initialLatex, initialTab, symbolGroups, activeGroupId]);

  useEffect(() => {
    if (!open || tab !== 'handwrite') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 680;
    const h = canvas.clientHeight || 230;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    // 淡雅辅助参考线
    ctx.strokeStyle = '#EEF1F6';
    ctx.lineWidth = 1;
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const all = drawingRef.current ? [...strokes, drawingRef.current] : strokes;
    for (const s of all) {
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i += 1) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }, [open, tab, strokes]);

  if (!open) return null;

  const currentGroup = symbolGroups.find((g) => g.id === activeGroupId) ?? symbolGroups[0];

  const insertSnippet = (snippet: string) => {
    const el = latexInputRef.current;
    if (!el) {
      setLatex((prev) => (prev ? `${prev} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      p: e.pressure > 0 ? e.pressure : 0.6
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasCoords(e);
    drawingRef.current = {
      id: `fw_${Date.now()}`,
      tool: 'fountain',
      color: '#17191E',
      width: 4,
      points: [pt]
    };
    setStrokes((prev) => [...prev]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current.points.push(toCanvasCoords(e));
    // 增量重绘最新一笔避免延迟
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const pts = drawingRef.current.points;
      if (pts.length >= 2) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = '#17191E';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y);
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    const finished = drawingRef.current;
    drawingRef.current = null;
    if (finished.points.length >= 1) {
      setStrokes((prev) => [...prev, finished]);
    }
  };

  const handleRecognizeStrokes = async () => {
    setBusy(true);
    setErrorMsg('');
    setProgress({ stage: 'preprocess', message: '准备识别画布...' });
    try {
      const res = await recognizeStrokesFormula(strokes, aiVision, setProgress);
      setLatex(res.latex);
      setStatusNote(`${res.engine === 'vision-api' ? 'Vision API' : 'Pix2Text-MFR ONNX'} · ${res.elapsedMs}ms · ${res.sourceNote}`);
      setModelCached(true);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleUploadImageOcr = async (file: File) => {
    setBusy(true);
    setErrorMsg('');
    setProgress({ stage: 'preprocess', message: '正在读取公式图片并裁边识别...' });
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('图片加载失败'));
        el.src = url;
      });
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      const res =
        aiVision?.enabled && aiVision.apiKey.trim()
          ? await recognizeFormulaVisionApi(canvas, aiVision)
          : await recognizeFormulaCanvas(canvas, setProgress);
      setLatex(res.latex);
      setStatusNote(`图片识图成功 · ${res.elapsedMs}ms · ${res.sourceNote}`);
      setModelCached(true);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="formula-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-logo" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <Sigma size={17} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>公式工坊与 AI 手写公式识别</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                KaTeX 实时排版 · Pix2Text-MFR 本地神经网络识别 {modelCached ? '· 模型已缓存' : ''}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`pill-tab ${tab === 'symbols' ? 'active' : ''}`}
              onClick={() => setTab('symbols')}
            >
              结构化与符号盘
            </button>
            <button
              type="button"
              className={`pill-tab ${tab === 'handwrite' ? 'active' : ''}`}
              onClick={() => setTab('handwrite')}
            >
              <Sparkles size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              手写 / 截图识别
            </button>
            <button type="button" className="icon-round-btn" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ gap: 12 }}>
          {/* 实时 KaTeX 渲染预览区 */}
          <div className="formula-preview-stage">
            <MathView latex={latex} displayMode />
          </div>

          {tab === 'symbols' ? (
            <>
              <div className="symbol-group-tabs">
                {symbolGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`pill-tab ${currentGroup?.id === g.id ? 'active' : ''}`}
                    onClick={() => setActiveGroupId(g.id)}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
              <div className="symbol-grid">
                {(currentGroup?.items ?? []).map((it, idx) => (
                  <button
                    key={`${it.latex}_${idx}`}
                    type="button"
                    className="symbol-key-btn"
                    onClick={() => insertSnippet(it.latex)}
                    title={it.latex}
                  >
                    <span>{it.glyph ?? it.latex}</span>
                    <span className="symbol-key-sub">{it.label ?? it.latex}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>一键载入手写测试样：</span>
                  {HANDWRITE_FORMULA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="btn-secondary"
                      style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                      onClick={() => {
                        setStrokes(preset.strokes.map((s) => ({ ...s, points: [...s.points] })));
                        setErrorMsg('');
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    disabled={strokes.length === 0 || busy}
                  >
                    <RotateCcw size={12} style={{ marginRight: 4 }} />
                    撤销一笔
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                    onClick={() => setStrokes([])}
                    disabled={strokes.length === 0 || busy}
                  >
                    <Eraser size={12} style={{ marginRight: 4 }} />
                    清空画板
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                    onClick={() => imgInputRef.current?.click()}
                    disabled={busy}
                  >
                    <Upload size={12} style={{ marginRight: 4 }} />
                    上传公式图
                  </button>
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleUploadImageOcr(f);
                    }}
                  />
                </div>
              </div>

              <div className="ocr-pad-wrap">
                <canvas
                  ref={canvasRef}
                  style={{ width: '100%', height: 215, display: 'block', cursor: 'crosshair' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                />
                {strokes.length === 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#9ca3af',
                      fontSize: 13
                    }}
                  >
                    使用触控笔或鼠标在此手写数学公式，或点击上方「一键载入手写测试样」实测 Pix2Text ONNX 识别
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontSize: 12, color: errorMsg ? 'var(--danger)' : 'var(--text-secondary)' }}>
                  {busy && progress ? (
                    <span>
                      {progress.message}
                      {progress.percent !== undefined ? ` (${progress.percent}%)` : ''}
                    </span>
                  ) : errorMsg ? (
                    errorMsg
                  ) : statusNote ? (
                    <span style={{ color: '#1ca872', fontWeight: 600 }}>已识别：{statusNote}</span>
                  ) : aiVision?.enabled ? (
                    `已启用视觉接口识别 (${aiVision.model})`
                  ) : (
                    '默认使用浏览器端 Pix2Text-MFR 量化 ONNX 模型（首次约 50MB，之后离线缓存秒开）'
                  )}
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 34, padding: '0 14px', flexShrink: 0 }}
                  onClick={() => void handleRecognizeStrokes()}
                  disabled={busy || strokes.length === 0}
                >
                  <Sparkles size={14} />
                  <span>{busy ? '正在推理识别...' : 'AI 识别手写公式'}</span>
                </button>
              </div>
            </>
          )}

          {/* LaTeX 源码微调与常见模板 */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>LaTeX 源码（可直接微调）</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {QUICK_FORMULAS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    className="pill-tab"
                    style={{ fontSize: 11.5, padding: '3px 8px' }}
                    onClick={() => setLatex(q.latex)}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              ref={latexInputRef}
              className="doc-code-textarea"
              rows={2}
              value={latex}
              placeholder="输入或识别生成 LaTeX，例如 \\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}"
              onChange={(e) => setLatex(e.target.value)}
              style={{
                borderRadius: 12,
                border: '1px solid var(--line-strong)',
                padding: '9px 12px',
                background: 'var(--bg-paper)'
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
            <button type="button" className="btn-secondary" onClick={() => setLatex('')}>
              清空源码
            </button>
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onConfirm(latex.trim());
                onClose();
              }}
            >
              <Check size={15} />
              <span>确认插入公式</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
