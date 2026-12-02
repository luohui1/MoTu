import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  CaretLeft,
  CaretRight,
  Crop,
  FilePlus,
  Graph,
  Highlighter,
  Image as ImageIcon,
  MagicWand,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Plus,
  UploadSimple
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  Appearance,
  BrushSettings,
  MindNode,
  NoteItem,
  SEMANTIC_COLORS,
  ShapeCatalogItem,
  StudyHighlight,
  SymbolGroup,
  ThemeCatalogItem
} from '../types';
import { loadPdfBlob, savePdfBlob, uid } from '../store/storage';
import { autoLayoutNodes } from '../mindmap/layout';
import { MindMapEditor } from '../mindmap/MindMapEditor';
import { recognizeFormulaCanvas, recognizeFormulaVisionApi } from '../formula/formulaOcr';
import { MathView } from '../formula/MathView';
import { buildSampleLecturePdfBytes } from './samplePdf';
import { MediaInsertResult, MediaModalMode } from '../components/MediaInsertModal';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';

interface StudySetWorkspaceProps {
  note: NoteItem;
  themes: ThemeCatalogItem[];
  shapesCatalog: ShapeCatalogItem[];
  symbolGroups: SymbolGroup[];
  appearance: Appearance;
  brush?: BrushSettings;
  onChangeBrush?: (next: BrushSettings) => void;
  hidePenDock?: boolean;
  compact?: boolean;
  aiVision?: AiVisionPrefs;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
  onBack: () => void;
  onToggleAppearance?: () => void;
  onOpenFormulaStudio: (opts: {
    initialLatex: string;
    initialTab?: 'symbols' | 'handwrite';
    inlineTargetLabel?: string;
    onApply: (latex: string) => void;
    onConfirmFloating?: (latex: string) => void;
  }) => void;
  onOpenMediaModal?: (opts: { mode: MediaModalMode; title?: string; onApply: (res: MediaInsertResult) => void }) => void;
  onStartReview?: () => void;
}

interface TextSpanBox {
  str: string;
  left: number;
  top: number;
  fontSize: number;
  width: number;
}

type PdfToolMode = 'text' | 'crop';

export const StudySetWorkspace: React.FC<StudySetWorkspaceProps> = ({
  note,
  themes,
  shapesCatalog,
  appearance,
  brush,
  onChangeBrush,
  hidePenDock = false,
  compact = false,
  aiVision,
  onUpdateNote,
  onBack,
  onOpenFormulaStudio,
  onOpenMediaModal
}) => {
  const study = note.studyDoc ?? {
    pdfName: '微积分核心定理精讲讲义.pdf',
    isSamplePdf: true,
    totalPages: 3,
    activePage: 1,
    scale: 1.1
  };

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState<number>(study.totalPages ?? 1);
  const [activePage, setActivePage] = useState<number>(study.activePage ?? 1);
  const [scale, setScale] = useState<number>(study.scale ?? 1.15);
  const [toolMode, setToolMode] = useState<PdfToolMode>('text');
  const [splitRatio, setSplitRatio] = useState<number>(0.46);
  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);
  const [pageViewportSize, setPageViewportSize] = useState<{ w: number; h: number }>({ w: 620, h: 860 });
  const [selectedPdfText, setSelectedPdfText] = useState<string>('');
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [cropReadyRect, setCropReadyRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrBanner, setOcrBanner] = useState<{ latex?: string; msg: string } | null>(null);
  const [loadingPdfMsg, setLoadingPdfMsg] = useState<string>('正在载入 PDF 讲义...');
  const [missingPdf, setMissingPdf] = useState(false);
  const [selectedMapNodeId, setSelectedMapNodeId] = useState<string | null>(null);
  const [externalSyncTick, setExternalSyncTick] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  // 加载示例 PDF 或 IndexedDB 中存储的用户 PDF
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | undefined;
    setPdfDoc(null);
    setMissingPdf(false);
    setTextSpans([]);
    setLoadingPdfMsg('正在解析 PDF 页面...');
    void (async () => {
      try {
        const bytes = study.pdfBlobKey
          ? await loadPdfBlob(study.pdfBlobKey)
          : study.isSamplePdf === false ? null : buildSampleLecturePdfBytes();
        if (cancelled) return;
        if (!bytes) {
          setMissingPdf(true);
          setLoadingPdfMsg('此学习集缺少原 PDF 附件，请重新关联原文件。');
          return;
        }
        loadingTask = pdfjsLib.getDocument({
          data: bytes,
          standardFontDataUrl: './pdf_standard_fonts/'
        });
        const docProxy = await loadingTask.promise;
        if (cancelled) return;
        setPdfDoc(docProxy);
        setTotalPages(docProxy.numPages);
        setActivePage((cur) => Math.min(Math.max(1, cur), docProxy.numPages));
        setLoadingPdfMsg('');
      } catch (e) {
        if (!cancelled) setLoadingPdfMsg(`PDF 加载失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
    return () => {
      cancelled = true;
      void loadingTask?.destroy().catch(() => {});
    };
  }, [study.pdfBlobKey, study.isSamplePdf]);

  // 渲染当前 PDF 页与对齐可选择文本层
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let activeRenderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      try {
        const pageNum = Math.min(Math.max(1, activePage), pdfDoc.numPages);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        setPageViewportSize({ w: Math.round(viewport.width), h: Math.round(viewport.height) });

        const canvas = canvasRef.current;
        if (canvas) {
          const dpr = Math.max(1, window.devicePixelRatio || 1);
          canvas.width = Math.round(viewport.width * dpr);
          canvas.height = Math.round(viewport.height * dpr);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const renderTask = page.render({
              canvas: null,
              canvasContext: ctx,
              viewport,
              transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined
            });
            activeRenderTask = renderTask;
            await renderTask.promise;
          }
        }

        const content = await page.getTextContent();
        if (cancelled) return;
        const spans: TextSpanBox[] = [];
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontHeight = Math.max(8, Math.hypot(tx[2], tx[3]));
          spans.push({
            str: item.str,
            left: tx[4],
            top: tx[5] - fontHeight,
            fontSize: fontHeight,
            width: (item.width || 0) * scale
          });
        }
        setTextSpans(spans);
      } catch (err) {
        if (!cancelled) {
          setLoadingPdfMsg(`PDF 渲染异常: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    })();
    return () => {
      cancelled = true;
      activeRenderTask?.cancel();
    };
  }, [pdfDoc, activePage, scale]);

  const handleUploadPdf = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const blobKey = uid('pdf');
      await savePdfBlob(blobKey, buffer);
      const nextPage = missingPdf ? activePage : 1;
      onUpdateNote({
        studyDoc: {
          ...study,
          pdfBlobKey: blobKey,
          pdfName: file.name,
          isSamplePdf: false,
          activePage: nextPage
        }
      });
      setActivePage(nextPage);
      setCropReadyRect(null);
      setSelectedPdfText('');
    } catch {
      setLoadingPdfMsg('无法保存 PDF 附件，请检查浏览器存储空间并重试。');
    }
  };

  // 将文字/公式/截图写入右侧导图节点
  const addNodeFromExcerpt = (opts: { title: string; formula?: string; imageUrl?: string; quote?: string; attachToCurrent?: boolean }) => {
    const curMap = note.mapDoc ?? {
      nodes: [{ id: 'root', parentId: null, title: note.title || 'PDF 核心框架', x: 80, y: 240, color: 'sky' }],
      relations: [],
      frames: [],
      strokes: []
    };
    const parentId = selectedMapNodeId && curMap.nodes.some((n) => n.id === selectedMapNodeId)
      ? selectedMapNodeId
      : curMap.nodes[0]?.id ?? null;

    let nextNodes: MindNode[];
    let createdOrTargetId: string;

    if (opts.attachToCurrent && parentId) {
      createdOrTargetId = parentId;
      nextNodes = curMap.nodes.map((n) =>
        n.id === parentId
          ? {
              ...n,
              formula: opts.formula ?? n.formula,
              imageUrl: opts.imageUrl ?? n.imageUrl,
              pdfPage: activePage,
              pdfQuote: opts.quote ?? opts.title,
              body: n.body ? `${n.body}\n[P.${activePage}] ${opts.quote ?? opts.title}` : `[P.${activePage}] ${opts.quote ?? opts.title}`
            }
          : n
      );
    } else {
      const siblings = curMap.nodes.filter((n) => n.parentId === parentId).length;
      const parentNode = curMap.nodes.find((n) => n.id === parentId);
      const color =
        parentNode?.parentId === null
          ? SEMANTIC_COLORS[siblings % SEMANTIC_COLORS.length].key
          : parentNode?.color ?? 'sky';
      createdOrTargetId = uid('stnode');
      const newNode: MindNode = {
        id: createdOrTargetId,
        parentId,
        title: opts.title,
        formula: opts.formula,
        imageUrl: opts.imageUrl,
        pdfPage: activePage,
        pdfQuote: opts.quote ?? opts.title,
        color,
        x: (parentNode?.x ?? 80) + 270,
        y: (parentNode?.y ?? 220) + siblings * 72
      };
      nextNodes = autoLayoutNodes([...curMap.nodes, newNode], curMap.layout ?? 'logic-right');
    }

    const hl: StudyHighlight = {
      id: uid('hl'),
      page: activePage,
      quote: opts.quote ?? opts.title,
      nodeId: createdOrTargetId,
      color: 'sky',
      createdAt: Date.now()
    };

    onUpdateNote({
      studyDoc: {
        ...study,
        activePage,
        scale,
        totalPages,
        highlights: [...(study.highlights ?? []), hl]
      },
      mapDoc: {
        ...curMap,
        nodes: nextNodes
      }
    });
    setSelectedMapNodeId(createdOrTargetId);
    setExternalSyncTick((t) => t + 1);
    setSelectedPdfText('');
    setCropReadyRect(null);
    window.getSelection()?.removeAllRanges();
  };

  const cropCanvasFromRect = (rect: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null => {
    const src = canvasRef.current;
    if (!src || rect.w < 10 || rect.h < 10) return null;
    const dpr = src.width / Math.max(1, pageViewportSize.w);
    const out = document.createElement('canvas');
    out.width = Math.max(24, Math.round(rect.w * dpr));
    out.height = Math.max(24, Math.round(rect.h * dpr));
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(
      src,
      Math.round(rect.x * dpr),
      Math.round(rect.y * dpr),
      Math.round(rect.w * dpr),
      Math.round(rect.h * dpr),
      0,
      0,
      out.width,
      out.height
    );
    return out;
  };

  const handleCropOcr = async () => {
    if (!cropReadyRect) return;
    const cropped = cropCanvasFromRect(cropReadyRect);
    if (!cropped) return;
    setOcrBusy(true);
    setOcrBanner({ msg: '正在对框选 PDF 区域执行公式识别...' });
    try {
      const res =
        aiVision?.enabled && aiVision.apiKey.trim()
          ? await recognizeFormulaVisionApi(cropped, aiVision)
          : await recognizeFormulaCanvas(cropped, (p) => setOcrBanner({ msg: p.message }));
      setOcrBanner({ latex: res.latex, msg: `识别成功 (${res.elapsedMs}ms · ${res.sourceNote})` });
    } catch (e) {
      setOcrBanner({ msg: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcrBusy(false);
    }
  };

  const handleCropImageToMap = () => {
    if (!cropReadyRect) return;
    const cropped = cropCanvasFromRect(cropReadyRect);
    if (!cropped) return;
    const dataUrl = cropped.toDataURL('image/png');
    addNodeFromExcerpt({
      title: `PDF 第 ${activePage} 页图摘`,
      imageUrl: dataUrl,
      quote: `PDF 第 ${activePage} 页框选截图`
    });
  };

  const normalizedMarquee = useMemo(() => {
    if (!marquee) return null;
    const x = Math.min(marquee.x0, marquee.x1);
    const y = Math.min(marquee.y0, marquee.y1);
    const w = Math.abs(marquee.x1 - marquee.x0);
    const h = Math.abs(marquee.y1 - marquee.y0);
    return { x, y, w, h };
  }, [marquee]);

  const startSplitterDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const onMove = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const ratio = Math.min(0.68, Math.max(0.28, (ev.clientX - rect.left) / rect.width));
      setSplitRatio(ratio);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="study-workspace">
      {/* 顶部简洁导航栏 */}
      <div className="doc-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button type="button" className="icon-round-btn" onClick={onBack} title="返回书案">
            <ArrowLeft size={18} />
          </button>
          <input
            type="text"
            value={note.title}
            onChange={(e) => onUpdateNote({ title: e.target.value })}
            style={{
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontSize: 14.5,
              fontWeight: 700,
              minWidth: 120,
              width: 220,
              maxWidth: 260,
              textOverflow: 'ellipsis',
              overflow: 'hidden',
              whiteSpace: 'nowrap'
            }}
          />
          <span
            style={{
              fontSize: 12,
              color: 'var(--text-tertiary)',
              whiteSpace: 'nowrap',
              maxWidth: 220,
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {study.pdfName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 32, fontSize: 12, padding: '0 10px' }}
            onClick={() => pdfInputRef.current?.click()}
          >
            <UploadSimple size={14} />
            <span>{missingPdf ? '重新关联 PDF' : '导入本地 PDF'}</span>
          </button>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleUploadPdf(f);
            }}
          />
        </div>
      </div>

      {/* 左右分屏主体 */}
      <div className="study-split" ref={splitContainerRef}>
        {/* 左侧 PDF 阅读与框选摘录区 */}
        <section className="study-pdf-pane" style={{ width: `${Math.round(splitRatio * 100)}%` }}>
          <div className="pdf-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="icon-round-btn"
                style={{ width: 28, height: 28 }}
                disabled={activePage <= 1}
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
              >
                <CaretLeft size={15} />
              </button>
              <span style={{ fontSize: 12, fontWeight: 600, minWidth: 56, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                {pdfDoc ? `${activePage} / ${totalPages}` : '—'}
              </span>
              <button
                type="button"
                className="icon-round-btn"
                style={{ width: 28, height: 28 }}
                disabled={activePage >= totalPages}
                onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
              >
                <CaretRight size={15} />
              </button>
              <button
                type="button"
                className="icon-round-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
                title="缩小"
              >
                <MagnifyingGlassMinus size={14} />
              </button>
              <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                className="icon-round-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                title="放大"
              >
                <MagnifyingGlassPlus size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className={`pill-tab ${toolMode === 'text' ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => {
                  setToolMode('text');
                  setCropReadyRect(null);
                }}
              >
                <Highlighter size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                划词摘录
              </button>
              <button
                type="button"
                className={`pill-tab ${toolMode === 'crop' ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => {
                  setToolMode('crop');
                  setSelectedPdfText('');
                }}
              >
                <Crop size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                框选截图 / 识公式
              </button>
            </div>
          </div>

          <div
            className="pdf-scroll-stage"
            onMouseUp={() => {
              if (toolMode === 'text') {
                const txt = window.getSelection()?.toString().trim() ?? '';
                if (txt.length >= 2) {
                  setSelectedPdfText(txt);
                }
              }
            }}
          >
            {loadingPdfMsg && (
              <div style={{ padding: 24, fontSize: 13, color: 'var(--text-tertiary)' }}>{loadingPdfMsg}</div>
            )}

            <div
              className="pdf-page-box"
              style={{
                display: pdfDoc ? undefined : 'none',
                width: pageViewportSize.w,
                height: pageViewportSize.h,
                cursor: toolMode === 'crop' ? 'crosshair' : 'text'
              }}
              onPointerDown={(e) => {
                if (toolMode !== 'crop') return;
                const r = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - r.left;
                const y = e.clientY - r.top;
                setCropReadyRect(null);
                setOcrBanner(null);
                setMarquee({ x0: x, y0: y, x1: x, y1: y });
              }}
              onPointerMove={(e) => {
                if (toolMode !== 'crop' || !marquee) return;
                const r = e.currentTarget.getBoundingClientRect();
                setMarquee((prev) =>
                  prev ? { ...prev, x1: e.clientX - r.left, y1: e.clientY - r.top } : null
                );
              }}
              onPointerUp={() => {
                if (toolMode !== 'crop' || !marquee) return;
                const box = normalizedMarquee;
                setMarquee(null);
                if (box && box.w > 16 && box.h > 12) {
                  setCropReadyRect(box);
                }
              }}
            >
              <canvas ref={canvasRef} />
              <div className="pdf-text-layer" style={{ pointerEvents: toolMode === 'text' ? 'auto' : 'none' }}>
                {textSpans.map((sp, i) => (
                  <span
                    key={i}
                    style={{
                      left: sp.left,
                      top: sp.top,
                      fontSize: sp.fontSize,
                      minWidth: sp.width
                    }}
                  >
                    {sp.str}
                  </span>
                ))}
              </div>
              {normalizedMarquee && (
                <div
                  className="pdf-marquee-rect"
                  style={{
                    left: normalizedMarquee.x,
                    top: normalizedMarquee.y,
                    width: normalizedMarquee.w,
                    height: normalizedMarquee.h
                  }}
                />
              )}
              {cropReadyRect && !normalizedMarquee && (
                <div
                  className="pdf-marquee-rect"
                  style={{
                    left: cropReadyRect.x,
                    top: cropReadyRect.y,
                    width: cropReadyRect.w,
                    height: cropReadyRect.h
                  }}
                />
              )}
            </div>

            {/* 划词悬浮摘录工具 */}
            {selectedPdfText && (
              <div className="pdf-floating-bar">
                <span style={{ fontSize: 12, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  “{selectedPdfText}”
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                  onClick={() =>
                    addNodeFromExcerpt({
                      title: selectedPdfText.slice(0, 36),
                      quote: selectedPdfText
                    })
                  }
                >
                  <Plus size={12} />
                  <span>摘录为导图子卡</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                  onClick={() =>
                    addNodeFromExcerpt({
                      title: selectedPdfText.slice(0, 36),
                      quote: selectedPdfText,
                      attachToCurrent: true
                    })
                  }
                >
                  <Graph size={12} />
                  <span>写入当前卡</span>
                </button>
              </div>
            )}

            {/* 框选区域操作与公式识图结果条 */}
            {(cropReadyRect || ocrBanner) && (
              <div className="pdf-floating-bar" style={{ flexWrap: 'wrap', maxWidth: '94%', borderRadius: 16 }}>
                {cropReadyRect && (
                  <>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                      onClick={() => void handleCropOcr()}
                      disabled={ocrBusy}
                    >
                      <MagicWand size={12} />
                      <span>{ocrBusy ? '识别公式中...' : '识别选区公式'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                      onClick={handleCropImageToMap}
                      disabled={ocrBusy}
                    >
                      <ImageIcon size={12} />
                      <span>截图入导图</span>
                    </button>
                  </>
                )}
                {ocrBanner && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <span>{ocrBanner.msg}</span>
                    {ocrBanner.latex && <MathView latex={ocrBanner.latex} />}
                    {ocrBanner.latex && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ height: 26, fontSize: 11.5, padding: '0 9px' }}
                        onClick={() => {
                          addNodeFromExcerpt({
                            title: `PDF 公式摘录 P.${activePage}`,
                            formula: ocrBanner.latex,
                            quote: ocrBanner.latex
                          });
                          setOcrBanner(null);
                        }}
                      >
                        <FilePlus size={12} />
                        <span>生成公式导图卡</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 可拖拽分割线 */}
        <div className="study-splitter" onMouseDown={startSplitterDrag} title="拖拽调节左右比例" />

        {/* 右侧协同脑图工作台（点击卡片 [P.x] 可直接跳回左侧页码） */}
        <section className="study-map-pane">
          <MindMapEditor
            note={note}
            themes={themes}
            shapesCatalog={shapesCatalog}
            dark={appearance === 'dark'}
            brush={brush}
            onChangeBrush={onChangeBrush}
            hidePenDock={hidePenDock}
            compact={compact}
            aiVision={aiVision}
            embedded
            externalSyncTick={externalSyncTick}
            selectedIdOverride={selectedMapNodeId}
            onSelectNodeId={setSelectedMapNodeId}
            onJumpToPdfPage={(p) => setActivePage(Math.min(Math.max(1, p), totalPages))}
            onBack={onBack}
            onUpdateNote={onUpdateNote}
            onOpenFormulaStudio={onOpenFormulaStudio}
            onOpenMediaModal={onOpenMediaModal}
          />
        </section>
      </div>
    </div>
  );
};
