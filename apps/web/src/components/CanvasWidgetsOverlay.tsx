import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowBendUpRight, ArrowsClockwise, ArrowsOutCardinal, Copy, DotsSixVertical, PencilSimple, Trash, X } from '@phosphor-icons/react';
import {
  CanvasMediaItem,
  InkShapeItem,
  ParametricFaceColors,
  ParametricShapeSpec,
  ProjectionView,
  StickyNoteColor,
  StickyNoteItem
} from '../types';
import { safeSvgViewBox, uid } from '../store/storage';
import { CardBox, resizeCardBox, ResizeCorner } from '../ink/cardInk';
import { SmartImage, SmartVideoPlayer } from './MediaRenderer';
import { HtmlCard } from './HtmlCard';
import { RichInlineText } from '../formula/MathView';
import type { NoteFile } from '../types';
import {
  buildParametricSvg,
  deriveOrthographicViews,
  PARAMETRIC_FACE_PALETTE,
  supportsProjectionViews,
  supportsUnfold
} from './parametricShapes';

export const STICKY_STYLES: Record<StickyNoteColor, { bg: string; darkBg: string; border: string; ink: string }> = {
  butter: { bg: '#FFF7C2', darkBg: '#423916', border: '#E5C954', ink: '#4A3B09' },
  blush: { bg: '#FFE2E6', darkBg: '#461F27', border: '#E88B98', ink: '#5C1B26' },
  sage: { bg: '#DEF4E4', darkBg: '#193825', border: '#66BB86', ink: '#144226' },
  sky: { bg: '#E1ECFF', darkBg: '#1D2F4F', border: '#6A9AE8', ink: '#193566' },
  peach: { bg: '#FFEAD2', darkBg: '#462C17', border: '#E69F58', ink: '#5C320D' }
};

export type SelectedWidget =
  | { kind: 'shape'; id: string }
  | { kind: 'media'; id: string }
  | { kind: 'sticky'; id: string }
  | null;

interface CanvasWidgetsOverlayProps {
  shapes: InkShapeItem[];
  mediaItems: CanvasMediaItem[];
  files?: NoteFile[];
  stickies: StickyNoteItem[];
  dark: boolean;
  /** 为 true（手势选择态）时可拖拽、旋转、三轴调参、点面着色与删除；画笔模式自动穿透 */
  interactive: boolean;
  touchDrag?: boolean;
  scale?: number;
  selected: SelectedWidget;
  onSelect: (sel: SelectedWidget) => void;
  onChangeShapes: (next: InkShapeItem[]) => void;
  onChangeMedia: (next: CanvasMediaItem[], preview?: boolean) => void;
  allowHtmlRelink?: boolean;
  onChangeStickies: (next: StickyNoteItem[], preview?: boolean) => void;
  onCardDragEnd?: (kind: 'media' | 'sticky', initial: CardBox) => void;
  onStartConnect?: (shapeId: string) => void;
}

interface DragSession {
  kind: 'shape' | 'media' | 'sticky' | 'param_axis' | 'param_rotate';
  mode: 'move' | 'resize' | 'handle' | 'rotate';
  axisId?: 'L' | 'W' | 'H' | 'apex';
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  pointerId: number;
  corner?: ResizeCorner;
  origParamLen?: number;
  origParamWidth?: number;
  origParamHeight?: number;
  origRotX?: number;
  origRotY?: number;
}

const VIEW_PILLS: Array<{ id: ProjectionView; label: string }> = [
  { id: '3d', label: '直观' },
  { id: 'front', label: '正视' },
  { id: 'side', label: '侧视' },
  { id: 'top', label: '上面' }
];

export function CardResizeHandles({
  onResize,
  onMove
}: {
  onResize: (event: React.PointerEvent, corner: ResizeCorner) => void;
  onMove?: (event: React.PointerEvent) => void;
}) {
  return (
    <>
      {/* 仅做视觉边框定界提示的三枚微点（pointer-events: none 绝不拦截移动手势） */}
      {(['nw', 'ne', 'sw'] as const).map((c) => (
        <span key={c} className={`canvas-frame-dot dot-${c}`} aria-hidden="true" />
      ))}

      {/* 左下外置专属四向移动手柄：即使图形极小或缩放到很远也能一指稳稳拖动 */}
      {onMove && (
        <div
          className="card-move-pill"
          data-move-handle
          onPointerDown={(e) => {
            e.stopPropagation();
            onMove(e);
          }}
          title="按住拖动位置（点击框内任意处同样可直接拖动）"
        >
          <ArrowsOutCardinal size={12} weight="bold" />
        </div>
      )}

      {/* 右下外置独立斜向缩放手柄：完全悬置于框体外部右下角，彻底杜绝移动时误触改大小 */}
      <div
        className="canvas-resize-handle corner-se"
        data-resize-corner="se"
        onPointerDown={(event) => {
          event.stopPropagation();
          onResize(event, 'se');
        }}
        title="按住外置手柄自由调整宽高大小"
      />
    </>
  );
}

function CanvasVideo({ src, interactive }: { src: string; interactive: boolean }) {
  const [playingMode, setPlayingMode] = useState(false);
  const playing = interactive && playingMode;
  useEffect(() => {
    if (!interactive) setPlayingMode(false);
  }, [interactive]);

  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <div style={{ height: '100%' }} onPointerDown={playing ? (event) => event.stopPropagation() : undefined}>
        <SmartVideoPlayer src={src} inputDisabled={!playing} style={{ height: '100%' }} />
      </div>
      {interactive && (
        <button type="button" className="pencase-action-btn" aria-pressed={playing}
          style={{ position: 'absolute', top: 4, right: 4 }}
          onPointerDown={(event) => event.stopPropagation()} onClick={() => setPlayingMode(!playing)}>
          {playing ? '返回书写' : '视频交互'}
        </button>
      )}
    </div>
  );
}

function magneticSnapAngle(val: number, targets: number[], threshold = 5): number {
  for (const t of targets) {
    if (Math.abs(val - t) <= threshold) return t;
  }
  return Math.round(val);
}

/**
 * 统一交互画布元件叠加层：
 * - 参数化三维/平面图形无外围边框干扰，支持 GeoGebra 3D 式画布直觉旋转、连续折纸展开、三轴拖拽长宽高、轻点表面就地浮色盘
 * - 媒体卡片与便签保持极简拖拽、改字与单条顶部浮动控制
 */
export const CanvasWidgetsOverlay: React.FC<CanvasWidgetsOverlayProps> = ({
  shapes,
  mediaItems,
  files,
  stickies,
  dark,
  interactive,
  touchDrag = false,
  scale = 1,
  selected,
  onSelect,
  onChangeShapes,
  onChangeMedia,
  allowHtmlRelink = false,
  onChangeStickies,
  onCardDragEnd,
  onStartConnect
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const editInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const lastShapeTapRef = useRef<{ id: string; ts: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!editingId) return;
    const raf = requestAnimationFrame(() => {
      editInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [editingId]);
  const [facePaintAnchor, setFacePaintAnchor] = useState<{
    shapeId: string;
    faceId: keyof ParametricFaceColors;
    faceLabel: string;
    x: number;
    y: number;
  } | null>(null);

  const faceDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const beginDrag = (pointerId: number, session: Omit<DragSession, 'pointerId'>) => {
    if (dragRef.current) return false;
    dragRef.current = { ...session, pointerId };
    return true;
  };

  useEffect(() => {
    setFacePaintAnchor(null);
  }, [selected?.id, selected?.kind]);

  useLayoutEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dx = (e.clientX - drag.startX) / scale;
      const dy = (e.clientY - drag.startY) / scale;
      const resize = (minW: number, minH: number) =>
        resizeCardBox({ id: drag.id, x: drag.origX, y: drag.origY, w: drag.origW, h: drag.origH }, drag.corner ?? 'se', dx, dy, minW, minH);

      if (drag.kind === 'param_axis') {
        onChangeShapes(
          shapes.map((s) => {
            if (s.id !== drag.id || !s.parametric) return s;
            const p = s.parametric;
            let nextL = p.length;
            let nextW = p.width;
            let nextH = p.height;
            if (drag.axisId === 'H') {
              nextH = Math.max(40, Math.min(220, Math.round((drag.origParamHeight ?? p.height) - dy)));
              if (p.kind === 'cube') nextL = nextW = nextH;
            } else if (drag.axisId === 'W') {
              nextW = Math.max(24, Math.min(180, Math.round((drag.origParamWidth ?? p.width) + dx * 0.7 - dy * 0.6)));
              if (p.kind === 'cube') nextL = nextH = nextW;
            } else {
              nextL = Math.max(40, Math.min(220, Math.round((drag.origParamLen ?? p.length) + dx)));
              if (p.kind === 'cube') nextW = nextH = nextL;
            }
            const nextSpec: ParametricShapeSpec = { ...p, length: nextL, width: nextW, height: nextH };
            const out = buildParametricSvg(nextSpec, s.color);
            return {
              ...s,
              w: Math.round(Math.max(88, out.vw * 1.05)),
              h: Math.round(Math.max(76, out.vh * 1.05)),
              viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
              paths: out.solidPaths.map((d) => ({ d })),
              parametric: nextSpec
            };
          })
        );
      } else if (drag.kind === 'param_rotate') {
        onChangeShapes(
          shapes.map((s) => {
            if (s.id !== drag.id || !s.parametric) return s;
            const rawY = (drag.origRotY ?? -32) + dx * 0.85;
            const rawX = Math.max(-85, Math.min(90, (drag.origRotX ?? 22) + dy * 0.75));
            const nextRotY = magneticSnapAngle(rawY, [-90, 0, 90, -180, 180], 4);
            const nextRotX = magneticSnapAngle(rawX, [0, 90, -90], 4);
            const nextSpec: ParametricShapeSpec = {
              ...s.parametric,
              view: '3d',
              rotX: nextRotX,
              rotY: nextRotY
            };
            const out = buildParametricSvg(nextSpec, s.color);
            return {
              ...s,
              w: Math.round(Math.max(88, out.vw * 1.05)),
              h: Math.round(Math.max(76, out.vh * 1.05)),
              viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
              paths: out.solidPaths.map((d) => ({ d })),
              parametric: nextSpec
            };
          })
        );
      } else if (drag.kind === 'shape') {
        onChangeShapes(
          shapes.map((s) =>
            s.id !== drag.id
              ? s
              : drag.mode === 'move'
                ? { ...s, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...s, ...resize(56, 44) }
          )
        );
      } else if (drag.kind === 'media') {
        onChangeMedia(
          mediaItems.map((m) =>
            m.id !== drag.id
              ? m
              : drag.mode === 'move'
                ? { ...m, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...m, ...resize(120, 84) }
          ),
          Boolean(onCardDragEnd)
        );
      } else {
        onChangeStickies(
          stickies.map((st) =>
            st.id !== drag.id
              ? st
              : drag.mode === 'move'
                ? { ...st, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...st, ...resize(120, 88) }
          ),
          Boolean(onCardDragEnd)
        );
      }
    };
    const finishDrag = (e?: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || (e && e.pointerId !== drag.pointerId)) return;
      dragRef.current = null;
      if (drag.kind === 'media' || drag.kind === 'sticky') {
        onCardDragEnd?.(drag.kind, { id: drag.id, x: drag.origX, y: drag.origY, w: drag.origW, h: drag.origH });
      }
    };
    const onBlur = () => finishDrag();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finishDrag, true);
    window.addEventListener('pointercancel', finishDrag, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [scale, shapes, mediaItems, stickies, onChangeShapes, onChangeMedia, onChangeStickies, onCardDragEnd]);

  const startDrag = (
    e: React.PointerEvent,
    kind: 'shape' | 'media' | 'sticky',
    mode: 'move' | 'resize',
    item: { id: string; x: number; y: number; w: number; h: number },
    corner?: ResizeCorner
  ) => {
    const canDrag = interactive || (touchDrag && e.pointerType === 'touch');
    if (!canDrag) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 忽略不支持捕获的虚拟事件
    }
    if (beginDrag(e.pointerId, {
      kind,
      mode,
      id: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h,
      corner
    })) onSelect({ kind, id: item.id });
  };

  const patchParametricShape = (shp: InkShapeItem, nextSpec: ParametricShapeSpec, nextStrokeColor?: string) => {
    const col = nextStrokeColor ?? shp.color;
    const out = buildParametricSvg(nextSpec, col);
    onChangeShapes(
      shapes.map((x) =>
        x.id === shp.id
          ? {
              ...x,
              color: col,
              w: Math.round(Math.max(88, out.vw * 1.05)),
              h: Math.round(Math.max(76, out.vh * 1.05)),
              viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
              paths: out.solidPaths.map((d) => ({ d })),
              parametric: nextSpec
            }
          : x
      )
    );
  };

  return (
    <div style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      {/* 1. 参数化三维/平面几何与标准矢量图形 */}
      {shapes.map((shp) => {
        const isSel = (interactive || touchDrag) && selected?.kind === 'shape' && selected.id === shp.id;
        const fill = shp.fillColor ?? shp.fill ?? 'rgba(37, 99, 235, 0.08)';
        const paramRender = shp.parametric ? buildParametricSvg(shp.parametric, shp.color) : null;
        const canViews = shp.parametric ? supportsProjectionViews(shp.parametric.kind) : false;
        const canUnfold = shp.parametric ? supportsUnfold(shp.parametric.kind) : false;
        const canRotate = Boolean(shp.parametric && (canViews || shp.parametric.kind === 'axes3d'));

        return (
          <div
            key={shp.id}
            data-shape-id={shp.id}
            style={{
              position: 'absolute',
              left: shp.x,
              top: shp.y,
              width: shp.w,
              height: shp.h,
              pointerEvents: interactive || touchDrag ? 'auto' : 'none',
              touchAction: touchDrag ? 'none' : undefined,
              cursor: interactive ? 'move' : 'default',
              outline: shp.parametric ? 'none' : isSel ? '1.5px solid var(--accent)' : 'none',
              outlineOffset: 4,
              borderRadius: 8
            }}
            onPointerDown={(e) => {
              if (!shp.parametric && (interactive || (touchDrag && e.pointerType === 'touch'))) {
                const now = performance.now();
                const prev = lastShapeTapRef.current;
                if (
                  prev &&
                  prev.id === shp.id &&
                  now - prev.ts < 480 &&
                  Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28
                ) {
                  lastShapeTapRef.current = null;
                  e.stopPropagation();
                  onSelect({ kind: 'shape', id: shp.id });
                  setEditingId(shp.id);
                  setEditingText(shp.label ?? '');
                  return;
                }
                lastShapeTapRef.current = { id: shp.id, ts: now, x: e.clientX, y: e.clientY };
              }
              startDrag(e, 'shape', 'move', shp);
            }}
            onDoubleClick={(e) => {
              if ((!interactive && !touchDrag) || shp.parametric) return;
              e.stopPropagation();
              onSelect({ kind: 'shape', id: shp.id });
              setEditingId(shp.id);
              setEditingText(shp.label ?? '');
            }}
          >
            {paramRender && shp.parametric ? (
              <svg
                width="100%"
                height="100%"
                viewBox={`0 0 ${Math.round(paramRender.vw)} ${Math.round(paramRender.vh)}`}
                preserveAspectRatio="xMidYMid meet"
              >
                {paramRender.faces.map((fc, idx) => (
                  <path
                    key={`${fc.id}_${idx}`}
                    data-face-id={fc.id}
                    d={fc.d}
                    fill={fc.fill}
                    fillOpacity={fc.opacity}
                    style={{ cursor: isSel ? 'pointer' : undefined }}
                    onPointerDown={(e) => {
                      if (!interactive || e.pointerType === 'pen') return;
                      faceDownPosRef.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerUp={(e) => {
                      if (!interactive || !isSel || !faceDownPosRef.current) return;
                      const moved = Math.hypot(e.clientX - faceDownPosRef.current.x, e.clientY - faceDownPosRef.current.y);
                      faceDownPosRef.current = null;
                      if (moved < 5) {
                        e.stopPropagation();
                        const container = e.currentTarget.closest('[data-shape-id]')?.getBoundingClientRect();
                        const localX = container ? Math.round((e.clientX - container.left) / scale) : Math.round(shp.w / 2);
                        const localY = container ? Math.round((e.clientY - container.top) / scale) : Math.round(shp.h / 2);
                        setFacePaintAnchor({
                          shapeId: shp.id,
                          faceId: fc.id,
                          faceLabel: fc.label,
                          x: localX,
                          y: localY
                        });
                      }
                    }}
                  />
                ))}
                {paramRender.dashedPaths.map((d, idx) => (
                  <path
                    key={`pd_${idx}`}
                    d={d}
                    fill="none"
                    stroke={shp.color}
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    opacity={0.55}
                    pointerEvents="none"
                  />
                ))}
                {paramRender.solidPaths.map((d, idx) => (
                  <path
                    key={`ps_${idx}`}
                    d={d}
                    fill="none"
                    stroke={shp.color}
                    strokeWidth={shp.strokeWidth ?? 2}
                    strokeDasharray={shp.strokeStyle === 'dashed' ? '6 4' : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                ))}
                {paramRender.labels.map((lb, idx) => (
                  <text
                    key={`lb_${idx}`}
                    x={lb.x}
                    y={lb.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={10.5}
                    fontWeight={600}
                    fill="#374151"
                    pointerEvents="none"
                  >
                    {lb.text}
                  </text>
                ))}
              </svg>
            ) : (
              <svg
                width="100%"
                height="100%"
                viewBox={safeSvgViewBox(shp.viewBox)}
                preserveAspectRatio="none"
                style={{ display: 'block', overflow: 'visible' }}
              >
                {shp.paths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill={p.role !== 'line' && /[Zz]\s*$/.test(p.d) ? fill : 'none'}
                    stroke={shp.color}
                    strokeWidth={shp.strokeWidth ?? 2.2}
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={shp.strokeStyle === 'dashed' ? '6 4' : undefined}
                  />
                ))}
              </svg>
            )}

            {/* GeoGebra 式三轴直接推拉控制点（L 蓝 / H 绿 / W 橙） */}
            {isSel &&
              shp.parametric &&
              paramRender?.axisHandles?.map((ah) => (
                <div
                  key={ah.id}
                  data-axis-handle={ah.id}
                  className="shape-axis-handle"
                  style={{
                    left: `${(ah.x / paramRender.vw) * 100}%`,
                    top: `${(ah.y / paramRender.vh) * 100}%`,
                    background: ah.color
                  }}
                  title={ah.label}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (beginDrag(e.pointerId, {
                      kind: 'param_axis',
                      mode: 'handle',
                      axisId: ah.id,
                      id: shp.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: shp.x,
                      origY: shp.y,
                      origW: shp.w,
                      origH: shp.h,
                      origParamLen: shp.parametric!.length,
                      origParamWidth: shp.parametric!.width,
                      origParamHeight: shp.parametric!.height
                    })) setFacePaintAnchor(null);
                  }}
                />
              ))}

            {/* 底部直观三维旋转胶囊手柄 */}
            {isSel && canRotate && shp.parametric && (
              <button
                type="button"
                className="shape-rotate-handle"
                title="按住拖动旋转三维观察视角（靠近正交视图自动磁吸）"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (beginDrag(e.pointerId, {
                    kind: 'param_rotate',
                    mode: 'rotate',
                    id: shp.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: shp.x,
                    origY: shp.y,
                    origW: shp.w,
                    origH: shp.h,
                    origRotX: shp.parametric!.rotX ?? (shp.parametric!.view === 'top' ? 90 : shp.parametric!.view === 'front' || shp.parametric!.view === 'side' ? 0 : 22),
                    origRotY: shp.parametric!.rotY ?? (shp.parametric!.view === 'side' ? -90 : shp.parametric!.view === 'front' || shp.parametric!.view === 'top' ? 0 : -32)
                  })) setFacePaintAnchor(null);
                }}
              >
                <ArrowsClockwise size={12} />
                <span>3D 旋转</span>
              </button>
            )}

            {/* 轻点面后就地浮出的单排迷你色盘 */}
            {isSel && facePaintAnchor && facePaintAnchor.shapeId === shp.id && shp.parametric && (
              <div
                className="face-swatch-mini"
                style={{ left: facePaintAnchor.x, top: facePaintAnchor.y + 22, transform: 'translateX(-50%)' }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {facePaintAnchor.faceLabel}
                </span>
                {PARAMETRIC_FACE_PALETTE.map((sw) => {
                  const curHex = shp.parametric?.faceColors?.[facePaintAnchor.faceId];
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      className={`inkwell-dot small ${curHex === sw.hex ? 'active' : ''}`}
                      style={{ width: 17, height: 17, background: sw.hex }}
                      onClick={() => {
                        patchParametricShape(shp, {
                          ...shp.parametric!,
                          faceColors: {
                            ...shp.parametric!.faceColors,
                            [facePaintAnchor.faceId]: sw.hex
                          }
                        });
                      }}
                      title={sw.name}
                    />
                  );
                })}
                <button
                  type="button"
                  className="icon-round-btn"
                  style={{ width: 20, height: 20 }}
                  onClick={() => setFacePaintAnchor(null)}
                  title="收起调色"
                >
                  <X size={11} />
                </button>
              </div>
            )}

            {editingId === shp.id ? (
              <input
                ref={(el) => {
                  editInputRef.current = el;
                }}
                value={editingText}
                placeholder="文字或 $LaTeX$…"
                onChange={(e) => setEditingText(e.target.value)}
                onBlur={() => {
                  onChangeShapes(shapes.map((x) => (x.id === shp.id ? { ...x, label: editingText } : x)));
                  setEditingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onChangeShapes(shapes.map((x) => (x.id === shp.id ? { ...x, label: editingText } : x)));
                    setEditingId(null);
                  } else if (e.key === 'Escape') {
                    setEditingId(null);
                  }
                }}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: '8%',
                  top: '50%',
                  width: '84%',
                  transform: 'translateY(-50%)',
                  textAlign: 'center',
                  fontSize: 13,
                  fontWeight: 600,
                  background: 'var(--bg-content)',
                  color: 'var(--text-primary)',
                  borderRadius: 8,
                  border: '1.5px solid var(--accent)',
                  boxShadow: 'var(--shadow-sm)',
                  padding: '4px 6px',
                  outline: 'none'
                }}
              />
            ) : (
              shp.label && (
                <div
                  style={{
                    position: 'absolute',
                    inset: '6px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1.35,
                    color:
                      fill.toLowerCase() === shp.color.toLowerCase()
                        ? '#FFFFFF'
                        : dark
                          ? '#F1F5F9'
                          : '#0F172A',
                    pointerEvents: 'none',
                    overflow: 'hidden',
                    wordBreak: 'break-word'
                  }}
                >
                  <RichInlineText text={shp.label} fontSize={13} />
                </div>
              )
            )}

            {/* 顶部极简单排上下文控制条（打字时自动收起，不遮挡文字） */}
            {isSel && (
              <>
                {editingId !== shp.id && (
                  <div className="canvas-widget-toolbar" onPointerDown={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="pencase-action-btn"
                      style={{ height: 22, padding: '0 4px', cursor: 'grab', touchAction: 'none' }}
                      onPointerDown={(e) => startDrag(e, 'shape', 'move', shp)}
                      title="按住拖动图形位置"
                    >
                      <DotsSixVertical size={13} weight="bold" />
                    </button>
                    {shp.parametric ? (
                      <>
                        {canViews &&
                          VIEW_PILLS.map((vp) => {
                            const isActive = shp.parametric?.view === vp.id;
                            return (
                              <button
                                key={vp.id}
                                type="button"
                                className={`pencase-action-btn ${isActive ? 'active' : ''}`}
                                style={{
                                  height: 22,
                                  fontSize: 11,
                                  color: isActive ? 'var(--accent)' : undefined,
                                  fontWeight: isActive ? 700 : 500
                                }}
                                onClick={() =>
                                  patchParametricShape(shp, {
                                    ...shp.parametric!,
                                    view: vp.id,
                                    unfold: 0,
                                    ...(vp.id === '3d' ? { rotX: 22, rotY: -32 } : {})
                                  })
                                }
                              >
                                {vp.label}
                              </button>
                            );
                          })}

                        {canUnfold && (
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              color: 'var(--text-secondary)',
                              padding: '0 4px'
                            }}
                            title="连续拖动查看三维折纸展开过程"
                          >
                            <span>展开</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round((shp.parametric.view === 'net' ? 1 : shp.parametric.unfold ?? 0) * 100)}
                              onChange={(e) => {
                                const t = Number(e.target.value) / 100;
                                patchParametricShape(shp, {
                                  ...shp.parametric!,
                                  view: '3d',
                                  unfold: t,
                                  rotX: t > 0.05 && (shp.parametric!.rotX ?? 22) < 35 ? 48 : shp.parametric!.rotX
                                });
                              }}
                              style={{ width: 58 }}
                            />
                          </label>
                        )}

                        <button
                          type="button"
                          className={`pencase-action-btn ${shp.parametric.showDimensions ? 'active' : ''}`}
                          style={{
                            height: 22,
                            fontSize: 11,
                            color: shp.parametric.showDimensions ? 'var(--accent)' : undefined
                          }}
                          onClick={() =>
                            patchParametricShape(shp, {
                              ...shp.parametric!,
                              showDimensions: !shp.parametric!.showDimensions
                            })
                          }
                        >
                          尺寸
                        </button>

                        <button
                          type="button"
                          className={`pencase-action-btn ${shp.parametric.showHiddenEdges ? 'active' : ''}`}
                          style={{
                            height: 22,
                            fontSize: 11,
                            color: shp.parametric.showHiddenEdges ? 'var(--accent)' : undefined
                          }}
                          onClick={() =>
                            patchParametricShape(shp, {
                              ...shp.parametric!,
                              showHiddenEdges: !shp.parametric!.showHiddenEdges
                            })
                          }
                        >
                          虚线
                        </button>

                        {canViews && (
                          <button
                            type="button"
                            className="pencase-action-btn"
                            style={{ height: 22, fontSize: 11 }}
                            onClick={() => {
                              const derived = deriveOrthographicViews(shp);
                              if (derived.length > 0) onChangeShapes([...shapes, ...derived]);
                            }}
                            title="在旁侧一键生成正视 / 侧视 / 俯视三视图"
                          >
                            + 三视图
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="pencase-action-btn"
                          style={{ height: 22, fontSize: 11, gap: 3 }}
                          onClick={() => {
                            setEditingId(shp.id);
                            setEditingText(shp.label ?? '');
                          }}
                          title="在线框内写入文字或 $LaTeX$ 公式"
                        >
                          <PencilSimple size={12} />
                          <span>文字</span>
                        </button>
                        {(() => {
                          const paperHex = dark ? '#1E2432' : '#FFFFFF';
                          const fl = fill.toLowerCase();
                          const fillKind: 'paper' | 'tint' | 'solid' | 'none' =
                            fl === 'transparent' || fl === 'none'
                              ? 'none'
                              : fl === shp.color.toLowerCase()
                                ? 'solid'
                                : fl === '#ffffff' || fl === '#1e2432'
                                  ? 'paper'
                                  : 'tint';
                          const fillLabel =
                            fillKind === 'paper'
                              ? '白底'
                              : fillKind === 'tint'
                                ? '柔彩'
                                : fillKind === 'solid'
                                  ? '实色'
                                  : '空心';
                          return (
                            <>
                              <button
                                type="button"
                                className="pencase-action-btn"
                                style={{ height: 22, fontSize: 11 }}
                                onClick={() => {
                                  const nextFill =
                                    fillKind === 'paper'
                                      ? `${shp.color}1F`
                                      : fillKind === 'tint'
                                        ? shp.color
                                        : fillKind === 'solid'
                                          ? 'transparent'
                                          : paperHex;
                                  onChangeShapes(
                                    shapes.map((x) => (x.id === shp.id ? { ...x, fillColor: nextFill } : x))
                                  );
                                }}
                                title="切换底色：白底 / 柔彩 / 实色 / 空心"
                              >
                                {fillLabel}
                              </button>
                              <button
                                type="button"
                                className="pencase-action-btn"
                                style={{ height: 22, fontSize: 11 }}
                                onClick={() =>
                                  onChangeShapes(
                                    shapes.map((x) =>
                                      x.id === shp.id
                                        ? { ...x, strokeStyle: x.strokeStyle === 'dashed' ? 'solid' : 'dashed' }
                                        : x
                                    )
                                  )
                                }
                              >
                                {shp.strokeStyle === 'dashed' ? '虚线' : '实线'}
                              </button>
                              {['#2563EB', '#1D9A6C', '#D97706', '#DC2626', '#7C3AED'].map((hex) => (
                                <button
                                  key={hex}
                                  type="button"
                                  className={`inkwell-dot small ${shp.color.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
                                  style={{ width: 14, height: 14, background: hex }}
                                  onClick={() => {
                                    const nextFill =
                                      fillKind === 'solid'
                                        ? hex
                                        : fillKind === 'tint'
                                          ? `${hex}1F`
                                          : fillKind === 'none'
                                            ? 'transparent'
                                            : paperHex;
                                    onChangeShapes(
                                      shapes.map((x) =>
                                        x.id === shp.id ? { ...x, color: hex, fillColor: nextFill } : x
                                      )
                                    );
                                  }}
                                />
                              ))}
                              <button
                                type="button"
                                className="pencase-action-btn"
                                style={{ height: 22, padding: '0 5px' }}
                                onClick={() => {
                                  const clone: InkShapeItem = {
                                    ...shp,
                                    id: uid('mshp'),
                                    x: shp.x + 28,
                                    y: shp.y + 28
                                  };
                                  onChangeShapes([...shapes, clone]);
                                  onSelect({ kind: 'shape', id: clone.id });
                                }}
                                title="复制一份同款线框/图形"
                              >
                                <Copy size={12} />
                              </button>
                            </>
                          );
                        })()}
                      </>
                    )}

                    {onStartConnect && (
                      <button
                        type="button"
                        className="pencase-action-btn"
                        style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                        onClick={() => onStartConnect(shp.id)}
                        title="连接到其他卡片或图形"
                      >
                        <ArrowBendUpRight size={12} />
                        <span>连线</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="pencase-action-btn"
                      style={{ height: 22, color: 'var(--danger)' }}
                      onClick={() => {
                        onChangeShapes(shapes.filter((x) => x.id !== shp.id));
                        onSelect(null);
                      }}
                      title="删除图形"
                    >
                      <Trash size={13} />
                    </button>
                    <button
                      type="button"
                      className="pencase-action-btn"
                      style={{ height: 22, padding: '0 4px' }}
                      onClick={() => onSelect(null)}
                      title="收起选中工具条"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                <CardResizeHandles
                  onMove={(e) => startDrag(e, 'shape', 'move', shp)}
                  onResize={(e, corner) => startDrag(e, 'shape', 'resize', shp, corner)}
                />
              </>
            )}
          </div>
        );
      })}

      {/* 2. 多媒体图片与视频卡 */}
      {mediaItems.map((m) => {
        const isSel = (interactive || touchDrag) && selected?.kind === 'media' && selected.id === m.id;
        return (
          <div
            key={m.id}
            data-media-id={m.id}
            style={{
              position: 'absolute',
              left: m.x,
              top: m.y,
              width: m.w,
              height: m.h,
              borderRadius: 12,
              background: 'var(--bg-content)',
              border: isSel ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
              boxShadow: 'var(--shadow-card)',
              padding: 6,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              pointerEvents: interactive || touchDrag ? 'auto' : 'none',
              touchAction: touchDrag ? 'none' : undefined,
              cursor: interactive ? 'move' : 'default'
            }}
            onPointerDown={(e) => startDrag(e, 'media', 'move', m)}
          >
            <div
              style={{ flex: 1, minHeight: 0, borderRadius: 8, overflow: 'hidden' }}
            >
              {m.kind === 'html' ? (
                <HtmlCard entryFileId={m.src} files={files} interactive={interactive}
                  onRelink={allowHtmlRelink ? (file) => {
                    onChangeMedia(mediaItems.map((item) => item.id === m.id ? { ...item, src: file.id } : item));
                  } : undefined} />
              ) : m.kind === 'image' ? (
                <SmartImage
                  src={m.src}
                  alt={m.caption}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <CanvasVideo key={m.src} src={m.src} interactive={interactive} />
              )}
            </div>
            {m.caption && (
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  padding: '0 4px'
                }}
              >
                {m.caption}
              </div>
            )}

            {isSel && (
              <>
                <div className="canvas-widget-toolbar" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, padding: '0 6px', cursor: 'grab', touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, 'media', 'move', m)}
                    title="按住拖动卡片位置"
                  >
                    <DotsSixVertical size={13} weight="bold" />
                    <span>移动</span>
                  </button>
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, color: 'var(--danger)' }}
                    onClick={() => {
                      onChangeMedia(mediaItems.filter((x) => x.id !== m.id));
                      onSelect(null);
                    }}
                    title="移除媒体"
                  >
                    <Trash size={13} />
                    <span>移除</span>
                  </button>
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, padding: '0 4px' }}
                    onClick={() => onSelect(null)}
                    title="收起选中工具条"
                  >
                    <X size={13} />
                  </button>
                </div>
                <CardResizeHandles
                  onMove={(e) => startDrag(e, 'media', 'move', m)}
                  onResize={(e, corner) => startDrag(e, 'media', 'resize', m, corner)}
                />
              </>
            )}
          </div>
        );
      })}

      {/* 3. 纸质彩色便利贴 */}
      {stickies.map((st) => {
        const isSel = (interactive || touchDrag) && selected?.kind === 'sticky' && selected.id === st.id;
        const spec = STICKY_STYLES[st.color] ?? STICKY_STYLES.butter;
        return (
          <div
            key={st.id}
            data-sticky-id={st.id}
            style={{
              position: 'absolute',
              left: st.x,
              top: st.y,
              width: st.w,
              height: st.h,
              borderRadius: 12,
              background: dark ? spec.darkBg : spec.bg,
              border: `1.5px solid ${isSel ? 'var(--accent)' : spec.border}`,
              boxShadow: '0 8px 20px rgba(24, 20, 14, 0.12)',
              padding: '10px 12px',
              pointerEvents: interactive || touchDrag ? 'auto' : 'none',
              touchAction: touchDrag ? 'none' : undefined,
              cursor: interactive ? 'move' : 'default',
              display: 'flex',
              flexDirection: 'column'
            }}
            onPointerDown={(e) => startDrag(e, 'sticky', 'move', st)}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              setEditingId(st.id);
              setEditingText(st.text);
            }}
          >
            {editingId === st.id ? (
              <textarea
                ref={(el) => {
                  editInputRef.current = el;
                }}
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                onBlur={() => {
                  onChangeStickies(stickies.map((x) => (x.id === st.id ? { ...x, text: editingText } : x)));
                  setEditingId(null);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingId(null);
                  }
                }}
                style={{
                  flex: 1,
                  width: '100%',
                  background: 'transparent',
                  color: dark ? '#F5F2EB' : spec.ink,
                  fontSize: 13,
                  lineHeight: 1.5,
                  resize: 'none'
                }}
              />
            ) : (
              <div
                style={{
                  flex: 1,
                  color: dark ? '#F5F2EB' : spec.ink,
                  fontSize: 13,
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                  overflowY: 'auto'
                }}
              >
                {st.text || '双击编辑便签内容...'}
              </div>
            )}

            {isSel && (
              <>
                <div className="canvas-widget-toolbar" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, padding: '0 5px', cursor: 'grab', touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, 'sticky', 'move', st)}
                    title="按住拖动便签位置"
                  >
                    <DotsSixVertical size={13} weight="bold" />
                  </button>
                  {(Object.keys(STICKY_STYLES) as StickyNoteColor[]).map((ck) => (
                    <button
                      key={ck}
                      type="button"
                      className="inkwell-dot small"
                      style={{ width: 14, height: 14, background: STICKY_STYLES[ck].bg }}
                      onClick={() =>
                        onChangeStickies(stickies.map((x) => (x.id === st.id ? { ...x, color: ck } : x)))
                      }
                    />
                  ))}
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, color: 'var(--danger)' }}
                    onClick={() => {
                      onChangeStickies(stickies.filter((x) => x.id !== st.id));
                      onSelect(null);
                    }}
                    title="撕掉便签"
                  >
                    <Trash size={13} />
                  </button>
                  <button
                    type="button"
                    className="pencase-action-btn"
                    style={{ height: 22, padding: '0 4px' }}
                    onClick={() => onSelect(null)}
                    title="收起选中工具条"
                  >
                    <X size={13} />
                  </button>
                </div>
                <CardResizeHandles
                  onMove={(e) => startDrag(e, 'sticky', 'move', st)}
                  onResize={(e, corner) => startDrag(e, 'sticky', 'resize', st, corner)}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
