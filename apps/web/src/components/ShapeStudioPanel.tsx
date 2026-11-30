import React, { useMemo, useState } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import { ShapeCatalogItem } from '../types';
import { safeSvgViewBox } from '../store/storage';

const SHAPE_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'basic', label: '基础' },
  { id: 'flowchart', label: '流程图' },
  { id: 'uml', label: 'UML' },
  { id: 'learning', label: '思维学习' },
  { id: 'math', label: '数学' }
];

const SHAPE_SWATCHES = ['#2351C6', '#1D9A6C', '#D98816', '#D63E49', '#6E3CBC', '#1C1B19'];

export interface ShapeStyleConfig {
  color: string;
  fillColor?: string;
  strokeStyle: 'solid' | 'dashed';
}

interface ShapeStudioPanelProps {
  shapes: ShapeCatalogItem[];
  dark: boolean;
  onSelect: (shape: ShapeCatalogItem, style: ShapeStyleConfig) => void;
  onClose?: () => void;
  compact?: boolean;
}

/**
 * 96 款学科图形工作台（支持分类筛选、中文检索、描边色/软填充/虚实线 presets）
 */
export const ShapeStudioPanel: React.FC<ShapeStudioPanelProps> = ({
  shapes,
  dark,
  onSelect,
  onClose,
  compact = false
}) => {
  const [cat, setCat] = useState('all');
  const [query, setQuery] = useState('');
  const [strokeHex, setStrokeHex] = useState(dark ? '#689BFF' : '#2351C6');
  const [filled, setFilled] = useState(true);
  const [dashed, setDashed] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shapes.filter((s) => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
    });
  }, [shapes, cat, query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {onClose && (
        <div className="drawer-head">
          <span>矢量图形工作台 ({shapes.length})</span>
          <button type="button" className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>
      )}

      <div
        style={{
          padding: compact ? '6px 8px' : '10px 12px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 8
        }}
      >
        {/* 搜索栏 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 32,
            padding: '0 9px',
            borderRadius: 9,
            border: '1px solid var(--line-subtle)',
            background: 'var(--bg-paper)'
          }}
        >
          <MagnifyingGlass size={13} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索矩形、箭头、集合、流程图..."
            style={{ flex: 1, fontSize: 12, background: 'transparent', color: 'var(--text-primary)' }}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} style={{ color: 'var(--text-tertiary)' }}>
              <X size={12} />
            </button>
          )}
        </div>

        {/* 分类胶囊 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {SHAPE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`pill-tab ${cat === c.id ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '2px 8px' }}
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* 图形样式设置 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {SHAPE_SWATCHES.map((hex) => {
              const actual = hex === '#1C1B19' && dark ? '#E8EAEF' : hex;
              const active = strokeHex.toLowerCase() === actual.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  className={`inkwell-dot small ${active ? 'active' : ''}`}
                  style={{ width: 16, height: 16, background: actual }}
                  onClick={() => setStrokeHex(actual)}
                  title={actual}
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`pill-tab ${filled ? 'active' : ''}`}
              style={{ fontSize: 10.5, padding: '2px 7px' }}
              onClick={() => setFilled((v) => !v)}
            >
              {filled ? '浅填' : '透明'}
            </button>
            <button
              type="button"
              className={`pill-tab ${dashed ? 'active' : ''}`}
              style={{ fontSize: 10.5, padding: '2px 7px' }}
              onClick={() => setDashed((v) => !v)}
            >
              {dashed ? '虚线' : '实线'}
            </button>
          </div>
        </div>
      </div>

      {/* 图形网格式样展示 */}
      <div
        className="drawer-body"
        style={{
          padding: compact ? '4px 8px 10px' : '6px 12px 14px',
          flex: 1,
          overflowY: 'auto'
        }}
      >
        <div
          className="shapes-grid"
          style={{
            gridTemplateColumns: compact ? 'repeat(auto-fill, minmax(78px, 1fr))' : 'repeat(3, 1fr)',
            gap: 6
          }}
        >
          {filtered.map((shp) => (
            <button
              key={shp.id}
              type="button"
              className="shape-tile"
              onClick={() =>
                onSelect(shp, {
                  color: strokeHex,
                  fillColor: filled ? `${strokeHex}18` : 'transparent',
                  strokeStyle: dashed ? 'dashed' : 'solid'
                })
              }
              title={`点击插入：${shp.name}`}
            >
              <svg width={36} height={26} viewBox={safeSvgViewBox(shp.viewBox)} style={{ color: strokeHex }}>
                {shp.paths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill={filled ? `${strokeHex}18` : 'none'}
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeDasharray={dashed ? '6 4' : undefined}
                  />
                ))}
              </svg>
              <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {shp.name}
              </span>
            </button>
          ))}
        </div>
        {filtered.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', textAlign: 'center', padding: 18 }}>
            未找到匹配图形
          </div>
        )}
      </div>
    </div>
  );
};
