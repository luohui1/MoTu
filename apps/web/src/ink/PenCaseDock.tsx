import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowCounterClockwise,
  ArrowUUpLeft,
  ArrowUUpRight,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Check,
  DotsSixVertical,
  X
} from '@phosphor-icons/react';
import { ActiveCanvasTool, BrushSettings, PenDockPlacement, StrokeTool } from '../types';
import { PenNibSvg } from './PenNibSvg';
import { buildPreviewStrokePath } from './strokeRenderer';
import { useDismiss } from '../hooks/useDismiss';

export const EASTERN_INKS: Array<{ hex: string; name: string }> = [
  { hex: '#1C1B19', name: '松烟黑' },
  { hex: '#2351C6', name: '群青蓝' },
  { hex: '#D63E49', name: '朱砂红' },
  { hex: '#1D9A6C', name: '竹青绿' },
  { hex: '#D98816', name: '藤黄琥珀' },
  { hex: '#6E3CBC', name: '紫檀紫' },
  { hex: '#0E9488', name: '青碧蓝' },
  { hex: '#F3F4F6', name: '月白浅墨' }
];

const TOOL_LABELS: Record<ActiveCanvasTool, string> = {
  hand: '手势移卡',
  fountain: '铱金钢笔',
  brush: '东方秀丽笔',
  ballpoint: '针管中性笔',
  pencil: '木质铅笔',
  highlighter: '斜头荧光笔',
  laser: '演示激光笔',
  mask: '记忆遮挡胶带',
  eraser: '笔画橡皮',
  lasso: '套索识别'
};

const PLACEMENT_OPTIONS: Array<{ key: PenDockPlacement; label: string }> = [
  { key: 'bottom', label: '停靠下侧' },
  { key: 'left', label: '停靠左侧' },
  { key: 'right', label: '停靠右侧' },
  { key: 'top', label: '停靠上侧' }
];

interface PenCaseDockProps {
  settings: BrushSettings;
  onChange: (next: BrushSettings) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDone?: () => void;
  dark: boolean;
  allowMask?: boolean;
  compact?: boolean;
  initialPopoverOpen?: boolean;
}

const PEN_TOOLS: StrokeTool[] = ['fountain', 'brush', 'ballpoint', 'pencil', 'highlighter'];

function isPenTool(tool: ActiveCanvasTool): tool is StrokeTool {
  return PEN_TOOLS.includes(tool as StrokeTool);
}

function isTextEntryElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['range', 'color', 'checkbox', 'radio', 'file', 'button', 'submit', 'reset'].includes(type);
  }
  return false;
}

/**
 * 可自由拖动移位、右下斜角无级缩放、四边快捷停靠且一键收起的立体笔盒：
 *   - 按住左侧 ⠿ 手柄可任意拖拽移动到屏幕任意位置（松手即驻留，不再强行弹回）
 *   - 单击 ⠿ 手柄弹出四向停靠、缩放重置与收起菜单
 *   - 按住右下角斜向手柄 ⤡ 可无级放大/缩小整个工具栏（62% ~ 135%），双击复原 100%
 *   - 平板软键盘弹出打字时自动避让隐藏，结束输入后原位恢复，绝不卡在屏幕中间
 */
export const PenCaseDock: React.FC<PenCaseDockProps> = ({
  settings,
  onChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onDone,
  dark,
  allowMask = false,
  compact = false,
  initialPopoverOpen = false
}) => {
  const [popoverOpen, setPopoverOpen] = useState(initialPopoverOpen);
  const [placeMenuOpen, setPlaceMenuOpen] = useState(false);
  const [livePos, setLivePos] = useState<{ x: number; y: number } | null>(null);
  const [liveScale, setLiveScale] = useState<number | null>(null);
  const [hostSize, setHostSize] = useState<{ w: number; h: number }>({ w: 1024, h: 720 });
  const [dockUnscaledSize, setDockUnscaledSize] = useState<{ w: number; h: number }>({ w: 480, h: 58 });
  const [keyboardAvoid, setKeyboardAvoid] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const dockCardRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const cancelGripRef = useRef<(() => void) | null>(null);
  const cancelScaleRef = useRef<(() => void) | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // 笔锋面板 / 停靠菜单：点笔坞以外任意处或按 Esc 即收起
  useDismiss(popoverOpen || placeMenuOpen, () => {
    setPopoverOpen(false);
    setPlaceMenuOpen(false);
  }, [anchorRef]);

  const placement: PenDockPlacement = settings.dockPlacement ?? 'bottom';
  const collapsed = Boolean(settings.dockCollapsed);
  const activeScale = liveScale ?? settings.dockScale ?? 1;
  const freePos = settings.dockFreePos ?? null;
  const isFree = Boolean(livePos || freePos);
  const isVertical = !isFree && (placement === 'left' || placement === 'right');

  // 观测宿主画布尺寸，确保自由拖拽位置在窗口缩放或平板横竖屏切换时永不跑出屏幕
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      setHostSize({ w: Math.max(200, el.clientWidth), h: Math.max(160, el.clientHeight) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const target = collapsed ? pillRef.current : dockCardRef.current;
    if (!target) return;
    const w = target.offsetWidth;
    const h = target.offsetHeight;
    if (w > 0 && h > 0 && (w !== dockUnscaledSize.w || h !== dockUnscaledSize.h)) {
      setDockUnscaledSize({ w, h });
    }
  }, [collapsed, isVertical, compact, settings.tool, dockUnscaledSize.w, dockUnscaledSize.h]);

  // 软键盘输入避让：在触屏设备聚焦文本输入框或 visualViewport 被软键盘明显压缩时自动隐藏笔盒
  useEffect(() => {
    const evaluateKeyboard = () => {
      const active = document.activeElement;
      const inOwnDock = active instanceof Node && Boolean(hostRef.current?.contains(active));
      const textFocused = !inOwnDock && isTextEntryElement(active);
      const vv = window.visualViewport;
      const shrunkByKb = Boolean(vv && window.innerHeight - vv.height > 120);
      const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
      setKeyboardAvoid(Boolean(textFocused && (shrunkByKb || coarse)));
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && !hostRef.current?.contains(target) && isTextEntryElement(target)) {
        cancelGripRef.current?.();
        cancelScaleRef.current?.();
        setPopoverOpen(false);
        setPlaceMenuOpen(false);
      }
      evaluateKeyboard();
    };

    const onFocusOut = () => {
      window.setTimeout(evaluateKeyboard, 30);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', evaluateKeyboard);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', evaluateKeyboard);
      cancelGripRef.current?.();
      cancelScaleRef.current?.();
    };
  }, []);

  const computedFreeXY = useMemo(() => {
    if (livePos) return livePos;
    if (!freePos) return null;
    const effScale = collapsed ? 1 : activeScale;
    const scaledW = dockUnscaledSize.w * effScale;
    const scaledH = dockUnscaledSize.h * effScale;
    const availW = Math.max(1, hostSize.w - scaledW);
    const availH = Math.max(1, hostSize.h - scaledH);
    const x = Math.round(Math.max(8, Math.min(Math.max(8, hostSize.w - scaledW - 8), freePos.xRatio * availW)));
    const y = Math.round(Math.max(8, Math.min(Math.max(8, hostSize.h - scaledH - 8), freePos.yRatio * availH)));
    return { x, y };
  }, [livePos, freePos, collapsed, activeScale, dockUnscaledSize.w, dockUnscaledSize.h, hostSize.w, hostSize.h]);

  // 自由位置若靠近画布上半区，弹出层自动向下展开避免被顶栏裁切
  const popoverPlacement: PenDockPlacement = useMemo(() => {
    if (!computedFreeXY) return placement;
    return computedFreeXY.y < 250 ? 'top' : 'bottom';
  }, [computedFreeXY, placement]);

  const toolsList: ActiveCanvasTool[] = allowMask
    ? ['hand', 'fountain', 'brush', 'ballpoint', 'pencil', 'highlighter', 'mask', 'eraser', 'lasso']
    : ['hand', 'fountain', 'brush', 'ballpoint', 'pencil', 'highlighter', 'eraser', 'lasso'];

  const activePenForPreview: StrokeTool = isPenTool(settings.tool) ? settings.tool : settings.lastPen;

  const previewPath = useMemo(
    () =>
      buildPreviewStrokePath(264, 56, {
        tool: activePenForPreview,
        size: settings.size,
        thinning: settings.thinning,
        streamline: settings.streamline
      }),
    [activePenForPreview, settings.size, settings.thinning, settings.streamline]
  );

  const setPlacement = (edge: PenDockPlacement) => {
    setPlaceMenuOpen(false);
    setPopoverOpen(false);
    setLivePos(null);
    onChange({ ...settings, dockPlacement: edge, dockFreePos: null });
  };

  const resetDockLayout = () => {
    setPlaceMenuOpen(false);
    setPopoverOpen(false);
    setLivePos(null);
    setLiveScale(null);
    onChange({ ...settings, dockPlacement: 'bottom', dockFreePos: null, dockScale: 1, dockCollapsed: false });
  };

  const setCollapsed = (nextCollapsed: boolean) => {
    setPlaceMenuOpen(false);
    setPopoverOpen(false);
    onChange({ ...settings, dockCollapsed: nextCollapsed });
  };

  const selectTool = (t: ActiveCanvasTool) => {
    setPlaceMenuOpen(false);
    if (settings.tool === t && isPenTool(t)) {
      setPopoverOpen((prev) => !prev);
      return;
    }
    setPopoverOpen(false);
    if (isPenTool(t)) {
      const defaults: Partial<BrushSettings> =
        t === 'brush'
          ? { thinning: 0.84, streamline: 0.58, opacity: 1 }
          : t === 'highlighter'
            ? { thinning: 0, streamline: 0.68, opacity: 0.34 }
            : t === 'ballpoint'
              ? { thinning: 0.14, streamline: 0.44, opacity: 1 }
              : t === 'pencil'
                ? { thinning: 0.36, streamline: 0.25, opacity: 0.78 }
                : { thinning: 0.62, streamline: 0.52, opacity: 1 };
      onChange({ ...settings, ...defaults, tool: t, lastPen: t });
    } else {
      onChange({ ...settings, tool: t });
    }
  };

  // 按住左端 ⠿ 手柄：实时 1:1 自由拖拽移动至画布任意位置；轻点弹出四边停靠与重置菜单
  const startGripPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || cancelGripRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const grip = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      grip.setPointerCapture(pointerId);
    } catch {
      // 兼容非原生捕获指针
    }

    const hostEl = hostRef.current;
    const movingEl = collapsed ? pillRef.current : anchorRef.current;
    if (!hostEl || !movingEl) return;
    const hostRect = hostEl.getBoundingClientRect();
    const boxRect = movingEl.getBoundingClientRect();

    const origLeft = boxRect.left - hostRect.left;
    const origTop = boxRect.top - hostRect.top;
    const boxW = boxRect.width;
    const boxH = boxRect.height;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragged = false;
    let latestPos = { x: origLeft, y: origTop };

    const clampPos = (rawX: number, rawY: number) => ({
      x: Math.round(Math.max(8, Math.min(Math.max(8, hostRect.width - boxW - 8), rawX))),
      y: Math.round(Math.max(8, Math.min(Math.max(8, hostRect.height - boxH - 8), rawY)))
    });

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragged && Math.hypot(dx, dy) > 5) {
        dragged = true;
        setPlaceMenuOpen(false);
        setPopoverOpen(false);
      }
      if (dragged) {
        latestPos = clampPos(origLeft + dx, origTop + dy);
        setLivePos(latestPos);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cleanup);
      window.removeEventListener('keydown', onKey);
      grip.removeEventListener('lostpointercapture', onCancel);
      cancelGripRef.current = null;
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) {
        cleanup();
        setLivePos(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        cleanup();
        setLivePos(null);
      }
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      if (dragged) {
        const availW = Math.max(1, hostRect.width - boxW);
        const availH = Math.max(1, hostRect.height - boxH);
        const xRatio = Math.max(0, Math.min(1, latestPos.x / availW));
        const yRatio = Math.max(0, Math.min(1, latestPos.y / availH));
        setLivePos(null);
        onChange({
          ...settingsRef.current,
          dockPlacement: 'bottom',
          dockFreePos: { xRatio, yRatio }
        });
      } else {
        setPopoverOpen(false);
        setPlaceMenuOpen((prev) => !prev);
      }
    };

    cancelGripRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', cleanup);
    window.addEventListener('keydown', onKey);
    grip.addEventListener('lostpointercapture', onCancel);
  };

  // 按住右下斜角手柄 ⤡：斜向无级缩放笔盒大小（0.62x ~ 1.35x）
  const startScalePointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || cancelScaleRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // 兼容非原生捕获指针
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origScale = settingsRef.current.dockScale ?? 1;
    let latestScale = origScale;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 3) {
        moved = true;
        setPopoverOpen(false);
        setPlaceMenuOpen(false);
      }
      if (moved) {
        const diagDelta = dx * 0.65 + dy * 0.65;
        latestScale = Math.round(Math.max(0.62, Math.min(1.35, origScale + diagDelta / 220)) * 100) / 100;
        setLiveScale(latestScale);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cleanup);
      handle.removeEventListener('lostpointercapture', onCancel);
      cancelScaleRef.current = null;
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) {
        cleanup();
        setLiveScale(null);
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      setLiveScale(null);
      if (moved) {
        onChange({ ...settingsRef.current, dockScale: latestScale });
      }
    };

    cancelScaleRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', cleanup);
    handle.addEventListener('lostpointercapture', onCancel);
  };

  const effectiveEdgeForIcons: PenDockPlacement = isFree ? 'bottom' : placement;

  const collapseIcon =
    effectiveEdgeForIcons === 'bottom' ? (
      <CaretDown size={15} />
    ) : effectiveEdgeForIcons === 'left' ? (
      <CaretLeft size={15} />
    ) : effectiveEdgeForIcons === 'right' ? (
      <CaretRight size={15} />
    ) : (
      <CaretUp size={15} />
    );

  const expandIcon =
    effectiveEdgeForIcons === 'bottom' ? (
      <CaretUp size={15} weight="bold" />
    ) : effectiveEdgeForIcons === 'left' ? (
      <CaretRight size={15} weight="bold" />
    ) : effectiveEdgeForIcons === 'right' ? (
      <CaretLeft size={15} weight="bold" />
    ) : (
      <CaretDown size={15} weight="bold" />
    );

  const displayInk = settings.color === '#1C1B19' && dark ? '#E8EAEF' : settings.color;
  const displayedQuickInks = isVertical ? EASTERN_INKS.slice(0, 3) : EASTERN_INKS.slice(0, 4);

  const toolSlotAnim = (active: boolean) => {
    if (!isFree && placement === 'left') {
      return { x: active ? 8 : -5, y: 0, scale: active ? 1.06 : 1 };
    }
    if (!isFree && placement === 'right') {
      return { x: active ? -8 : 5, y: 0, scale: active ? 1.06 : 1 };
    }
    if (!isFree && placement === 'top') {
      return { x: 0, y: active ? 8 : -5, scale: active ? 1.06 : 1 };
    }
    return { x: 0, y: active ? -9 : 5, scale: active ? 1.06 : 1 };
  };

  const svgRotateDeg =
    isFree ? 0 : placement === 'left' ? 90 : placement === 'right' ? -90 : placement === 'top' ? 180 : 0;

  return (
    <div
      ref={hostRef}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        opacity: keyboardAvoid ? 0 : 1,
        visibility: keyboardAvoid ? 'hidden' : 'visible',
        transition: 'opacity 0.14s ease'
      }}
    >
      {collapsed ? (
        <motion.div
          ref={pillRef}
          className={`pencase-collapsed-pill place-${placement} ${isVertical ? 'is-vertical' : ''} ${computedFreeXY ? 'is-free-pos' : ''}`}
          style={
            computedFreeXY
              ? { left: computedFreeXY.x, top: computedFreeXY.y, bottom: 'auto', right: 'auto' }
              : undefined
          }
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="pencase-grip-mini"
            data-dock-grip
            onPointerDown={startGripPointer}
            title="按住可自由拖动位置，点击切换停靠边"
          >
            <DotsSixVertical size={13} weight="bold" />
          </button>
          <button
            type="button"
            className="pencase-action-btn"
            data-dock-expand
            onClick={() => setCollapsed(false)}
            title="展开画笔坞"
          >
            <span
              className="inkwell-dot small"
              style={{ background: displayInk, width: 12, height: 12, boxShadow: 'none' }}
            />
            {!isVertical && <span>{TOOL_LABELS[settings.tool]}</span>}
            {expandIcon}
          </button>
        </motion.div>
      ) : (
        <div
          ref={anchorRef}
          className={`pencase-anchor place-${isFree ? 'bottom' : placement} ${isVertical ? 'is-vertical' : ''} ${compact ? 'compact' : ''} ${computedFreeXY ? 'is-free-pos' : ''}`}
          data-dock-placement={isFree ? 'free' : placement}
          style={
            {
              '--dock-scale': String(activeScale),
              ...(computedFreeXY
                ? { left: computedFreeXY.x, top: computedFreeXY.y, bottom: 'auto', right: 'auto' }
                : {})
            } as React.CSSProperties
          }
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* 位置切换、缩放倍率与收起轻弹窗 */}
          {placeMenuOpen && (
            <div className={`pencase-place-popover-wrap place-${popoverPlacement}`}>
              <div className="pencase-place-popover" style={{ width: 214 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="pencase-place-title">笔坞位置与大小 ({Math.round(activeScale * 100)}%)</span>
                  <button
                    type="button"
                    className="icon-round-btn"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setPlaceMenuOpen(false)}
                    title="关闭菜单"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="pencase-place-grid">
                  {PLACEMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-dock-place={opt.key}
                      className={`pencase-place-btn ${!isFree && placement === opt.key ? 'active' : ''}`}
                      onClick={() => setPlacement(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5 }}>
                  {[0.75, 1, 1.2].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      className={`pencase-place-btn ${Math.abs(activeScale - sc) < 0.04 ? 'active' : ''}`}
                      style={{ height: 26, fontSize: 11.5 }}
                      onClick={() => onChange({ ...settings, dockScale: sc })}
                    >
                      {Math.round(sc * 100)}%
                    </button>
                  ))}
                </div>
                {(isFree || Math.abs(activeScale - 1) > 0.02) && (
                  <button
                    type="button"
                    className="pencase-place-collapse-btn"
                    onClick={resetDockLayout}
                  >
                    <ArrowCounterClockwise size={13} />
                    <span>恢复默认位置与大小</span>
                  </button>
                )}
                <button
                  type="button"
                  data-dock-collapse
                  className="pencase-place-collapse-btn"
                  onClick={() => setCollapsed(true)}
                >
                  {collapseIcon}
                  <span>收起画笔坞</span>
                </button>
              </div>
            </div>
          )}

          {/* 源头锚定 S 形笔锋曲线调节弹出框 */}
          <AnimatePresence>
            {popoverOpen && (
              <div className={`brush-popover-wrap place-${popoverPlacement}`}>
                <motion.div
                  className="brush-popover"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                >
                  <div className="brush-popover-head">
                    <strong>{TOOL_LABELS[activePenForPreview]} · 笔触物理调节</strong>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="brush-val-chip">{settings.size.toFixed(1)} px</span>
                      <button
                        type="button"
                        className="icon-round-btn"
                        style={{ width: 22, height: 22 }}
                        onClick={() => setPopoverOpen(false)}
                        title="关闭面板"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>

                  <div className="brush-preview-box">
                    <svg width="264" height="56" viewBox="0 0 264 56">
                      <path d={previewPath} fill={displayInk} fillOpacity={settings.opacity} />
                    </svg>
                  </div>

                  <div className="brush-sliders">
                    <label className="brush-slider-row">
                      <span>笔幅粗细</span>
                      <input
                        type="range"
                        min={1.5}
                        max={18}
                        step={0.5}
                        value={settings.size}
                        onChange={(e) => onChange({ ...settings, size: Number(e.target.value) })}
                      />
                      <span>{settings.size.toFixed(1)}</span>
                    </label>
                    <label className="brush-slider-row">
                      <span>压感锋芒</span>
                      <input
                        type="range"
                        min={0}
                        max={0.95}
                        step={0.05}
                        value={settings.thinning}
                        onChange={(e) => onChange({ ...settings, thinning: Number(e.target.value) })}
                      />
                      <span>{Math.round(settings.thinning * 100)}%</span>
                    </label>
                    <label className="brush-slider-row">
                      <span>流线防抖</span>
                      <input
                        type="range"
                        min={0}
                        max={0.88}
                        step={0.04}
                        value={settings.streamline}
                        onChange={(e) => onChange({ ...settings, streamline: Number(e.target.value) })}
                      />
                      <span>{Math.round(settings.streamline * 100)}%</span>
                    </label>
                    <label className="brush-slider-row">
                      <span>墨水浓淡</span>
                      <input
                        type="range"
                        min={0.18}
                        max={1}
                        step={0.04}
                        value={settings.opacity}
                        onChange={(e) => onChange({ ...settings, opacity: Number(e.target.value) })}
                      />
                      <span>{Math.round(settings.opacity * 100)}%</span>
                    </label>
                  </div>

                  <div className="brush-ink-palette">
                    {EASTERN_INKS.map((ink) => {
                      const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F4' : ink.hex;
                      const activeInk = settings.color.toLowerCase() === actual.toLowerCase();
                      return (
                        <button
                          key={ink.hex}
                          type="button"
                          className={`inkwell-dot ${activeInk ? 'active' : ''}`}
                          style={{ background: actual }}
                          onClick={() => onChange({ ...settings, color: actual })}
                          title={ink.name}
                        />
                      );
                    })}
                    <input
                      type="color"
                      value={settings.color}
                      onChange={(e) => onChange({ ...settings, color: e.target.value })}
                      title="自定义调色"
                      className="inkwell-picker"
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* 立体沉浸笔坞本体 */}
          <div ref={dockCardRef} className="pencase-dock">
            {liveScale !== null && (
              <div className="pencase-scale-badge">缩放 {Math.round(activeScale * 100)}%</div>
            )}

            <button
              type="button"
              className={`pencase-grip ${placeMenuOpen || livePos !== null ? 'active' : ''}`}
              data-dock-grip
              onPointerDown={startGripPointer}
              title="按住任意拖动工具栏位置；单击展开位置与大小菜单"
            >
              <DotsSixVertical size={15} weight="bold" />
            </button>

            <div className="pencase-tools-tray">
              {toolsList.map((t) => {
                const active = settings.tool === t;
                const needRotate = t !== 'hand' && svgRotateDeg !== 0;
                return (
                  <motion.button
                    key={t}
                    type="button"
                    className={`pencase-slot ${active ? 'active' : ''}`}
                    title={`${TOOL_LABELS[t]}${active && isPenTool(t) ? '（再点调笔锋参数）' : ''}`}
                    onClick={() => selectTool(t)}
                    animate={toolSlotAnim(active)}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transform: needRotate ? `rotate(${svgRotateDeg}deg)` : undefined
                      }}
                    >
                      <PenNibSvg tool={t} inkColor={displayInk} active={active} placement={isFree ? 'bottom' : placement} />
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <div className="pencase-divider" />

            {!compact && (
              <>
                <div className="pencase-quick-inks">
                  {displayedQuickInks.map((ink) => {
                    const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F4' : ink.hex;
                    const activeInk = settings.color.toLowerCase() === actual.toLowerCase();
                    return (
                      <button
                        key={ink.hex}
                        type="button"
                        className={`inkwell-dot small ${activeInk ? 'active' : ''}`}
                        style={{ background: actual }}
                        onClick={() => onChange({ ...settings, color: actual })}
                        title={ink.name}
                      />
                    );
                  })}
                </div>
                <div className="pencase-divider" />
              </>
            )}

            <div className="pencase-actions">
              <button
                type="button"
                className="pencase-action-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="撤销 (Ctrl+Z)"
              >
                <ArrowUUpLeft size={16} />
              </button>
              <button
                type="button"
                className="pencase-action-btn"
                onClick={onRedo}
                disabled={!canRedo}
                title="重做 (Ctrl+Shift+Z)"
              >
                <ArrowUUpRight size={16} />
              </button>
              <button
                type="button"
                className="pencase-action-btn"
                data-dock-collapse
                onClick={() => setCollapsed(true)}
                title="收起工具栏"
              >
                {collapseIcon}
              </button>
              {onDone && (
                <button
                  type="button"
                  className="pencase-action-btn active"
                  style={{
                    padding: '0 10px',
                    height: 28,
                    fontSize: 12,
                    fontWeight: 600,
                    background: 'var(--accent)',
                    color: '#fff',
                    gap: 4
                  }}
                  onClick={() => {
                    setPopoverOpen(false);
                    onDone();
                  }}
                  title="退出书写并切回选择工具"
                >
                  <Check size={13} weight="bold" />
                  <span>完成</span>
                </button>
              )}
            </div>

            {/* 右下斜角无级控制大小手柄 ⤡ */}
            <button
              type="button"
              className={`pencase-scale-handle ${liveScale !== null ? 'dragging' : ''}`}
              data-dock-scale-handle
              onPointerDown={startScalePointer}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onChange({ ...settings, dockScale: 1 });
              }}
              title="按住斜拉放大/缩小工具栏（双击复原 100%）"
              aria-label="斜拉缩放工具栏大小"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.2 6.2V2.2h4M9.8 5.8v4h-4M2.5 2.5l7 7" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
