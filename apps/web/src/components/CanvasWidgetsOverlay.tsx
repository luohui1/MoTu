import React, { useEffect, useState } from 'react';
import { Trash } from '@phosphor-icons/react';
import { CanvasMediaItem, InkShapeItem, StickyNoteColor, StickyNoteItem } from '../types';
import { safeSvgViewBox } from '../store/storage';
import { SmartImage, SmartVideoPlayer } from './MediaRenderer';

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
  kind: 'shape' | 'media' | 'sticky';
  mode: 'move' | 'resize';
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

/**
 * 统一交互画布元件叠加层：支持 96 款矢量图形、本地/B站视频、高清图片与多色纸质便签的
 * 拖拽移动、右下角拉大缩小、双击改字及风格切换（在手写笔/橡皮/套索下全穿透）。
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

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - drag.startX) / scale;
      const dy = (e.clientY - drag.startY) / scale;
      if (drag.kind === 'shape') {
        onChangeShapes(
          shapes.map((s) =>
            s.id !== drag.id
              ? s
              : drag.mode === 'move'
                ? { ...s, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
                : { ...s, w: Math.max(48, Math.round(drag.origW + dx)), h: Math.max(36, Math.round(drag.origH + dy)) }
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

  return (
    <div style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      {/* 1. 矢量图形元件 */}
      {shapes.map((shp) => {
        const isSel = interactive && selected?.kind === 'shape' && selected.id === shp.id;
        const fill = shp.fillColor ?? shp.fill ?? (dark ? 'rgba(104,155,255,0.12)' : 'rgba(35,81,198,0.08)');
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
              outlineOffset: 3,
              borderRadius: 6
            }}
            onPointerDown={(e) => startDrag(e, 'shape', 'move', shp)}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              setEditingId(shp.id);
              setEditingText(shp.label ?? '');
            }}
          >
            <svg width="100%" height="100%" viewBox={safeSvgViewBox(shp.viewBox)} preserveAspectRatio="none">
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
                    fontSize: 12,
                    fontWeight: 600,
                    color: dark ? '#EFEDE8' : '#1C1B19',
                    pointerEvents: 'none',
                    overflow: 'hidden'
                  }}
                >
                  {shp.label}
                </div>
              )
            )}

            {isSel && (
              <>
                <div
                  className="canvas-widget-toolbar"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {['#2351C6', '#1D9A6C', '#D98816', '#D63E49', '#6E3CBC'].map((hex) => (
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
                <div
                  className="canvas-resize-handle"
                  onPointerDown={(e) => startDrag(e, 'shape', 'resize', shp)}
                  title="拖拽缩放图形尺寸"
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
