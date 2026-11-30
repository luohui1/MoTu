import React, { useEffect, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import {
  CanvasMediaItem,
  InkShapeItem,
  ParametricFaceColors,
  ParametricShapeSpec,
  ProjectionView,
  StickyNoteColor,
  StickyNoteItem
} from '../types';
import { safeSvgViewBox } from '../store/storage';
import { SmartImage, SmartVideoPlayer } from './MediaRenderer';
import {
  buildParametricSvg,
  deriveOrthographicViews,
  PARAMETRIC_FACE_PALETTE,
  supportsProjectionViews
} from './parametricShapes';

export const STICKY_STYLES: Record<StickyNoteColor, { bg: string; darkBg: string; border: string; ink: string }> = {
  butter: { bg: '#FFF7C2', darkBg: '#423916', border: '#E5C954', ink: '#4A3B09' },
  blush: { bg: '#FFE2E6', darkBg: '#461F27', border: '#E88B98', ink: '#5C1B26' },
  sage: { bg: '#DEF4E4', darkBg: '#193825', border: '#66BB86', ink: '#144226' },
  sky: { bg: '#E1ECFF', darkBg: '#1D2F4F', border: '#6A9AE8', ink: '#193566' },
  peach: { bg: '#FFEAD2', darkBg: '#462C17', border: '#E69F58', ink: '#5C320D' }
};

type SelectedWidget =
  | { kind: 'shape'; id: string }
  | { kind: 'media'; id: string }
  | { kind: 'sticky'; id: string }
  | null;

interface CanvasWidgetsOverlayProps {
  shapes: InkShapeItem[];
  mediaItems: CanvasMediaItem[];
  stickies: StickyNoteItem[];
  dark: boolean;
  /** 为 true（手势移卡状态）时可拖拽、缩放、改字与删除；画笔模式自动穿透不挡笔迹 */
  interactive: boolean;
  /** 世界坐标相对屏幕 CSS 像素的缩放比（导图传入 zoom；固定画布为 1） */
  scale?: number;
  selected: SelectedWidget;
  onSelect: (sel: SelectedWidget) => void;
  onChangeShapes: (next: InkShapeItem[]) => void;
  onChangeMedia: (next: CanvasMediaItem[]) => void;
  onChangeStickies: (next: StickyNoteItem[]) => void;
}

interface DragSession {
  kind: 'shape' | 'media' | 'sticky' | 'param_handle';
  mode: 'move' | 'resize' | 'handle';
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  origParamLen?: number;
  origParamWidth?: number;
  origParamHeight?: number;
}

const FACE_TARGETS: Array<{ key: keyof ParametricFaceColors | 'all' | 'stroke'; label: string }> = [
  { key: 'top', label: '上面' },
  { key: 'front', label: '正面' },
  { key: 'side', label: '侧面' },
  { key: 'base', label: '底面' },
  { key: 'all', label: '全表面' },
  { key: 'stroke', label: '棱线' }
];

const VIEW_OPTS: Array<{ id: ProjectionView; label: string }> = [
  { id: '3d', label: '立体' },
  { id: 'front', label: '正视' },
  { id: 'side', label: '侧面' },
  { id: 'top', label: '上面' },
  { id: 'net', label: '展开' }
];

/**
 * 统一交互画布元件叠加层：支持参数化三维/平面图形（长宽高调整、单面点选着色、投影三视图切换与派生）
 * 及标准矢量图元、视频、图片、彩色便利贴的自由拖拽、缩放与内联编辑。
 */
export const CanvasWidgetsOverlay: React.FC<CanvasWidgetsOverlayProps> = ({
  shapes,
  mediaItems,
  stickies,
  dark,
  interactive,
  scale = 1,
  selected,
  onSelect,
  onChangeShapes,
  onChangeMedia,
  onChangeStickies
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'dims' | 'paint' | 'view' | null>(null);
  const [paintTarget, setPaintTarget] = useState<keyof ParametricFaceColors | 'all' | 'stroke'>('top');
  const [activePaintHex, setActivePaintHex] = useState<string>('#DBEAFE');

  // 切换选中对象时折叠二级面板，恪守渐进式展开
  useEffect(() => {
    setInspectorTab(null);
  }, [selected?.id, selected?.kind]);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - drag.startX) / scale;
      const dy = (e.clientY - drag.startY) / scale;
      if (drag.kind === 'param_handle') {
        onChangeShapes(
          shapes.map((s) => {
            if (s.id !== drag.id || !s.parametric) return s;
            const nextL = Math.max(40, Math.min(220, Math.round((drag.origParamLen ?? s.parametric.length) + dx)));
            const nextH = Math.max(40, Math.min(220, Math.round((drag.origParamHeight ?? s.parametric.height) - dy)));
            const nextSpec: ParametricShapeSpec = {
              ...s.parametric,
              length: nextL,
              width: s.parametric.kind === 'cube' ? nextL : s.parametric.width,
              height: s.parametric.kind === 'cube' ? nextL : nextH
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
                : { ...s, w: Math.max(56, Math.round(drag.origW + dx)), h: Math.max(44, Math.round(drag.origH + dy)) }
          )
        );
      } else if (drag.kind === 'media') {
        onChangeMedia(
          mediaItems.map((m) =>
            m.id !== drag.id
              ? m
              : drag.mode === 'move'
                ? { ...m, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...m, w: Math.max(120, Math.round(drag.origW + dx)), h: Math.max(84, Math.round(drag.origH + dy)) }
          )
        );
      } else {
        onChangeStickies(
          stickies.map((st) =>
            st.id !== drag.id
              ? st
              : drag.mode === 'move'
                ? { ...st, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...st, w: Math.max(120, Math.round(drag.origW + dx)), h: Math.max(88, Math.round(drag.origH + dy)) }
          )
        );
      }
    };
    const onUp = () => setDrag(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [drag, scale, shapes, mediaItems, stickies, onChangeShapes, onChangeMedia, onChangeStickies]);

  const startDrag = (
    e: React.PointerEvent,
    kind: 'shape' | 'media' | 'sticky',
    mode: 'move' | 'resize',
    item: { id: string; x: number; y: number; w: number; h: number }
  ) => {
    if (!interactive || e.pointerType === 'pen') return;
    e.stopPropagation();
    onSelect({ kind, id: item.id });
    setDrag({
      kind,
      mode,
      id: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h
    });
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
              w: Math.round(Math.max(84, out.vw * 1.05)),
              h: Math.round(Math.max(72, out.vh * 1.05)),
              viewBox: `0 0 ${Math.round(out.vw)} ${Math.round(out.vh)}`,
              paths: out.solidPaths.map((d) => ({ d })),
              parametric: nextSpec
            }
          : x
      )
    );
  };

  const applyPaintHex = (
    shp: InkShapeItem,
    hex: string,
    specificFace?: keyof ParametricFaceColors
  ) => {
    setActivePaintHex(hex);
    if (!shp.parametric) {
      onChangeShapes(
        shapes.map((x) => (x.id === shp.id ? { ...x, color: hex, fillColor: `${hex}20` } : x))
      );
      return;
    }
    const target = specificFace ?? paintTarget;
    if (target === 'stroke') {
      patchParametricShape(shp, shp.parametric, hex);
      return;
    }
    const prevColors = shp.parametric.faceColors ?? {};
    const nextColors: ParametricFaceColors =
      target === 'all'
        ? { top: hex, front: hex, side: hex, base: hex }
        : { ...prevColors, [target]: hex };
    patchParametricShape(shp, { ...shp.parametric, faceColors: nextColors });
  };

  return (
    <div style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      {/* 1. 参数化与标准矢量图形 */}
      {shapes.map((shp) => {
        const isSel = interactive && selected?.kind === 'shape' && selected.id === shp.id;
        const fill = shp.fillColor ?? shp.fill ?? 'rgba(37, 99, 235, 0.08)';
        const paramRender = shp.parametric ? buildParametricSvg(shp.parametric, shp.color) : null;
        const canViews = shp.parametric ? supportsProjectionViews(shp.parametric.kind) : false;

        return (
          <div
            key={shp.id}
            style={{
              position: 'absolute',
              left: shp.x,
              top: shp.y,
              width: shp.w,
              height: shp.h,
              pointerEvents: interactive ? 'auto' : 'none',
              cursor: interactive ? 'move' : 'default',
              outline: isSel ? '1.5px solid var(--accent)' : 'none',
              outlineOffset: 4,
              borderRadius: 8
            }}
            onPointerDown={(e) => startDrag(e, 'shape', 'move', shp)}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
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
                    d={fc.d}
                    fill={fc.fill}
                    fillOpacity={fc.opacity}
                    style={{
                      cursor: isSel && inspectorTab === 'paint' ? 'crosshair' : undefined
                    }}
                    onPointerDown={(e) => {
                      if (isSel && inspectorTab === 'paint') {
                        e.stopPropagation();
                        setPaintTarget(fc.id);
                        applyPaintHex(shp, activePaintHex, fc.id);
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
                    strokeWidth={1.6}
                    strokeDasharray="5 4"
                    opacity={0.62}
                  />
                ))}
                {paramRender.solidPaths.map((d, idx) => (
                  <path
                    key={`ps_${idx}`}
                    d={d}
                    fill="none"
                    stroke={shp.color}
                    strokeWidth={shp.strokeWidth ?? 2.2}
                    strokeDasharray={shp.strokeStyle === 'dashed' ? '6 4' : undefined}
                    strokeLinejoin="round"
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
                  >
                    {lb.text}
                  </text>
                ))}
              </svg>
            ) : (
              <svg width="100%" height="100%" viewBox={safeSvgViewBox(shp.viewBox)} preserveAspectRatio="xMidYMid meet">
                {shp.paths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill={fill}
                    stroke={shp.color}
                    strokeWidth={shp.strokeWidth ?? 2.2}
                    strokeDasharray={shp.strokeStyle === 'dashed' ? '6 4' : undefined}
                  />
                ))}
              </svg>
            )}

            {/* 参数化顶点微调菱形手柄 */}
            {isSel && paramRender?.handlePoint && shp.parametric && (
              <div
                className="shape-vertex-handle"
                style={{
                  left: `${(paramRender.handlePoint.x / paramRender.vw) * 100}%`,
                  top: `${(paramRender.handlePoint.y / paramRender.vh) * 100}%`
                }}
                title="拖拉实时调节长高尺寸"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({
                    kind: 'param_handle',
                    mode: 'handle',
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
                  });
                }}
              />
            )}

            {editingId === shp.id ? (
              <input
                autoFocus
                value={editingText}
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
                  left: '10%',
                  top: '50%',
                  width: '80%',
                  transform: 'translateY(-50%)',
                  textAlign: 'center',
                  fontSize: 12,
                  fontWeight: 600,
                  background: 'var(--bg-content)',
                  color: 'var(--text-primary)',
                  borderRadius: 6,
                  border: '1px solid var(--accent)',
                  padding: '2px 4px'
                }}
              />
            ) : (
              shp.label && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: dark ? '#EFEDE8' : '#111827',
                    pointerEvents: 'none',
                    overflow: 'hidden'
                  }}
                >
                  {shp.label}
                </div>
              )
            )}

            {/* 渐进式悬浮工具胶囊 + 按需展开参数卡片 */}
            {isSel && (
              <>
                <div
                  className="canvas-widget-toolbar"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {shp.parametric ? (
                    <>
                      <button
                        type="button"
                        className={`pencase-action-btn ${inspectorTab === 'dims' ? 'active' : ''}`}
                        style={{ height: 24, fontSize: 11, color: inspectorTab === 'dims' ? 'var(--accent)' : undefined }}
                        onClick={() => setInspectorTab((t) => (t === 'dims' ? null : 'dims'))}
                      >
                        尺寸参数
                      </button>
                      <button
                        type="button"
                        className={`pencase-action-btn ${inspectorTab === 'paint' ? 'active' : ''}`}
                        style={{ height: 24, fontSize: 11, color: inspectorTab === 'paint' ? 'var(--accent)' : undefined }}
                        onClick={() => setInspectorTab((t) => (t === 'paint' ? null : 'paint'))}
                      >
                        面的着色
                      </button>
                      {canViews && (
                        <button
                          type="button"
                          className={`pencase-action-btn ${inspectorTab === 'view' ? 'active' : ''}`}
                          style={{ height: 24, fontSize: 11, color: inspectorTab === 'view' ? 'var(--accent)' : undefined }}
                          onClick={() => setInspectorTab((t) => (t === 'view' ? null : 'view'))}
                        >
                          视图投影
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {['#2563EB', '#1D9A6C', '#D97706', '#DC2626', '#7C3AED'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className="inkwell-dot small"
                          style={{ width: 14, height: 14, background: hex }}
                          onClick={() =>
                            onChangeShapes(
                              shapes.map((x) =>
                                x.id === shp.id ? { ...x, color: hex, fillColor: `${hex}18` } : x
                              )
                            )
                          }
                        />
                      ))}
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
                        {shp.strokeStyle === 'dashed' ? '实线' : '虚线'}
                      </button>
                    </>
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
                </div>

                {/* 按需渐进展开的二级属性检查器 */}
                {shp.parametric && inspectorTab && (
                  <div
                    className="shape-inspector-popover"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {inspectorTab === 'dims' && (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          <span>长宽高尺寸与辅助线</span>
                          <span style={{ color: 'var(--text-tertiary)', fontWeight: 500 }}>
                            {Math.round(shp.parametric.length)}×{Math.round(shp.parametric.width)}×{Math.round(shp.parametric.height)}
                          </span>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                          <span style={{ width: 34, color: 'var(--text-secondary)' }}>长 L</span>
                          <input
                            type="range"
                            min={44}
                            max={210}
                            value={shp.parametric.length}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              const next: ParametricShapeSpec = {
                                ...shp.parametric!,
                                length: val,
                                width: shp.parametric!.kind === 'cube' ? val : shp.parametric!.width,
                                height: shp.parametric!.kind === 'cube' ? val : shp.parametric!.height
                              };
                              patchParametricShape(shp, next);
                            }}
                            style={{ flex: 1 }}
                          />
                          <span style={{ width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {Math.round(shp.parametric.length)}
                          </span>
                        </label>

                        {shp.parametric.kind !== 'cube' && shp.parametric.kind !== 'sphere' && shp.parametric.kind !== 'sector' && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                            <span style={{ width: 34, color: 'var(--text-secondary)' }}>宽 W</span>
                            <input
                              type="range"
                              min={28}
                              max={160}
                              value={shp.parametric.width}
                              onChange={(e) => patchParametricShape(shp, { ...shp.parametric!, width: Number(e.target.value) })}
                              style={{ flex: 1 }}
                            />
                            <span style={{ width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {Math.round(shp.parametric.width)}
                            </span>
                          </label>
                        )}

                        {shp.parametric.kind !== 'cube' && shp.parametric.kind !== 'sphere' && shp.parametric.kind !== 'sector' && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                            <span style={{ width: 34, color: 'var(--text-secondary)' }}>高 H</span>
                            <input
                              type="range"
                              min={44}
                              max={210}
                              value={shp.parametric.height}
                              onChange={(e) => patchParametricShape(shp, { ...shp.parametric!, height: Number(e.target.value) })}
                              style={{ flex: 1 }}
                            />
                            <span style={{ width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {Math.round(shp.parametric.height)}
                            </span>
                          </label>
                        )}

                        {(shp.parametric.kind === 'parallelogram' || shp.parametric.kind === 'sector') && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                            <span style={{ width: 34, color: 'var(--text-secondary)' }}>角度</span>
                            <input
                              type="range"
                              min={25}
                              max={shp.parametric.kind === 'sector' ? 320 : 120}
                              value={shp.parametric.angleDeg ?? 70}
                              onChange={(e) => patchParametricShape(shp, { ...shp.parametric!, angleDeg: Number(e.target.value) })}
                              style={{ flex: 1 }}
                            />
                            <span style={{ width: 28, textAlign: 'right' }}>{Math.round(shp.parametric.angleDeg ?? 70)}°</span>
                          </label>
                        )}

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className={`pill-tab ${shp.parametric.showHiddenEdges ? 'active' : ''}`}
                            style={{ fontSize: 11, flex: 1 }}
                            onClick={() =>
                              patchParametricShape(shp, {
                                ...shp.parametric!,
                                showHiddenEdges: !shp.parametric!.showHiddenEdges
                              })
                            }
                          >
                            内部虚线棱
                          </button>
                          <button
                            type="button"
                            className={`pill-tab ${shp.parametric.showDimensions ? 'active' : ''}`}
                            style={{ fontSize: 11, flex: 1 }}
                            onClick={() =>
                              patchParametricShape(shp, {
                                ...shp.parametric!,
                                showDimensions: !shp.parametric!.showDimensions
                              })
                            }
                          >
                            尺寸标注
                          </button>
                        </div>
                      </>
                    )}

                    {inspectorTab === 'paint' && (
                      <>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          选择面部位后点色板（也可直接点图形上的面）
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {FACE_TARGETS.map((ft) => (
                            <button
                              key={ft.key}
                              type="button"
                              className={`pill-tab ${paintTarget === ft.key ? 'active' : ''}`}
                              style={{ fontSize: 11, padding: '2px 7px' }}
                              onClick={() => setPaintTarget(ft.key)}
                            >
                              {ft.label}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          {(paintTarget === 'stroke'
                            ? [{ hex: '#2563EB' }, { hex: '#0F766E' }, { hex: '#D97706' }, { hex: '#DC2626' }, { hex: '#7C3AED' }, { hex: '#111827' }]
                            : PARAMETRIC_FACE_PALETTE
                          ).map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              className={`inkwell-dot small ${activePaintHex === sw.hex ? 'active' : ''}`}
                              style={{ width: 20, height: 20, background: sw.hex }}
                              onClick={() => applyPaintHex(shp, sw.hex)}
                              title={sw.hex}
                            />
                          ))}
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                          <span style={{ width: 46, color: 'var(--text-secondary)' }}>透明度</span>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={Math.round((shp.parametric.faceOpacity ?? 0.92) * 100)}
                            onChange={(e) =>
                              patchParametricShape(shp, {
                                ...shp.parametric!,
                                faceOpacity: Number(e.target.value) / 100
                              })
                            }
                            style={{ flex: 1 }}
                          />
                        </label>
                      </>
                    )}

                    {inspectorTab === 'view' && canViews && (
                      <>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          投影视图切换（保留全部尺寸与面的着色）
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {VIEW_OPTS.map((vw) => (
                            <button
                              key={vw.id}
                              type="button"
                              className={`pill-tab ${shp.parametric?.view === vw.id ? 'active' : ''}`}
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() => patchParametricShape(shp, { ...shp.parametric!, view: vw.id })}
                            >
                              {vw.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ height: 30, fontSize: 11.5, width: '100%', justifyContent: 'center' }}
                          onClick={() => {
                            const derived = deriveOrthographicViews(shp);
                            if (derived.length > 0) {
                              onChangeShapes([...shapes, ...derived]);
                              setInspectorTab(null);
                            }
                          }}
                        >
                          + 在旁一键派生三视图（正视 / 侧面 / 上面）
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div
                  className="canvas-resize-handle"
                  onPointerDown={(e) => startDrag(e, 'shape', 'resize', shp)}
                  title="拖拽缩放图形外框"
                />
              </>
            )}
          </div>
        );
      })}

      {/* 2. 多媒体图片与视频卡 */}
      {mediaItems.map((m) => {
        const isSel = interactive && selected?.kind === 'media' && selected.id === m.id;
        return (
          <div
            key={m.id}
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
              pointerEvents: interactive ? 'auto' : 'none',
              cursor: interactive ? 'move' : 'default'
            }}
            onPointerDown={(e) => startDrag(e, 'media', 'move', m)}
          >
            <div
              style={{ flex: 1, minHeight: 0, borderRadius: 8, overflow: 'hidden' }}
              onPointerDown={(e) => {
                if (m.kind === 'video') e.stopPropagation();
              }}
            >
              {m.kind === 'image' ? (
                <SmartImage
                  src={m.src}
                  alt={m.caption}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <SmartVideoPlayer src={m.src} style={{ height: '100%' }} />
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
                </div>
                <div
                  className="canvas-resize-handle"
                  onPointerDown={(e) => startDrag(e, 'media', 'resize', m)}
                  title="拖拽缩放尺寸"
                />
              </>
            )}
          </div>
        );
      })}

      {/* 3. 纸质彩色便利贴 */}
      {stickies.map((st) => {
        const isSel = interactive && selected?.kind === 'sticky' && selected.id === st.id;
        const spec = STICKY_STYLES[st.color] ?? STICKY_STYLES.butter;
        return (
          <div
            key={st.id}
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
              pointerEvents: interactive ? 'auto' : 'none',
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
                autoFocus
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                onBlur={() => {
                  onChangeStickies(stickies.map((x) => (x.id === st.id ? { ...x, text: editingText } : x)));
                  setEditingId(null);
                }}
                onPointerDown={(e) => e.stopPropagation()}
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
                </div>
                <div
                  className="canvas-resize-handle"
                  onPointerDown={(e) => startDrag(e, 'sticky', 'resize', st)}
                  title="拖拽缩放便签"
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
