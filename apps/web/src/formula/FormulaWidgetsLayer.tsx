import React, { useRef } from 'react';
import { DotsSixVertical, Minus, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { FormulaWidgetItem } from '../types';
import { EditableMathBox } from './EditableMathBox';

interface FormulaWidgetsLayerProps {
  formulas: FormulaWidgetItem[];
  interactive?: boolean;
  scale?: number;
  dark?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onChange: (next: FormulaWidgetItem[]) => void;
  onEditWithModal?: (item: FormulaWidgetItem) => void;
}

export const FormulaWidgetsLayer: React.FC<FormulaWidgetsLayerProps> = ({
  formulas,
  interactive = true,
  scale = 1,
  dark = false,
  selectedId,
  onSelect,
  onChange,
  onEditWithModal
}) => {
  const formulasRef = useRef(formulas);
  formulasRef.current = formulas;

  if (!formulas || formulas.length === 0) return null;

  const inkDots = dark
    ? ['#F5F7FA', '#689BFF', '#FF6B6B', '#2DD4BF']
    : ['#181B22', '#2351C6', '#D94036', '#118D57'];

  const startDrag = (e: React.PointerEvent, item: FormulaWidgetItem) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(item.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const safeScale = scale || 1;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / safeScale;
      const dy = (ev.clientY - startY) / safeScale;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      onChange(
        formulasRef.current.map((f) =>
          f.id === item.id
            ? { ...f, x: Math.round(origX + dx), y: Math.round(origY + dy) }
            : f
        )
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        // 阻止拖拽松手后紧随其后的合成 click 冒泡到纸张底板意外取消选中态
        const blockClick = (ev: MouseEvent) => {
          ev.stopPropagation();
        };
        window.addEventListener('click', blockClick, true);
        window.setTimeout(() => window.removeEventListener('click', blockClick, true), 60);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 28
      }}
    >
      {formulas.map((item) => {
        const isSelected = interactive && selectedId === item.id;
        const size = item.fontSize ?? 19;
        const color = item.color ?? (dark ? '#F5F7FA' : '#181B22');

        return (
          <div
            key={item.id}
            data-formula-id={item.id}
            className={`formula-widget-card ${isSelected ? 'selected' : ''}`}
            style={{
              left: item.x,
              top: item.y,
              color,
              touchAction: 'none'
            }}
            onPointerDown={(e) => {
              if (!interactive) return;
              // Clicking on the outer card shell selects & allows dragging cleanly;
              // inner EditableMathBox slots stopPropagation so numeric editing never starts a drag.
              startDrag(e, item);
            }}
            onClick={(e) => {
              if (interactive) {
                e.stopPropagation();
                onSelect?.(item.id);
              }
            }}
            onDoubleClick={(e) => {
              if (interactive) {
                e.stopPropagation();
                onEditWithModal?.(item);
              }
            }}
            onFocusCapture={() => {
              if (interactive) onSelect?.(item.id);
            }}
          >
            {interactive && (
              <span
                className="formula-drag-handle"
                title="按住拖动整块公式"
                onPointerDown={(e) => startDrag(e, item)}
              >
                <DotsSixVertical size={15} weight="bold" />
              </span>
            )}

            <EditableMathBox
              latex={item.latex}
              editable={interactive}
              fontSize={size}
              color={color}
              onChangeLatex={(nextLatex) => {
                onChange(formulasRef.current.map((f) => (f.id === item.id ? { ...f, latex: nextLatex } : f)));
              }}
            />

            {isSelected && (
              <div
                className="formula-widget-toolbar"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {onEditWithModal && (
                  <button
                    type="button"
                    className="formula-tb-btn"
                    onClick={() => onEditWithModal(item)}
                    title="用公式编辑器手写或插入结构"
                  >
                    <PencilSimple size={13} />
                    <span>编辑器</span>
                  </button>
                )}

                <button
                  type="button"
                  className="formula-tb-btn"
                  onClick={() =>
                    onChange(
                      formulas.map((f) =>
                        f.id === item.id ? { ...f, fontSize: Math.max(14, (f.fontSize ?? 19) - 2) } : f
                      )
                    )
                  }
                  title="缩小字号"
                >
                  <Minus size={12} />
                </button>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                  {size}
                </span>
                <button
                  type="button"
                  className="formula-tb-btn"
                  onClick={() =>
                    onChange(
                      formulas.map((f) =>
                        f.id === item.id ? { ...f, fontSize: Math.min(40, (f.fontSize ?? 19) + 2) } : f
                      )
                    )
                  }
                  title="放大字号"
                >
                  <Plus size={12} />
                </button>

                <span style={{ width: 1, height: 14, background: 'var(--line-subtle)', margin: '0 2px' }} />

                {inkDots.map((dot) => (
                  <button
                    key={dot}
                    type="button"
                    className="formula-tb-dot"
                    style={{
                      background: dot,
                      boxShadow: color.toLowerCase() === dot.toLowerCase() ? '0 0 0 2px var(--accent)' : undefined
                    }}
                    onClick={() => onChange(formulas.map((f) => (f.id === item.id ? { ...f, color: dot } : f)))}
                    title="更换公式墨色"
                  />
                ))}

                <span style={{ width: 1, height: 14, background: 'var(--line-subtle)', margin: '0 2px' }} />

                <button
                  type="button"
                  className="formula-tb-btn"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => {
                    onSelect?.(null);
                    onChange(formulas.filter((f) => f.id !== item.id));
                  }}
                  title="删除公式组件"
                >
                  <Trash size={13} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
