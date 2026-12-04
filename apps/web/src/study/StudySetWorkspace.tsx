import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  BookOpenText,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  Crop,
  DownloadSimple,
  Eye,
  EyeSlash,
  Highlighter,
  MagicWand,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  SidebarSimple,
  Sparkle,
  Trash,
  UploadSimple,
  X
} from '@phosphor-icons/react';
import {
  AiVisionPrefs,
  Appearance,
  BrushSettings,
  InkStroke,
  MaskTapeItem,
  NoteItem,
  ShapeCatalogItem,
  StrokeTool,
  StudyDocument,
  StudyHighlight,
  ThemeCatalogItem
} from '../types';
import { loadPdfBlob, savePdfBlob, uid } from '../store/storage';
import { drawFadingLaserTrails, drawInkStroke, hitTestStroke } from '../ink/strokeRenderer';
import { useLaserTrails } from '../ink/useLaserTrails';
import { pointerTool } from '../ink/pointerTool';
import { PenCaseDock } from '../ink/PenCaseDock';
import {
  recognizeFormulaCanvas,
  recognizeFormulaVisionApi,
  recognizeStrokesFormula
} from '../formula/formulaOcr';
import { MathView } from '../formula/MathView';
import { buildSampleLecturePdfBytes } from './samplePdf';
import { MediaInsertResult, MediaModalMode } from '../components/MediaInsertModal';
import type { HtmlCardInsertHandler } from '../components/HtmlCard';

function resolveAssetUrl(relPath: string): string {
  try {
    return new URL(relPath, window.location.href).href;
  } catch {
    return relPath;
  }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = resolveAssetUrl('./pdf.worker.min.mjs');

const PDF_MIN_SCALE = 0.15;
const PDF_MAX_SCALE = 6.0;
const clampPdfScale = (v: number) => Math.min(PDF_MAX_SCALE, Math.max(PDF_MIN_SCALE, Number(v.toFixed(2))));

interface StudySetWorkspaceProps {
  note: NoteItem;
  themes?: ThemeCatalogItem[];
  shapesCatalog?: ShapeCatalogItem[];
  appearance: Appearance;
  brush?: BrushSettings;
  onChangeBrush?: (next: BrushSettings) => void;
  hidePenDock?: boolean;
  suspendShortcuts?: boolean;
  compact?: boolean;
  aiVision?: AiVisionPrefs;
  onUpdateNote: (patch: Partial<NoteItem>) => void;
  onBack: () => void;
  onToggleAppearance?: () => void;
  onOpenMediaModal?: (opts: { mode: MediaModalMode; title?: string; onApply: (res: MediaInsertResult) => void }) => void;
  onOpenDemoHub?: () => void;
  htmlInsertRef?: React.Ref<HtmlCardInsertHandler>;
  onStartReview?: () => void;
}

interface TextSpanBox {
  str: string;
  left: number;
  top: number;
  fontSize: number;
  width: number;
}

type PdfSelectMode = 'text' | 'crop';

export const StudySetWorkspace: React.FC<StudySetWorkspaceProps> = ({
  note,
  appearance,
  brush,
  onChangeBrush,
  hidePenDock = false,
  suspendShortcuts = false,
  compact = false,
  aiVision,
  onUpdateNote
}) => {
  const dark = appearance === 'dark';
  const initialStudy: StudyDocument = note.studyDoc ?? {
    pdfName: '',
    isSamplePdf: false,
    totalPages: 1,
    activePage: 1,
    scale: 1.2
  };

  const [study, setStudy] = useState<StudyDocument>(initialStudy);
  const studyRef = useRef<StudyDocument>(study);
  studyRef.current = study;

  const [undoStack, setUndoStack] = useState<StudyDocument[]>([]);
  const [redoStack, setRedoStack] = useState<StudyDocument[]>([]);

  const [localBrush, setLocalBrush] = useState<BrushSettings>(() => ({
    tool: 'hand',
    lastPen: 'highlighter',
    color: '#EAB308',
    size: 12,
    thinning: 0.45,
    streamline: 0.5,
    opacity: 0.42
  }));
  const activeBrush = brush ?? localBrush;
  const setBrush = onChangeBrush ?? setLocalBrush;

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState<number>(study.totalPages ?? 1);
  const [activePage, setActivePage] = useState<number>(study.activePage ?? 1);
  const [scale, setScale] = useState<number>(study.scale ?? 1.2);
  const [selectMode, setSelectMode] = useState<PdfSelectMode>('text');
  const [railOpen, setRailOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [basePageSize, setBasePageSize] = useState<{ w: number; h: number }>({ w: 595, h: 842 });
  const [pageViewportSize, setPageViewportSize] = useState<{ w: number; h: number }>({ w: 714, h: 1010 });
  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);
  const [selectedPdfText, setSelectedPdfText] = useState<string>('');
  const [copiedFlag, setCopiedFlag] = useState<string>('');
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [cropReadyRect, setCropReadyRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrBanner, setOcrBanner] = useState<{ latex?: string; msg: string } | null>(null);
  const [loadingPdfMsg, setLoadingPdfMsg] = useState<string>('');
  const [missingPdf, setMissingPdf] = useState(false);

  // 手写套索 / 遮挡胶带 / 激光笔彗星消隐态
  const [lassoIds, setLassoIds] = useState<string[]>([]);
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [maskDraft, setMaskDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const { trailsRef: laserTrailsRef, pushLaserTrail } = useLaserTrails(() => redrawInkLayer());

  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const scrollStageRef = useRef<HTMLDivElement>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const inkPointerRef = useRef<number | null>(null);
  const touchPanRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const pinchTouchMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchBaseRef = useRef<{ dist: number; scale: number } | null>(null);
  const draggingLassoRef = useRef<{ startX: number; startY: number } | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void; promise: Promise<void> } | null>(null);
  const renderChainRef = useRef<Promise<void>>(Promise.resolve());

  const hasPdfSource = Boolean(study.pdfBlobKey || study.isSamplePdf);
  const curStrokes = study.pageStrokes?.[activePage] ?? [];
  const curMasks = study.pageMasks?.[activePage] ?? [];
  const highlights = study.highlights ?? [];

  const studyLassoBounds = useMemo(() => {
    if (lassoIds.length === 0) return null;
    const picked = curStrokes.filter((s) => lassoIds.includes(s.id) && s.points.length > 0);
    if (picked.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of picked) {
      for (const p of s.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX - 10, y: minY - 10, w: maxX - minX + 20, h: maxY - minY + 20 };
  }, [curStrokes, lassoIds]);

  const commitStudy = (next: StudyDocument, recordHistory = true, titleOverride?: string) => {
    if (recordHistory) {
      setUndoStack((s) => [...s.slice(-29), studyRef.current]);
      setRedoStack([]);
    }
    studyRef.current = next;
    setStudy(next);
    onUpdateNote({
      ...(titleOverride ? { title: titleOverride } : {}),
      studyDoc: next,
      updatedAt: Date.now()
    });
  };

  const patchPageStrokes = (updater: (prev: InkStroke[]) => InkStroke[], recordHistory = true) => {
    const prevList = studyRef.current.pageStrokes?.[activePage] ?? [];
    const nextList = updater(prevList);
    commitStudy(
      {
        ...studyRef.current,
        activePage,
        scale,
        totalPages,
        pageStrokes: {
          ...(studyRef.current.pageStrokes ?? {}),
          [activePage]: nextList
        }
      },
      recordHistory
    );
  };

  const patchPageMasks = (updater: (prev: MaskTapeItem[]) => MaskTapeItem[], recordHistory = true) => {
    const prevList = studyRef.current.pageMasks?.[activePage] ?? [];
    const nextList = updater(prevList);
    commitStudy(
      {
        ...studyRef.current,
        activePage,
        scale,
        totalPages,
        pageMasks: {
          ...(studyRef.current.pageMasks ?? {}),
          [activePage]: nextList
        }
      },
      recordHistory
    );
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, studyRef.current]);
    commitStudy(prev, false);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, studyRef.current]);
    commitStudy(next, false);
  };

  // 键盘快捷键：左右翻页与撤销重做
  useEffect(() => {
    if (suspendShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // 加载 IndexedDB 中的本地 PDF 或内置示例 PDF
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | undefined;
    setPdfDoc(null);
    setMissingPdf(false);
    setTextSpans([]);

    if (!study.pdfBlobKey && !study.isSamplePdf) {
      setLoadingPdfMsg('');
      return;
    }

    setLoadingPdfMsg('正在解析 PDF 页面…');
    void (async () => {
      try {
        const bytes = study.pdfBlobKey
          ? await loadPdfBlob(study.pdfBlobKey)
          : buildSampleLecturePdfBytes();
        if (cancelled) return;
        if (!bytes) {
          setMissingPdf(true);
          setLoadingPdfMsg('原 PDF 文件未找到，请重新选择本地 PDF。');
          return;
        }
        const openWithOpts = (disableWorker: boolean) =>
          pdfjsLib.getDocument({
            data: new Uint8Array(bytes),
            cMapUrl: resolveAssetUrl('./pdf_cmaps/'),
            cMapPacked: true,
            standardFontDataUrl: resolveAssetUrl('./pdf_standard_fonts/'),
            wasmUrl: resolveAssetUrl('./pdf_wasm/'),
            isOffscreenCanvasSupported: false,
            ...(disableWorker ? { disableWorker: true } : {})
          } as Parameters<typeof pdfjsLib.getDocument>[0]);

        let docProxy: pdfjsLib.PDFDocumentProxy;
        try {
          loadingTask = openWithOpts(false);
          docProxy = await loadingTask.promise;
        } catch {
          loadingTask = openWithOpts(true);
          docProxy = await loadingTask.promise;
        }
        if (cancelled) return;
        setPdfDoc(docProxy);
        setTotalPages(docProxy.numPages);
        setActivePage((cur) => Math.min(Math.max(1, cur), docProxy.numPages));
        setLoadingPdfMsg('');
      } catch (e) {
        if (!cancelled) {
          setLoadingPdfMsg(`PDF 加载失败：${e instanceof Error ? e.message : String(e)}`);
        }
      }
    })();

    return () => {
      cancelled = true;
      void loadingTask?.destroy().catch(() => {});
    };
  }, [study.pdfBlobKey, study.isSamplePdf]);

  // 串行渲染当前 PDF 页与对齐可选择文本层（避免同一 Canvas 并发渲染冲突及平板 16MP 画布上限溢出）
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    activeRenderTaskRef.current?.cancel();

    const run = async () => {
      await renderChainRef.current.catch(() => {});
      if (cancelled) return;
      try {
        const pageNum = Math.min(Math.max(1, activePage), pdfDoc.numPages);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        setBasePageSize({ w: baseVp.width, h: baseVp.height });

        const viewport = page.getViewport({ scale });
        setPageViewportSize({ w: Math.round(viewport.width), h: Math.round(viewport.height) });

        const canvas = pdfCanvasRef.current;
        if (canvas) {
          const rawDpr = Math.max(1, window.devicePixelRatio || 1);
          const maxSide = Math.max(1, viewport.width, viewport.height);
          const safeDpr = Math.max(0.5, Math.min(rawDpr, 3840 / maxSide));
          canvas.width = Math.max(1, Math.round(viewport.width * safeDpr));
          canvas.height = Math.max(1, Math.round(viewport.height * safeDpr));
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const renderTask = page.render({
              canvas,
              canvasContext: ctx,
              viewport,
              transform: safeDpr !== 1 ? [safeDpr, 0, 0, safeDpr, 0, 0] : undefined
            });
            activeRenderTaskRef.current = renderTask;
            await renderTask.promise;
          }
        }

        const content = await page.getTextContent();
        if (cancelled) return;
        const spans: TextSpanBox[] = [];
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]));
          spans.push({
            str: item.str,
            left: tx[4],
            top: tx[5] - fontHeight,
            fontSize: fontHeight,
            width: (item.width || 0) * scale
          });
        }
        setTextSpans(spans);
        setLoadingPdfMsg('');
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          setLoadingPdfMsg(`PDF 渲染异常：${err instanceof Error ? err.message : String(err)}`);
        }
      }
    };

    renderChainRef.current = run();

    return () => {
      cancelled = true;
      activeRenderTaskRef.current?.cancel();
    };
  }, [pdfDoc, activePage, scale]);

  // 重绘当前页矢量手写与荧光批注层（按 1.0x PDF 基准坐标无损缩放）
  const redrawInkLayer = () => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rawDpr = Math.max(1, window.devicePixelRatio || 1);
    const maxSide = Math.max(1, pageViewportSize.w, pageViewportSize.h);
    const dpr = Math.max(0.5, Math.min(rawDpr, 3840 / maxSide));
    const targetW = Math.max(1, Math.round(pageViewportSize.w * dpr));
    const targetH = Math.max(1, Math.round(pageViewportSize.h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const sx = pageViewportSize.w / Math.max(1, basePageSize.w);
    const sy = pageViewportSize.h / Math.max(1, basePageSize.h);
    ctx.setTransform(dpr * sx, 0, 0, dpr * sy, 0, 0);
    ctx.clearRect(0, 0, basePageSize.w, basePageSize.h);

    for (const s of curStrokes) {
      drawInkStroke(ctx, s);
      if (lassoIds.includes(s.id) && s.points.length > 0) {
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs) - 5;
        const maxX = Math.max(...xs) + 5;
        const minY = Math.min(...ys) - 5;
        const maxY = Math.max(...ys) + 5;
        ctx.save();
        ctx.strokeStyle = '#2563EB';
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
      ctx.strokeStyle = '#2563EB';
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.4;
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
      ctx.strokeStyle = '#D97706';
      ctx.fillStyle = 'rgba(217, 119, 6, 0.32)';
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
    redrawInkLayer();
  });

  const handleUploadPdf = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const blobKey = uid('pdf');
      await savePdfBlob(blobKey, buffer);
      const nextPage = missingPdf ? activePage : 1;
      const cleanTitle = file.name.replace(/\.pdf$/i, '').trim();
      const shouldAutoRename =
        !note.title ||
        note.title === '纯 PDF' ||
        note.title === 'PDF 文档' ||
        note.title === 'PDF 学习集';
      const nextStudy: StudyDocument = {
        ...studyRef.current,
        pdfBlobKey: blobKey,
        pdfName: file.name,
        isSamplePdf: false,
        activePage: nextPage,
        pageStrokes: missingPdf ? studyRef.current.pageStrokes : {},
        pageMasks: missingPdf ? studyRef.current.pageMasks : {},
        highlights: missingPdf ? studyRef.current.highlights : []
      };
      commitStudy(nextStudy, false, shouldAutoRename && cleanTitle ? cleanTitle : undefined);
      setActivePage(nextPage);
      setLassoIds([]);
      setCropReadyRect(null);
      setSelectedPdfText('');
    } catch {
      setLoadingPdfMsg('无法保存本地 PDF，请检查浏览器存储空间后重试。');
    }
  };

  const handleLoadSamplePdf = () => {
    const nextStudy: StudyDocument = {
      ...studyRef.current,
      pdfBlobKey: undefined,
      pdfName: '微积分核心定理精讲讲义.pdf',
      isSamplePdf: true,
      activePage: 1,
      scale: 1.2
    };
    const shouldRename = !note.title || note.title === '纯 PDF' || note.title === 'PDF 文档';
    commitStudy(nextStudy, false, shouldRename ? '微积分核心定理讲义.pdf' : undefined);
    setActivePage(1);
  };

  const fitPageWidth = () => {
    const stage = scrollStageRef.current;
    if (!stage || basePageSize.w <= 0) return;
    const availW = Math.max(240, stage.clientWidth - 56);
    setScale(clampPdfScale(availW / basePageSize.w));
  };

  // 支持触控板双指捏合 / Ctrl+滚轮 15%~600% 大范围自由无级缩放
  useEffect(() => {
    const el = scrollStageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0022);
      setScale((prev) => clampPdfScale(prev * factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const changePage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setActivePage(clamped);
    setLassoIds([]);
    setSelectedPdfText('');
    setCropReadyRect(null);
    setOcrBanner(null);
  };

  const flashCopied = (label: string) => {
    setCopiedFlag(label);
    window.setTimeout(() => setCopiedFlag((cur) => (cur === label ? '' : cur)), 1600);
  };

  const copyTextSafe = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      flashCopied(label);
    } catch {
      flashCopied('复制失败');
    }
  };

  const handleSaveTextHighlight = () => {
    if (!selectedPdfText.trim()) return;
    const hl: StudyHighlight = {
      id: uid('hl'),
      page: activePage,
      quote: selectedPdfText.trim(),
      color: 'amber',
      createdAt: Date.now()
    };
    commitStudy({
      ...studyRef.current,
      activePage,
      scale,
      totalPages,
      highlights: [...(studyRef.current.highlights ?? []), hl]
    });
    setSelectedPdfText('');
    window.getSelection()?.removeAllRanges();
    flashCopied('已加入批注目录');
  };

  const handleDeleteHighlight = (hlId: string) => {
    commitStudy({
      ...studyRef.current,
      highlights: (studyRef.current.highlights ?? []).filter((h) => h.id !== hlId)
    });
  };

  // 将当前 PDF 页与手写批注合成为高清 PNG 导出
  const exportAnnotatedPagePng = () => {
    const pdfCv = pdfCanvasRef.current;
    const inkCv = inkCanvasRef.current;
    if (!pdfCv) return;
    const out = document.createElement('canvas');
    out.width = pdfCv.width;
    out.height = pdfCv.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(pdfCv, 0, 0);
    if (inkCv) {
      ctx.drawImage(inkCv, 0, 0, out.width, out.height);
    }
    const url = out.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'PDF批注').replace(/[\\/:*?"<>|]/g, '_')}_P${activePage}.png`;
    a.click();
  };

  const cropCanvasFromRect = (rect: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null => {
    const src = pdfCanvasRef.current;
    if (!src || rect.w < 10 || rect.h < 10) return null;
    const dpr = src.width / Math.max(1, pageViewportSize.w);
    const out = document.createElement('canvas');
    out.width = Math.max(24, Math.round(rect.w * dpr));
    out.height = Math.max(24, Math.round(rect.h * dpr));
    const ctx = out.getContext('2d');
    if (!ctx) return null;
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
    setOcrBanner({ msg: '正在识别框选公式…' });
    try {
      const res =
        aiVision?.enabled && aiVision.apiKey.trim()
          ? await recognizeFormulaVisionApi(cropped, aiVision)
          : await recognizeFormulaCanvas(cropped, (p) => setOcrBanner({ msg: p.message }));
      setOcrBanner({ latex: res.latex, msg: '公式识别完成' });
    } catch (e) {
      setOcrBanner({ msg: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcrBusy(false);
    }
  };

  const handleLassoFormulaOcr = async () => {
    const picked = curStrokes.filter((s) => lassoIds.includes(s.id));
    if (picked.length === 0) return;
    setOcrBusy(true);
    setOcrBanner({ msg: '正在识别手写公式…' });
    try {
      const res = await recognizeStrokesFormula(picked, aiVision, (p) => setOcrBanner({ msg: p.message }));
      setOcrBanner({ latex: res.latex, msg: '手写公式识别完成' });
    } catch (e) {
      setOcrBanner({ msg: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcrBusy(false);
    }
  };

  const handleDownloadCropPng = () => {
    if (!cropReadyRect) return;
    const cropped = cropCanvasFromRect(cropReadyRect);
    if (!cropped) return;
    const a = document.createElement('a');
    a.href = cropped.toDataURL('image/png');
    a.download = `PDF选区截图_P${activePage}.png`;
    a.click();
    setCropReadyRect(null);
  };

  const normalizedMarquee = useMemo(() => {
    if (!marquee) return null;
    const x = Math.min(marquee.x0, marquee.x1);
    const y = Math.min(marquee.y0, marquee.y1);
    const w = Math.abs(marquee.x1 - marquee.x0);
    const h = Math.abs(marquee.y1 - marquee.y0);
    return { x, y, w, h };
  }, [marquee]);

  const toPdfBaseCoords = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * basePageSize.w,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * basePageSize.h,
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.6
    };
  };

  const isPenActive = activeBrush.tool !== 'hand';

  const handlePagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    const effective = pointerTool(e.pointerType, activeBrush);

    // 手指触控：当画布处于禁原生触控状态（画笔激活或框选模式）时，执行顺滑单指滚页（笔写手移）
    if (e.pointerType === 'touch' && (isPenActive || selectMode === 'crop')) {
      touchPanRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // 指针模式（蓝色箭头）+ 框选识公式
    if (effective === 'hand') {
      if (lassoIds.length > 0) setLassoIds([]);
      if (selectMode !== 'crop') return;
      const r = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      setCropReadyRect(null);
      setOcrBanner(null);
      setMarquee({ x0: x, y0: y, x1: x, y1: y });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // 触控笔 / 鼠标处于书写、荧光笔、橡皮、遮挡胶带、套索态
    if (inkPointerRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    inkPointerRef.current = e.pointerId;
    const pt = toPdfBaseCoords(e);

    if (effective === 'eraser') {
      const remaining = curStrokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curStrokes.length) {
        patchPageStrokes(() => remaining);
      }
      return;
    }

    if (effective === 'mask') {
      setMaskDraft({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
      return;
    }

    if (effective === 'lasso') {
      const inBox =
        studyLassoBounds &&
        pt.x >= studyLassoBounds.x - 8 &&
        pt.x <= studyLassoBounds.x + studyLassoBounds.w + 8 &&
        pt.y >= studyLassoBounds.y - 8 &&
        pt.y <= studyLassoBounds.y + studyLassoBounds.h + 8;
      if (lassoIds.length > 0 && (inBox || curStrokes.some((s) => lassoIds.includes(s.id) && hitTestStroke(s, pt.x, pt.y, 20)))) {
        setUndoStack((u) => [...u.slice(-29), studyRef.current]);
        setRedoStack([]);
        draggingLassoRef.current = { startX: pt.x, startY: pt.y };
        return;
      }
      setLassoIds([]);
      setLassoPoly([{ x: pt.x, y: pt.y }]);
      return;
    }

    const strokeTool = effective as StrokeTool;
    activeStrokeRef.current = {
      id: uid('pst'),
      tool: strokeTool,
      color: activeBrush.color,
      width: strokeTool === 'laser' ? Math.max(4, activeBrush.size * 1.2) : activeBrush.size,
      thinning: activeBrush.thinning,
      streamline: activeBrush.streamline,
      opacity: strokeTool === 'highlighter' ? Math.min(0.42, activeBrush.opacity) : activeBrush.opacity,
      points: [pt]
    };
    redrawInkLayer();
  };

  const handlePagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchPanRef.current && touchPanRef.current.id === e.pointerId) {
      const stage = scrollStageRef.current;
      if (stage) {
        stage.scrollLeft -= e.clientX - touchPanRef.current.x;
        stage.scrollTop -= e.clientY - touchPanRef.current.y;
      }
      touchPanRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }

    const effective = pointerTool(e.pointerType, activeBrush);
    if (effective === 'hand') {
      if (selectMode === 'crop' && marquee) {
        const r = e.currentTarget.getBoundingClientRect();
        setMarquee((prev) => (prev ? { ...prev, x1: e.clientX - r.left, y1: e.clientY - r.top } : null));
      }
      return;
    }

    if (inkPointerRef.current !== e.pointerId) return;
    const pt = toPdfBaseCoords(e);

    if (effective === 'eraser' && e.buttons > 0) {
      const remaining = curStrokes.filter((s) => !hitTestStroke(s, pt.x, pt.y));
      if (remaining.length !== curStrokes.length) {
        patchPageStrokes(() => remaining);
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
        patchPageStrokes(
          (prev) =>
            prev.map((s) =>
              lassoIds.includes(s.id)
                ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
                : s
            ),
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
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.1) {
      pts.push(pt);
      redrawInkLayer();
    }
  };

  const handlePagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchPanRef.current && touchPanRef.current.id === e.pointerId) {
      touchPanRef.current = null;
      return;
    }

    if (marquee) {
      const box = normalizedMarquee;
      setMarquee(null);
      if (box && box.w > 16 && box.h > 12) {
        setCropReadyRect(box);
      }
      return;
    }

    if (inkPointerRef.current !== e.pointerId) return;
    inkPointerRef.current = null;

    if (maskDraft) {
      const x = Math.min(maskDraft.x0, maskDraft.x1);
      const y = Math.min(maskDraft.y0, maskDraft.y1);
      const w = Math.abs(maskDraft.x1 - maskDraft.x0);
      const h = Math.abs(maskDraft.y1 - maskDraft.y0);
      setMaskDraft(null);
      if (w > 20 && h > 14) {
        const tape: MaskTapeItem = { id: uid('pmsk'), x, y, w, h, color: '#D97706', revealed: false };
        patchPageMasks((prev) => [...prev, tape]);
      }
      return;
    }

    if (draggingLassoRef.current) {
      draggingLassoRef.current = null;
      commitStudy(studyRef.current, false);
      return;
    }

    if (activeBrush.tool === 'lasso' && lassoPoly.length > 2) {
      const xs = lassoPoly.map((p) => p.x);
      const ys = lassoPoly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const hit = curStrokes
        .filter((s) => s.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY))
        .map((s) => s.id);
      setLassoIds(hit);
      setLassoPoly([]);
      return;
    }
    setLassoPoly([]);

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!finished) return;

    if (finished.tool === 'laser') {
      pushLaserTrail(finished);
      return;
    }

    patchPageStrokes((prev) => [...prev, finished]);
  };

  const pageCursor = isPenActive
    ? activeBrush.tool === 'eraser'
      ? 'cell'
      : 'crosshair'
    : selectMode === 'crop'
      ? 'crosshair'
      : 'text';

  return (
    <div
      className="pure-pdf-workspace"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = Array.from(e.dataTransfer.files).find(
          (item) => item.type === 'application/pdf' || item.name.toLowerCase().endsWith('.pdf')
        );
        if (f) void handleUploadPdf(f);
      }}
    >
      {/* 统一三段式 2.5D 液态玻璃浮岛：仅在已载入 PDF 后显示，避免与空态导入卡重复 */}
      {hasPdfSource && (
      <header className="unified-topbar">
          <div className="unified-topbar-left">
            <button
              type="button"
              className={`icon-round-btn ${railOpen ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={() => setRailOpen((v) => !v)}
              title="页码与批注目录"
            >
              <SidebarSimple size={15} />
            </button>

            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              disabled={!pdfDoc || activePage <= 1}
              onClick={() => changePage(activePage - 1)}
              title="上一页"
            >
              <CaretLeft size={13} />
            </button>
            <span className="saved-chip" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {pdfDoc ? `第 ${activePage} / ${totalPages} 页` : '载入中'}
            </span>
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              disabled={!pdfDoc || activePage >= totalPages}
              onClick={() => changePage(activePage + 1)}
              title="下一页"
            >
              <CaretRight size={13} />
            </button>

            <span style={{ width: 1, height: 14, background: 'var(--line-subtle)', margin: '0 2px' }} />

            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setScale((s) => clampPdfScale(s / 1.18))}
              title="缩小"
            >
              <MagnifyingGlassMinus size={13} />
            </button>
            <button
              type="button"
              className="pure-pdf-zoom-readout"
              onClick={fitPageWidth}
              title="点击适应页宽（支持 Ctrl+滚轮 或双指捏合 15%~600% 自由缩放）"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setScale((s) => clampPdfScale(s * 1.18))}
              title="放大"
            >
              <MagnifyingGlassPlus size={13} />
            </button>
          </div>

          <div className="unified-tool-island">
            <button
              type="button"
              className={`unified-tool-btn ${!isPenActive && selectMode === 'text' ? 'active' : ''}`}
              onClick={() => {
                if (isPenActive) setBrush({ ...activeBrush, tool: 'hand' });
                setSelectMode('text');
                setCropReadyRect(null);
              }}
              title="切换为文本选择与高亮摘录"
            >
              <Highlighter size={14} />
              <span>划词批注</span>
            </button>

            <button
              type="button"
              className={`unified-tool-btn ${!isPenActive && selectMode === 'crop' ? 'active' : ''}`}
              onClick={() => {
                if (isPenActive) setBrush({ ...activeBrush, tool: 'hand' });
                setSelectMode('crop');
                setSelectedPdfText('');
              }}
              title="框选 PDF 数学公式转为 LaTeX"
            >
              <Crop size={14} />
              <span>框选识公式</span>
            </button>
          </div>

        <div className="unified-topbar-right">
          <button
            type="button"
            className="unified-tool-btn"
            onClick={() => pdfInputRef.current?.click()}
            title={study.pdfName || '选择本地 PDF 文件'}
          >
            <UploadSimple size={14} />
            <span>{missingPdf ? '重连 PDF' : '更换 PDF'}</span>
          </button>

          {pdfDoc && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 30, height: 30 }}
              onClick={exportAnnotatedPagePng}
              title="导出含手写批注的当前页 PNG"
            >
              <DownloadSimple size={15} />
            </button>
          )}

          {curStrokes.length > 0 && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 30, height: 30, color: 'var(--danger)' }}
              onClick={() => patchPageStrokes(() => [])}
              title="清空本页手写笔迹"
            >
              <Trash size={15} />
            </button>
          )}
        </div>
      </header>
      )}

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

      <div className="pure-pdf-body">
        {/* 左侧可收起页码与批注目录抽屉 */}
        {railOpen && hasPdfSource && (
          <aside className="pure-pdf-rail">
            <div className="pure-pdf-rail-sec">页面跳转（共 {totalPages} 页）</div>
            <div className="pure-pdf-page-list">
              {Array.from({ length: totalPages }, (_, idx) => {
                const pNum = idx + 1;
                const strokeCnt = study.pageStrokes?.[pNum]?.length ?? 0;
                const hlCnt = highlights.filter((h) => h.page === pNum).length;
                const isCur = pNum === activePage;
                return (
                  <button
                    key={pNum}
                    type="button"
                    className={`pure-pdf-page-item ${isCur ? 'active' : ''}`}
                    onClick={() => changePage(pNum)}
                  >
                    <span>第 {pNum} 页</span>
                    {(strokeCnt > 0 || hlCnt > 0) && (
                      <span className="pure-pdf-page-badge">
                        {strokeCnt > 0 ? `${strokeCnt} 笔` : ''}
                        {strokeCnt > 0 && hlCnt > 0 ? ' · ' : ''}
                        {hlCnt > 0 ? `${hlCnt} 摘` : ''}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {highlights.length > 0 && (
              <>
                <div className="pure-pdf-rail-sec" style={{ marginTop: 12 }}>
                  划词标记（{highlights.length}）
                </div>
                <div className="pure-pdf-hl-list">
                  {highlights.map((hl) => (
                    <div
                      key={hl.id}
                      className="pure-pdf-hl-card"
                      onClick={() => changePage(hl.page)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span className="pure-pdf-hl-page">P.{hl.page}</span>
                        <button
                          type="button"
                          className="icon-round-btn"
                          style={{ width: 20, height: 20 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteHighlight(hl.id);
                          }}
                          title="删除此条标记"
                        >
                          <Trash size={12} />
                        </button>
                      </div>
                      <div className="pure-pdf-hl-quote">{hl.quote}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </aside>
        )}

        {/* 全宽居中纯 PDF 沉浸阅读与原页手写舞台（支持双指无级捏合缩放） */}
        <div
          ref={scrollStageRef}
          className={`pdf-scroll-stage ${dragOver ? 'drag-over' : ''}`}
          onPointerDownCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            pinchTouchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinchTouchMapRef.current.size === 2) {
              touchPanRef.current = null;
              const pts = [...pinchTouchMapRef.current.values()];
              const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
              pinchBaseRef.current = { dist, scale };
            }
          }}
          onPointerMoveCapture={(e) => {
            if (e.pointerType !== 'touch' || !pinchTouchMapRef.current.has(e.pointerId)) return;
            pinchTouchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinchTouchMapRef.current.size === 2 && pinchBaseRef.current) {
              const pts = [...pinchTouchMapRef.current.values()];
              const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
              const ratio = dist / pinchBaseRef.current.dist;
              setScale(clampPdfScale(pinchBaseRef.current.scale * ratio));
            }
          }}
          onPointerUpCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            pinchTouchMapRef.current.delete(e.pointerId);
            if (pinchTouchMapRef.current.size < 2) pinchBaseRef.current = null;
          }}
          onPointerCancelCapture={(e) => {
            if (e.pointerType !== 'touch') return;
            pinchTouchMapRef.current.delete(e.pointerId);
            if (pinchTouchMapRef.current.size < 2) pinchBaseRef.current = null;
          }}
          onMouseUp={() => {
            if (!isPenActive && selectMode === 'text') {
              const txt = window.getSelection()?.toString().trim() ?? '';
              if (txt.length >= 2) {
                setSelectedPdfText(txt);
              }
            }
          }}
          onTouchEnd={() => {
            if (!isPenActive && selectMode === 'text') {
              window.setTimeout(() => {
                const txt = window.getSelection()?.toString().trim() ?? '';
                if (txt.length >= 2) setSelectedPdfText(txt);
              }, 80);
            }
          }}
        >
          {!hasPdfSource ? (
            <div className="pure-pdf-dropzone">
              <div className="pure-pdf-dropzone-icon">
                <BookOpenText size={28} weight="duotone" />
              </div>
              <div className="pure-pdf-dropzone-title">打开本地 PDF 文档</div>
              <div className="pure-pdf-dropzone-sub">
                全宽沉浸阅读 · 原页钢笔与荧光笔手写批注 · 框选公式转 LaTeX
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => pdfInputRef.current?.click()}
                >
                  <UploadSimple size={15} weight="bold" />
                  <span>选择本地 PDF 文件</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleLoadSamplePdf}
                >
                  <Sparkle size={14} weight="duotone" />
                  <span>体验内置微积分讲义</span>
                </button>
              </div>
              <div className="pure-pdf-dropzone-hint">支持直接将 .pdf 文件拖入此窗口</div>
            </div>
          ) : (
            <>
              {loadingPdfMsg && (
                <div className="pure-pdf-status-pill">{loadingPdfMsg}</div>
              )}

              <div
                className="pdf-page-box"
                style={{
                  display: pdfDoc ? undefined : 'none',
                  width: pageViewportSize.w,
                  height: pageViewportSize.h,
                  cursor: pageCursor,
                  touchAction: !isPenActive && selectMode === 'text' ? 'auto' : 'none'
                }}
                onPointerDown={handlePagePointerDown}
                onPointerMove={handlePagePointerMove}
                onPointerUp={handlePagePointerUp}
                onPointerCancel={handlePagePointerUp}
              >
                <canvas ref={pdfCanvasRef} style={{ display: 'block' }} />

                {/* 可选文本层（仅在蓝色选择箭头 + 划词模式下接收事件，书写态自动放行钢笔） */}
                <div
                  className="pdf-text-layer"
                  style={{ pointerEvents: !isPenActive && selectMode === 'text' ? 'auto' : 'none' }}
                >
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

                {/* 原页压感笔迹与荧光笔叠加层（multiply 混色不遮挡黑字印刷体） */}
                <canvas
                  ref={inkCanvasRef}
                  className="pdf-ink-canvas"
                  style={{
                    width: pageViewportSize.w,
                    height: pageViewportSize.h,
                    mixBlendMode: dark ? 'normal' : 'multiply'
                  }}
                />

                {/* 记忆遮挡胶带层（复习自测定理/公式时单击揭开或遮住） */}
                {curMasks.map((msk) => {
                  const sx = pageViewportSize.w / Math.max(1, basePageSize.w);
                  const sy = pageViewportSize.h / Math.max(1, basePageSize.h);
                  return (
                    <div
                      key={msk.id}
                      className={`pdf-mask-tape ${msk.revealed ? 'revealed' : ''}`}
                      style={{
                        left: msk.x * sx,
                        top: msk.y * sy,
                        width: msk.w * sx,
                        height: msk.h * sy
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        patchPageMasks((prev) =>
                          prev.map((x) => (x.id === msk.id ? { ...x, revealed: !x.revealed } : x)),
                          false
                        );
                      }}
                      title={msk.revealed ? '点击重新遮盖' : '点击揭开查看'}
                    >
                      <span className="pdf-mask-badge">
                        {msk.revealed ? <EyeSlash size={11} /> : <Eye size={11} />}
                      </span>
                      <button
                        type="button"
                        className="pdf-mask-del"
                        onClick={(e) => {
                          e.stopPropagation();
                          patchPageMasks((prev) => prev.filter((x) => x.id !== msk.id));
                        }}
                        title="移除遮挡胶带"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}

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

                {studyLassoBounds && (() => {
                  const sx = pageViewportSize.w / Math.max(1, basePageSize.w);
                  const sy = pageViewportSize.h / Math.max(1, basePageSize.h);
                  return (
                    <div
                      className="lasso-selection-box"
                      data-lasso-box
                      style={{
                        left: studyLassoBounds.x * sx,
                        top: studyLassoBounds.y * sy,
                        width: studyLassoBounds.w * sx,
                        height: studyLassoBounds.h * sy,
                        zIndex: 25
                      }}
                      title="按住拖动可整体平移圈选批注"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const pid = e.pointerId;
                        let lastX = e.clientX;
                        let lastY = e.clientY;
                        let snapshotted = false;
                        const onMove = (ev: PointerEvent) => {
                          if (ev.pointerId !== pid) return;
                          const dx = (ev.clientX - lastX) / Math.max(0.01, sx);
                          const dy = (ev.clientY - lastY) / Math.max(0.01, sy);
                          lastX = ev.clientX;
                          lastY = ev.clientY;
                          if (!snapshotted) {
                            snapshotted = true;
                            setUndoStack((u) => [...u.slice(-29), studyRef.current]);
                            setRedoStack([]);
                          }
                          patchPageStrokes(
                            (prev) =>
                              prev.map((s) =>
                                lassoIds.includes(s.id)
                                  ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
                                  : s
                              ),
                            false
                          );
                        };
                        const onUp = (ev: PointerEvent) => {
                          if (ev.pointerId !== pid) return;
                          window.removeEventListener('pointermove', onMove);
                          window.removeEventListener('pointerup', onUp, true);
                          window.removeEventListener('pointercancel', onUp, true);
                          if (snapshotted) commitStudy(studyRef.current, false);
                        };
                        window.addEventListener('pointermove', onMove);
                        window.addEventListener('pointerup', onUp, true);
                        window.addEventListener('pointercancel', onUp, true);
                      }}
                    >
                      <span className="lasso-selection-badge">按住拖移</span>
                    </div>
                  );
                })()}
              </div>

              {/* 套索选中手写批注后的快捷操作条 */}
              {lassoIds.length > 0 && (
                <div className="pdf-floating-bar">
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    已圈选 {lassoIds.length} 笔
                  </span>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                    onClick={() => void handleLassoFormulaOcr()}
                    disabled={ocrBusy}
                  >
                    <MagicWand size={12} />
                    <span>识别手写公式</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 11.5, padding: '0 10px', color: 'var(--danger)' }}
                    onClick={() => {
                      patchPageStrokes((prev) => prev.filter((s) => !lassoIds.includes(s.id)));
                      setLassoIds([]);
                    }}
                  >
                    <Trash size={12} />
                    <span>删除</span>
                  </button>
                  <button
                    type="button"
                    className="icon-round-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => setLassoIds([])}
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              {/* 纯 PDF 划词悬浮操作条（加入批注目录 / 复制文字） */}
              {selectedPdfText && (
                <div className="pdf-floating-bar">
                  <span style={{ fontSize: 12, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    “{selectedPdfText}”
                  </span>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                    onClick={handleSaveTextHighlight}
                  >
                    <Highlighter size={12} />
                    <span>加入批注标记</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                    onClick={() => {
                      void copyTextSafe(selectedPdfText, '已复制文字');
                      setSelectedPdfText('');
                      window.getSelection()?.removeAllRanges();
                    }}
                  >
                    <Copy size={12} />
                    <span>复制文字</span>
                  </button>
                  <button
                    type="button"
                    className="icon-round-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => {
                      setSelectedPdfText('');
                      window.getSelection()?.removeAllRanges();
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              {/* 框选区域公式识别与复制条 */}
              {(cropReadyRect || ocrBanner || copiedFlag) && (
                <div className="pdf-floating-bar" style={{ flexWrap: 'wrap', maxWidth: '92%' }}>
                  {copiedFlag && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                      <Check size={13} weight="bold" />
                      {copiedFlag}
                    </span>
                  )}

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
                        <span>{ocrBusy ? '识别中…' : '识别选区公式'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
                        onClick={handleDownloadCropPng}
                        disabled={ocrBusy}
                      >
                        <DownloadSimple size={12} />
                        <span>保存选区图</span>
                      </button>
                      <button
                        type="button"
                        className="icon-round-btn"
                        style={{ width: 24, height: 24 }}
                        onClick={() => {
                          setCropReadyRect(null);
                          setOcrBanner(null);
                        }}
                      >
                        <X size={12} />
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
                          style={{ height: 26, fontSize: 11.5, padding: '0 10px' }}
                          onClick={() => {
                            void copyTextSafe(`$${ocrBanner.latex}$`, '已复制 LaTeX');
                            setOcrBanner(null);
                            setCropReadyRect(null);
                          }}
                        >
                          <Copy size={12} />
                          <span>复制 LaTeX</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-round-btn"
                        style={{ width: 22, height: 22 }}
                        onClick={() => setOcrBanner(null)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 底部四边磁吸压感笔盒（支持钢笔、毛笔、荧光笔、遮挡胶带、橡皮擦、套索） */}
      {hasPdfSource && !hidePenDock && (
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
          />
        </div>
      )}
    </div>
  );
};
