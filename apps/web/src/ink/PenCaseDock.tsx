import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { ActiveCanvasTool, BrushSettings, PenDockPlacement, PenSlotConfig, StrokeTool } from '../types';
import { PenNibSvg } from './PenNibSvg';
import { buildPreviewStrokePath } from './strokeRenderer';
import { useDismiss } from '../hooks/useDismiss';

export const EASTERN_INKS: Array<{ hex: string; name: string }> = [
  { hex: '#1C1B19', name: '松烟黑' },
  { hex: '#2563EB', name: '群青蓝' },
  { hex: '#DC2626', name: '朱砂红' },
  { hex: '#16A34A', name: '竹青绿' },
  { hex: '#D97706', name: '藤黄琥珀' },
  { hex: '#7C3AED', name: '紫檀紫' },
  { hex: '#0D9488', name: '青碧蓝' },
  { hex: '#64748B', name: '石墨灰' }
];

export const HIGHLIGHTER_INKS: Array<{ hex: string; name: string }> = [
  { hex: '#FACC15', name: '柠檬荧光黄' },
  { hex: '#4ADE80', name: '薄荷荧光绿' },
  { hex: '#38BDF8', name: '晴空荧光蓝' },
  { hex: '#F472B6', name: '樱花荧光粉' },
  { hex: '#C084FC', name: '丁香荧光紫' },
  { hex: '#FB923C', name: '蜜桃荧光橙' },
  { hex: '#2DD4BF', name: '冰透青柠' },
  { hex: '#FDE047', name: '柔和鹅黄' }
];

export function buildDefaultPenConfigs(dark: boolean): Record<StrokeTool, PenSlotConfig> {
  return {
    fountain: { color: dark ? '#F1F5F9' : '#1C1B19', size: 3.2, thinning: 0.62, streamline: 0.52, opacity: 1 },
    ballpoint: { color: '#2563EB', size: 2.2, thinning: 0.14, streamline: 0.44, opacity: 1 },
    brush: { color: '#DC2626', size: 5.5, thinning: 0.85, streamline: 0.58, opacity: 1 },
    pencil: { color: dark ? '#CBD5E1' : '#475569', size: 3.0, thinning: 0.38, streamline: 0.25, opacity: 0.84 },
    highlighter: { color: '#FACC15', size: 15, thinning: 0, streamline: 0.68, opacity: 0.36 },
    laser: { color: '#EF4444', size: 4.5, thinning: 0.22, streamline: 0.6, opacity: 0.96 },
    mask: { color: '#D97706', size: 12, thinning: 0, streamline: 0.5, opacity: 0.88 }
  };
}

function resolvePenSlot(settings: BrushSettings, tool: StrokeTool, dark: boolean): PenSlotConfig {
  const saved = settings.penConfigs?.[tool];
  if (saved) return saved;
  return buildDefaultPenConfigs(dark)[tool];
}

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

const PEN_TOOLS: StrokeTool[] = ['fountain', 'ballpoint', 'brush', 'pencil', 'highlighter', 'laser'];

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
 * 计算拖拽松手时的四边磁吸归属（对齐 iPadOS PencilKit 原生交互：松手永远吸附至底/左/右/顶四边之一，绝不卡在画面正中遮挡正文）：
 * 1. 若笔站外沿已推抵某侧屏幕边缘热区（左/右 56px、顶 76px、底 56px），优先吸附至该边缘；
 * 2. 否则按指针在容器内的归一化方位距离（左/右/顶/底）自动吸附到最近的一边。
 */
function resolveNearestEdge(
  pointerLocalX: number,
  pointerLocalY: number,
  hostW: number,
  hostH: number,
  unclampedBox?: { x: number; y: number; w: number; h: number } | null
): PenDockPlacement {
  const wallHits: Array<[PenDockPlacement, number]> = [];
  if (pointerLocalX <= 96) wallHits.push(['left', Math.max(0, pointerLocalX)]);
  if (hostW - pointerLocalX <= 96) wallHits.push(['right', Math.max(0, hostW - pointerLocalX)]);
  if (pointerLocalY <= 96) wallHits.push(['top', Math.max(0, pointerLocalY)]);
  if (hostH - pointerLocalY <= 92) wallHits.push(['bottom', Math.max(0, hostH - pointerLocalY)]);

  if (unclampedBox) {
    if (unclampedBox.x <= 56) wallHits.push(['left', Math.max(0, unclampedBox.x)]);
    if (unclampedBox.x + unclampedBox.w >= hostW - 56) {
      wallHits.push(['right', Math.max(0, hostW - (unclampedBox.x + unclampedBox.w))]);
    }
    if (unclampedBox.y <= 76) wallHits.push(['top', Math.max(0, unclampedBox.y)]);
    if (unclampedBox.y + unclampedBox.h >= hostH - 56) {
      wallHits.push(['bottom', Math.max(0, hostH - (unclampedBox.y + unclampedBox.h))]);
    }
  }

  if (wallHits.length > 0) {
    wallHits.sort((a, b) => a[1] - b[1]);
    return wallHits[0][0];
  }

  const nx = Math.max(0, Math.min(1, pointerLocalX / Math.max(1, hostW)));
  const ny = Math.max(0, Math.min(1, pointerLocalY / Math.max(1, hostH)));
  const candidates: Array<[PenDockPlacement, number]> = [
    ['bottom', 1 - ny],
    ['left', nx],
    ['right', 1 - nx],
    ['top', ny]
  ];
  candidates.sort((a, b) => a[1] - b[1]);
  return candidates[0][0];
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
  const isFree = Boolean(livePos);
  const isVertical = !isFree && (placement === 'left' || placement === 'right');

  useEffect(() => {
    const resetViewportScrollIfIdle = () => {
      const active = document.activeElement;
      const inOwnDock = active instanceof Node && Boolean(hostRef.current?.contains(active));
      const textFocused = !inOwnDock && isTextEntryElement(active);
      setKeyboardAvoid(textFocused);
      if (!textFocused && (window.scrollY !== 0 || window.scrollX !== 0)) {
        window.scrollTo(0, 0);
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && !hostRef.current?.contains(target) && isTextEntryElement(target)) {
        cancelGripRef.current?.();
        cancelScaleRef.current?.();
        setPopoverOpen(false);
        setPlaceMenuOpen(false);
      }
      resetViewportScrollIfIdle();
    };

    const onFocusOut = () => {
      window.setTimeout(resetViewportScrollIfIdle, 30);
      window.setTimeout(resetViewportScrollIfIdle, 180);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', resetViewportScrollIfIdle);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', resetViewportScrollIfIdle);
      cancelGripRef.current?.();
      cancelScaleRef.current?.();
    };
  }, []);

  const computedFreeXY = livePos;

  const popoverPlacement: PenDockPlacement = useMemo(() => {
    if (!computedFreeXY) return placement;
    return computedFreeXY.y < 250 ? 'top' : 'bottom';
  }, [computedFreeXY, placement]);

  const toolsList: ActiveCanvasTool[] = allowMask
    ? ['hand', 'fountain', 'ballpoint', 'brush', 'pencil', 'highlighter', 'laser', 'mask', 'eraser', 'lasso']
    : ['hand', 'fountain', 'ballpoint', 'brush', 'pencil', 'highlighter', 'laser', 'eraser', 'lasso'];

  const activePenForPreview: StrokeTool = isPenTool(settings.tool) ? settings.tool : settings.lastPen;
  const activeSlotCfg = resolvePenSlot(settings, activePenForPreview, dark);

  /** 仅修改当前选中（或最近一支）画笔自身的独立墨色、粗细、浓淡与笔锋，绝不污染其他笔 */
  const patchActivePen = (patch: Partial<PenSlotConfig>) => {
    const targetPen = activePenForPreview;
    const prevSlot = resolvePenSlot(settings, targetPen, dark);
    const nextSlot: PenSlotConfig = { ...prevSlot, ...patch };
    onChange({
      ...settings,
      ...nextSlot,
      penConfigs: {
        ...settings.penConfigs,
        [targetPen]: nextSlot
      }
    });
  };

  const previewPath = useMemo(
    () =>
      buildPreviewStrokePath(248, 42, {
        tool: activePenForPreview,
        size: activeSlotCfg.size,
        thinning: activeSlotCfg.thinning,
        streamline: activeSlotCfg.streamline
      }),
    [activePenForPreview, activeSlotCfg.size, activeSlotCfg.thinning, activeSlotCfg.streamline]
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
      const slot = resolvePenSlot(settings, t, dark);
      onChange({
        ...settings,
        ...slot,
        tool: t,
        lastPen: t,
        penConfigs: {
          ...settings.penConfigs,
          [t]: slot
        }
      });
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
      settingsRef.current.dockPlacement === 'left' || settingsRef.current.dockPlacement === 'right';
    const effScale = collapsed ? 1 : settingsRef.current.dockScale ?? 1;
    const targetHorizW = wasVertical ? (collapsed ? 132 : Math.round(540 * effScale)) : boxRect.width;
    const targetHorizH = wasVertical ? (collapsed ? 38 : Math.round(58 * effScale)) : boxRect.height;
    const startX = e.clientX;
    const startY = e.clientY;
    // 在笔头/色点按钮上提高起拖阈值至 26px，杜绝平板触控点击微抖导致误拖整条笔盒
    const dragThreshold = deferCapture ? 26 : 5;
    let dragged = false;
    let latestPos = { x: origLeft, y: origTop };
    let latestSnap: PenDockPlacement = settingsRef.current.dockPlacement ?? 'bottom';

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
        latestSnap = resolveNearestEdge(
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
        // 松手必自动磁吸停靠至最近四边（底 / 左 / 右 / 顶），彻底杜绝停留在页面中间遮挡文档
        onChange({
          ...settingsRef.current,
          dockPlacement: latestSnap,
          dockFreePos: null
        });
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

  const formatDisplayInk = (hex: string) => (hex.toLowerCase() === '#1c1b19' && dark ? '#E8EAEF' : hex);
  const displayInk = formatDisplayInk(activeSlotCfg.color);
  const activePalette = activePenForPreview === 'highlighter' ? HIGHLIGHTER_INKS : EASTERN_INKS;
  const displayedQuickInks = isVertical ? activePalette.slice(0, 3) : activePalette.slice(0, 4);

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
                    <strong>{TOOL_LABELS[activePenForPreview]}</strong>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="brush-val-chip">{activeSlotCfg.size.toFixed(1)} px</span>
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
                    <svg width="248" height="42" viewBox="0 0 248 42">
                      <path d={previewPath} fill={displayInk} fillOpacity={activeSlotCfg.opacity} />
                    </svg>
                  </div>

                  {/* 五档常用粗细一键点选（荧光笔提供更宽马克档位） */}
                  <div className="brush-size-presets">
                    {(activePenForPreview === 'highlighter' ? [8, 12, 16, 22, 28] : [1.8, 3.0, 4.5, 7.5, 12]).map((preset) => {
                      const isCur = Math.abs(activeSlotCfg.size - preset) < 0.35;
                      const dotR = activePenForPreview === 'highlighter'
                        ? Math.min(14, Math.max(5, preset * 0.48))
                        : Math.min(13, Math.max(3.5, preset * 1.05));
                      return (
                        <button
                          key={preset}
                          type="button"
                          className={`brush-size-pill ${isCur ? 'active' : ''}`}
                          onClick={() => patchActivePen({ size: preset })}
                          title={`${preset} px`}
                        >
                          <span
                            style={{
                              width: dotR,
                              height: dotR,
                              borderRadius: '50%',
                              background: isCur ? 'var(--accent)' : displayInk,
                              opacity: Math.max(0.55, activeSlotCfg.opacity)
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <div className="brush-sliders">
                    <label className="brush-slider-row">
                      <span>粗细</span>
                      <input
                        className="liquid-range"
                        type="range"
                        min={activePenForPreview === 'highlighter' ? 6 : 1.2}
                        max={activePenForPreview === 'highlighter' ? 32 : 18}
                        step={0.5}
                        value={activeSlotCfg.size}
                        onChange={(e) => patchActivePen({ size: Number(e.target.value) })}
                      />
                      <span>{activeSlotCfg.size.toFixed(1)}</span>
                    </label>

                    <label className="brush-slider-row">
                      <span>浓淡</span>
                      <input
                        className="liquid-range"
                        type="range"
                        min={0.16}
                        max={activePenForPreview === 'highlighter' ? 0.65 : 1}
                        step={0.04}
                        value={activeSlotCfg.opacity}
                        onChange={(e) => patchActivePen({ opacity: Number(e.target.value) })}
                      />
                      <span>{Math.round(activeSlotCfg.opacity * 100)}%</span>
                    </label>
                  </div>

                  {activePenForPreview !== 'highlighter' && activePenForPreview !== 'laser' && (
                    <div className="brush-feel-row">
                      <span>笔感</span>
                      <div className="brush-feel-seg">
                        {(
                          [
                            ['利落', 0.18, 0.36],
                            ['标准', 0.58, 0.52],
                            ['锋芒', 0.85, 0.64]
                          ] as Array<[string, number, number]>
                        ).map(([lbl, th, sl]) => {
                          const activeFeel = Math.abs(activeSlotCfg.thinning - th) < 0.18;
                          return (
                            <button
                              key={lbl}
                              type="button"
                              className={activeFeel ? 'active' : ''}
                              onClick={() => patchActivePen({ thinning: th, streamline: sl })}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="brush-ink-palette">
                    {activePalette.map((ink) => {
                      const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F9' : ink.hex;
                      const activeInk = activeSlotCfg.color.toLowerCase() === actual.toLowerCase();
                      return (
                        <button
                          key={ink.hex}
                          type="button"
                          className={`inkwell-dot ${activeInk ? 'active' : ''}`}
                          style={{ background: actual }}
                          onClick={() => patchActivePen({ color: actual })}
                          title={ink.name}
                        />
                      );
                    })}
                    <label className="inkwell-picker-wrap" title="为此笔单独设定自定义墨色">
                      <input
                        type="color"
                        value={activeSlotCfg.color}
                        onChange={(e) => patchActivePen({ color: e.target.value })}
                        className="inkwell-picker"
                      />
                    </label>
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
                const slotInk = isPenTool(t)
                  ? formatDisplayInk(resolvePenSlot(settings, t, dark).color)
                  : displayInk;
                return (
                  <motion.button
                    key={t}
                    type="button"
                    data-pen-tool={t}
                    className={`pencase-slot ${active ? 'active' : ''}`}
                    title={`${TOOL_LABELS[t]}${active && isPenTool(t) ? '（再点单独调此笔颜色与粗细）' : ''}`}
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
                      <PenNibSvg tool={t} inkColor={slotInk} active={active} placement={isFree ? 'bottom' : placement} />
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
                    const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F9' : ink.hex;
                    const activeInk = activeSlotCfg.color.toLowerCase() === actual.toLowerCase();
                    return (
                      <button
                        key={ink.hex}
                        type="button"
                        className={`inkwell-dot small ${activeInk ? 'active' : ''}`}
                        style={{ background: actual }}
                        onClick={() => patchActivePen({ color: actual })}
                        title={`当前画笔（${TOOL_LABELS[activePenForPreview]}）：${ink.name}`}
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
