import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUUpLeft,
  ArrowUUpRight,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Check,
  DotsSixVertical,
  Function as FunctionIcon
} from '@phosphor-icons/react';
import { ActiveCanvasTool, BrushSettings, PenDockPlacement, StrokeTool } from '../types';
import { PenNibSvg } from './PenNibSvg';
import { buildPreviewStrokePath } from './strokeRenderer';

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
  onOpenFormula?: () => void;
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

function resolveNearestEdge(clientX: number, clientY: number, rect: DOMRect): PenDockPlacement {
  const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
  const candidates: Array<[PenDockPlacement, number]> = [
    ['left', nx],
    ['right', 1 - nx],
    ['top', ny],
    ['bottom', 1 - ny]
  ];
  candidates.sort((a, b) => a[1] - b[1]);
  return candidates[0][0];
}

/**
 * 可四边停靠、拖拽磁吸且可收起的 Apple PencilKit 拟真立体笔盒：
 *   - 按住两端手柄拖拽可磁吸停靠至 下侧 / 左侧 / 右侧 / 上侧，单击手柄弹出四向停靠菜单
 *   - 左侧/右侧自动切换纵向排布与向画布内侧出锋；S 型压感面板自适应朝画布内侧弹出
 *   - 任意停靠边均可一键收起为贴边迷你胶囊并点击展开
 */
export const PenCaseDock: React.FC<PenCaseDockProps> = ({
  settings,
  onChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenFormula,
  onDone,
  dark,
  allowMask = false,
  compact = false,
  initialPopoverOpen = false
}) => {
  const [popoverOpen, setPopoverOpen] = useState(initialPopoverOpen);
  const [placeMenuOpen, setPlaceMenuOpen] = useState(false);
  const [dragPreviewEdge, setDragPreviewEdge] = useState<PenDockPlacement | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const cancelGripRef = useRef<(() => void) | null>(null);

  const placement: PenDockPlacement = settings.dockPlacement ?? 'bottom';
  const collapsed = Boolean(settings.dockCollapsed);
  const isVertical = placement === 'left' || placement === 'right';

  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || hostRef.current?.contains(target)) return;
      if (!target.matches('input, textarea') && !target.isContentEditable) return;
      cancelGripRef.current?.();
      setPopoverOpen(false);
      setPlaceMenuOpen(false);
    };
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('focusin', onFocus);
      cancelGripRef.current?.();
    };
  }, []);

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
    onChange({ ...settings, dockPlacement: edge });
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

  const startGripPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || cancelGripRef.current) return;
    e.stopPropagation();
    const grip = e.currentTarget;
    const pointerId = e.pointerId;
    grip.setPointerCapture(pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    let dragged = false;
    let latestEdge: PenDockPlacement = placement;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!dragged && dist > 6) {
        dragged = true;
        setPlaceMenuOpen(false);
        setPopoverOpen(false);
      }
      if (dragged) {
        const host = hostRef.current?.parentElement ?? hostRef.current;
        const rect = host?.getBoundingClientRect();
        if (rect) {
          latestEdge = resolveNearestEdge(ev.clientX, ev.clientY, rect);
          setDragPreviewEdge(latestEdge);
        }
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
      setDragPreviewEdge(null);
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) cleanup();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cleanup();
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      if (dragged) {
        onChange({ ...settings, dockPlacement: latestEdge });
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

  const snapEdgeLabel = dragPreviewEdge
    ? PLACEMENT_OPTIONS.find((o) => o.key === dragPreviewEdge)?.label ?? ''
    : '';

  const collapseIcon =
    placement === 'bottom' ? (
      <CaretDown size={15} />
    ) : placement === 'left' ? (
      <CaretLeft size={15} />
    ) : placement === 'right' ? (
      <CaretRight size={15} />
    ) : (
      <CaretUp size={15} />
    );

  const expandIcon =
    placement === 'bottom' ? (
      <CaretUp size={15} weight="bold" />
    ) : placement === 'left' ? (
      <CaretRight size={15} weight="bold" />
    ) : placement === 'right' ? (
      <CaretLeft size={15} weight="bold" />
    ) : (
      <CaretDown size={15} weight="bold" />
    );

  const displayInk = settings.color === '#1C1B19' && dark ? '#E8EAEF' : settings.color;
  const displayedQuickInks = isVertical ? EASTERN_INKS.slice(0, 3) : EASTERN_INKS.slice(0, 4);

  const toolSlotAnim = (active: boolean) => {
    if (placement === 'left') {
      return { x: active ? 8 : -5, y: 0, scale: active ? 1.06 : 1 };
    }
    if (placement === 'right') {
      return { x: active ? -8 : 5, y: 0, scale: active ? 1.06 : 1 };
    }
    if (placement === 'top') {
      return { x: 0, y: active ? 8 : -5, scale: active ? 1.06 : 1 };
    }
    return { x: 0, y: active ? -9 : 5, scale: active ? 1.06 : 1 };
  };

  const svgRotateDeg =
    placement === 'left' ? 90 : placement === 'right' ? -90 : placement === 'top' ? 180 : 0;

  return (
    <div ref={hostRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {dragPreviewEdge && (
        <div className={`pencase-snap-preview snap-${dragPreviewEdge}`}>
          <span>松手{snapEdgeLabel}</span>
        </div>
      )}

      {collapsed ? (
        <motion.div
          className={`pencase-collapsed-pill place-${placement} ${isVertical ? 'is-vertical' : ''}`}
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
            title="拖动可更换停靠边缘"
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
          className={`pencase-anchor place-${placement} ${isVertical ? 'is-vertical' : ''} ${compact ? 'compact' : ''}`}
          data-dock-placement={placement}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* 位置切换轻弹窗 */}
          {placeMenuOpen && (
            <div className={`pencase-place-popover-wrap place-${placement}`}>
              <div className="pencase-place-popover">
                <div className="pencase-place-title">笔坞位置</div>
                <div className="pencase-place-grid">
                  {PLACEMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-dock-place={opt.key}
                      className={`pencase-place-btn ${placement === opt.key ? 'active' : ''}`}
                      onClick={() => setPlacement(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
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

          {/* 源头锚定 S 形笔锋曲线调节弹出框（自动向画布内侧展开） */}
          <AnimatePresence>
            {popoverOpen && (
              <div className={`brush-popover-wrap place-${placement}`}>
                <motion.div
                  className="brush-popover"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                >
                  <div className="brush-popover-head">
                    <strong>{TOOL_LABELS[activePenForPreview]} · 笔触物理调节</strong>
                    <span className="brush-val-chip">{settings.size.toFixed(1)} px</span>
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
          <div className="pencase-dock">
            <button
              type="button"
              className={`pencase-grip ${placeMenuOpen ? 'active' : ''}`}
              data-dock-grip
              onPointerDown={startGripPointer}
              title="按住拖动停靠至左/右/下/上侧，点击切换位置"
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
                      <PenNibSvg tool={t} inkColor={displayInk} active={active} placement={placement} />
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
              {onOpenFormula && (
                <button
                  type="button"
                  className="pencase-action-btn"
                  onClick={onOpenFormula}
                  title="公式工坊与 AI 手写公式识别"
                >
                  <FunctionIcon size={17} weight="bold" />
                </button>
              )}
              <button
                type="button"
                className="pencase-action-btn"
                data-dock-collapse
                onClick={() => setCollapsed(true)}
                title="收起笔盒"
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
          </div>
        </div>
      )}
    </div>
  );
};
