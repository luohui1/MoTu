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

const SNAP_PREVIEW_LABELS: Record<PenDockPlacement, string> = {
  left: '松手自动竖向停靠左侧',
  right: '松手自动竖向停靠右侧',
  top: '松手自动停靠顶部',
  bottom: '松手自动停靠底部'
};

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
 * 判断拖拽中的笔站是否进入四边磁吸自动停靠热区：
 * - 指针进入左/右 76px 或上 82px / 下 74px 边缘磁吸带：自动触发变形停靠
 * - 或在横排拖移时笔站自身外边缘直接贴靠/推抵屏幕四边（无论手指按在笔站左侧 ⠿、中部还是右侧都能顺滑吸附！）
 * - 处于画布中央腹地：返回 null，松手自由悬浮在当前位置
 */
function detectMagneticEdge(
  pointerLocalX: number,
  pointerLocalY: number,
  hostW: number,
  hostH: number,
  unclampedBox?: { x: number; y: number; w: number; h: number } | null
): PenDockPlacement | null {
  const hits: Array<[PenDockPlacement, number]> = [];
  if (pointerLocalX <= 76) hits.push(['left', Math.max(0, pointerLocalX)]);
  if (hostW - pointerLocalX <= 76) hits.push(['right', Math.max(0, hostW - pointerLocalX)]);
  if (pointerLocalY <= 82) hits.push(['top', Math.max(0, pointerLocalY)]);
  if (hostH - pointerLocalY <= 74) hits.push(['bottom', Math.max(0, hostH - pointerLocalY)]);

  if (unclampedBox) {
    if (unclampedBox.x <= 22) hits.push(['left', Math.max(0, unclampedBox.x)]);
    if (unclampedBox.x + unclampedBox.w >= hostW - 22) {
      hits.push(['right', Math.max(0, hostW - (unclampedBox.x + unclampedBox.w))]);
    }
    if (unclampedBox.y <= 56) hits.push(['top', Math.max(0, unclampedBox.y)]);
    if (unclampedBox.y + unclampedBox.h >= hostH - 18) {
      hits.push(['bottom', Math.max(0, hostH - (unclampedBox.y + unclampedBox.h))]);
    }
  }

  if (hits.length === 0) return null;
  hits.sort((a, b) => a[1] - b[1]);
  return hits[0][0];
}

/**
 * 四边磁吸自动变形停靠 + 画布腹地自由悬浮 + 斜角无级缩放的 Apple PencilKit 立体笔站：
 *   - 拖到左/右屏幕边缘自动竖排停靠（笔尖朝内），拖到上/下边缘自动居中横排停靠；拖在中间区域则自由驻留
 *   - 支持按住 ⠿ 手柄或笔盒磨砂空白处直接拖动；单击 ⠿ 展开位置与缩放倍率菜单
 *   - 右下（靠右停靠时为左下）斜角手柄 ⤡ 支持 62%~135% 无级缩放，双击复原 100%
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
  const [dragPreviewEdge, setDragPreviewEdge] = useState<PenDockPlacement | null>(null);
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
  const suppressClickRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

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
    setDragPreviewEdge(null);
    onChange({ ...settings, dockPlacement: edge, dockFreePos: null });
  };

  const resetDockLayout = () => {
    setPlaceMenuOpen(false);
    setPopoverOpen(false);
    setLivePos(null);
    setDragPreviewEdge(null);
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

  const beginDockDrag = (e: React.PointerEvent<HTMLElement>, openMenuOnTap: boolean, deferCapture = false) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || cancelGripRef.current) return;
    e.stopPropagation();
    const captureEl = e.currentTarget;
    const pointerId = e.pointerId;
    if (!deferCapture) {
      e.preventDefault();
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // 兼容合成指针
      }
    }

    const hostEl = hostRef.current;
    const movingEl = collapsed ? pillRef.current : anchorRef.current;
    if (!hostEl || !movingEl) return;
    const hostRect = hostEl.getBoundingClientRect();
    const boxRect = movingEl.getBoundingClientRect();

    const origLeft = boxRect.left - hostRect.left;
    const origTop = boxRect.top - hostRect.top;
    const wasVertical =
      !settingsRef.current.dockFreePos &&
      (settingsRef.current.dockPlacement === 'left' || settingsRef.current.dockPlacement === 'right');
    const effScale = collapsed ? 1 : settingsRef.current.dockScale ?? 1;
    const targetHorizW = wasVertical ? (collapsed ? 132 : Math.round(540 * effScale)) : boxRect.width;
    const targetHorizH = wasVertical ? (collapsed ? 38 : Math.round(58 * effScale)) : boxRect.height;
    const startX = e.clientX;
    const startY = e.clientY;
    const dragThreshold = deferCapture ? 9 : 5;
    let dragged = false;
    let latestPos = { x: origLeft, y: origTop };
    let latestSnap: PenDockPlacement | null = null;

    const clampPos = (rawX: number, rawY: number, w: number, h: number) => ({
      x: Math.round(Math.max(6, Math.min(Math.max(6, hostRect.width - w - 6), rawX))),
      y: Math.round(Math.max(6, Math.min(Math.max(6, hostRect.height - h - 6), rawY)))
    });

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragged && Math.hypot(dx, dy) > dragThreshold) {
        dragged = true;
        if (deferCapture) {
          suppressClickRef.current = true;
          try {
            captureEl.setPointerCapture(pointerId);
          } catch {
            // 兼容合成指针
          }
        }
        setPlaceMenuOpen(false);
        setPopoverOpen(false);
      }
      if (dragged) {
        const localX = ev.clientX - hostRect.left;
        const localY = ev.clientY - hostRect.top;
        // 若原先为左/右竖排，一旦拖离边缘进入画布即按横排尺寸跟随手指
        const rawX = wasVertical ? localX - 24 : origLeft + dx;
        const rawY = wasVertical ? localY - targetHorizH / 2 : origTop + dy;
        latestPos = clampPos(rawX, rawY, targetHorizW, targetHorizH);
        latestSnap = detectMagneticEdge(
          localX,
          localY,
          hostRect.width,
          hostRect.height,
          wasVertical ? null : { x: rawX, y: rawY, w: targetHorizW, h: targetHorizH }
        );
        setLivePos(latestPos);
        setDragPreviewEdge(latestSnap);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cleanup);
      window.removeEventListener('keydown', onKey);
      cancelGripRef.current = null;
      try {
        if (captureEl.hasPointerCapture(pointerId)) captureEl.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) {
        cleanup();
        setLivePos(null);
        setDragPreviewEdge(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        cleanup();
        setLivePos(null);
        setDragPreviewEdge(null);
      }
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      setLivePos(null);
      setDragPreviewEdge(null);
      if (dragged) {
        if (latestSnap) {
          // 进入四边磁吸区：自动变形并吸附停靠至对应边缘（左/右自动竖向排布）
          onChange({
            ...settingsRef.current,
            dockPlacement: latestSnap,
            dockFreePos: null
          });
        } else {
          // 位于画布中间区域：自由驻留
          const availW = Math.max(1, hostRect.width - targetHorizW);
          const availH = Math.max(1, hostRect.height - targetHorizH);
          const xRatio = Math.max(0, Math.min(1, latestPos.x / availW));
          const yRatio = Math.max(0, Math.min(1, latestPos.y / availH));
          onChange({
            ...settingsRef.current,
            dockPlacement: 'bottom',
            dockFreePos: { xRatio, yRatio }
          });
        }
      } else if (openMenuOnTap) {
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
  };

  // 右下（靠右停靠时为左下）斜角无级控制大小手柄 ⤡
  const startScalePointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || cancelScaleRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // 兼容合成指针
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origScale = settingsRef.current.dockScale ?? 1;
    const isRightDock = !settingsRef.current.dockFreePos && settingsRef.current.dockPlacement === 'right';
    const signX = isRightDock ? -1 : 1;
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
        const diagDelta = dx * signX * 0.65 + dy * 0.65;
        latestScale = Math.round(Math.max(0.62, Math.min(1.35, origScale + diagDelta / 220)) * 100) / 100;
        setLiveScale(latestScale);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cleanup);
      cancelScaleRef.current = null;
      try {
        if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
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

  const scaleOnLeftCorner = !isFree && placement === 'right';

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
      {/* 拖近左/右/上/下边缘时的磁吸停靠高亮槽 */}
      {dragPreviewEdge && (
        <div className={`pencase-snap-preview snap-${dragPreviewEdge}`}>
          <span>{SNAP_PREVIEW_LABELS[dragPreviewEdge]}</span>
        </div>
      )}

      {collapsed ? (
        <motion.div
          ref={pillRef}
          className={`pencase-collapsed-pill place-${placement} ${isVertical ? 'is-vertical' : ''} ${computedFreeXY ? 'is-free-pos' : ''}`}
          style={
            computedFreeXY
              ? { left: computedFreeXY.x, top: computedFreeXY.y, bottom: 'auto', right: 'auto', opacity: dragPreviewEdge ? 0.72 : 1 }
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
            onPointerDown={(e) => beginDockDrag(e, false)}
            title="拖动贴近左/右/上/下边缘可自动吸附停靠，拖到中间自由驻留"
          >
            <DotsSixVertical size={13} weight="bold" />
          </button>
          <button
            type="button"
            className="pencase-action-btn"
            data-dock-expand
            onClick={() => setCollapsed(false)}
            title="展开笔站"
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
              opacity: dragPreviewEdge ? 0.72 : 1,
              ...(computedFreeXY
                ? { left: computedFreeXY.x, top: computedFreeXY.y, bottom: 'auto', right: 'auto' }
                : {})
            } as React.CSSProperties
          }
          onPointerDown={(e) => e.stopPropagation()}
        >
          {placeMenuOpen && (
            <div className={`pencase-place-popover-wrap place-${popoverPlacement}`}>
              <div className="pencase-place-popover" style={{ width: 214 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="pencase-place-title">笔站停靠与缩放 ({Math.round(activeScale * 100)}%)</span>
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
                {(isFree || Math.abs(activeScale - 1) > 0.02 || placement !== 'bottom') && (
                  <button
                    type="button"
                    className="pencase-place-collapse-btn"
                    onClick={resetDockLayout}
                  >
                    <ArrowCounterClockwise size={13} />
                    <span>恢复底部默认与 100%</span>
                  </button>
                )}
                <button
                  type="button"
                  data-dock-collapse
                  className="pencase-place-collapse-btn"
                  onClick={() => setCollapsed(true)}
                >
                  {collapseIcon}
                  <span>收起笔站</span>
                </button>
              </div>
            </div>
          )}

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

          {/* 立体沉浸笔站本体：整条笔站任意位置按住滑动 >9px 即可整条拖移与贴边磁吸（轻点仍正常切笔换色，完全对齐 iPad PencilKit 丝滑手感） */}
          <div
            ref={dockCardRef}
            className="pencase-dock"
            style={{ touchAction: 'none' }}
            onClickCapture={(e) => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                e.stopPropagation();
                e.preventDefault();
              }
            }}
            onPointerDown={(e) => {
              const tgt = e.target as HTMLElement;
              if (tgt.closest('[data-dock-grip], [data-dock-scale-handle], input, label')) return;
              const onInteractiveBtn = Boolean(tgt.closest('button, a'));
              beginDockDrag(e, false, onInteractiveBtn);
            }}
          >
            {liveScale !== null && (
              <div className="pencase-scale-badge">缩放 {Math.round(activeScale * 100)}%</div>
            )}

            <button
              type="button"
              className={`pencase-grip ${placeMenuOpen || livePos !== null ? 'active' : ''}`}
              data-dock-grip
              onPointerDown={(e) => beginDockDrag(e, true)}
              title="按住拖到左/右/上/下边缘自动磁吸停靠，拖到中间自由驻留；单击打开菜单"
            >
              <DotsSixVertical size={16} weight="bold" />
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
                title="收起笔站"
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

            <button
              type="button"
              className={`pencase-scale-handle ${liveScale !== null ? 'dragging' : ''}`}
              style={
                scaleOnLeftCorner
                  ? { left: -6, right: 'auto', cursor: 'nesw-resize' }
                  : undefined
              }
              data-dock-scale-handle
              onPointerDown={startScalePointer}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onChange({ ...settings, dockScale: 1 });
              }}
              title="按住斜拉放大/缩小笔站（双击复原 100%）"
              aria-label="斜拉缩放笔站大小"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={scaleOnLeftCorner ? { transform: 'scaleX(-1)' } : undefined}
              >
                <path d="M2.2 6.2V2.2h4M9.8 5.8v4h-4M2.5 2.5l7 7" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
