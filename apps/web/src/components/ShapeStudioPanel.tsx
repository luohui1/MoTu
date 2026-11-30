import React, { useMemo, useState } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import { ParametricShapeSpec, ProjectionView, ShapeCatalogItem } from '../types';
import { safeSvgViewBox } from '../store/storage';
import {
  buildParametricSvg,
  createParametricCatalogItem,
  PARAMETRIC_SHAPE_PRESETS,
  supportsProjectionViews
} from './parametricShapes';

const PRIMARY_TABS: Array<{ id: '3d' | '2d' | 'flow' | 'mind'; label: string }> = [
  { id: '3d', label: '立体几何' },
  { id: '2d', label: '平面与坐标' },
  { id: 'flow', label: '流程与架构' },
  { id: 'mind', label: '思维与标注' }
];

const VIEW_TABS: Array<{ id: ProjectionView; label: string }> = [
  { id: '3d', label: '立体直观' },
  { id: 'front', label: '正视图' },
  { id: 'side', label: '侧面图' },
  { id: 'top', label: '上面' },
  { id: 'net', label: '展开图' }
];

const SHAPE_SWATCHES = ['#2563EB', '#1D9A6C', '#D97706', '#DC2626', '#7C3AED', '#1E293B'];

export interface ShapeStyleConfig {
  color: string;
  fillColor?: string;
  strokeStyle: 'solid' | 'dashed';
}

export type SelectedShapePayload = ShapeCatalogItem & { parametric?: ParametricShapeSpec };

interface ShapeStudioPanelProps {
  shapes: ShapeCatalogItem[];
  dark: boolean;
  onSelect: (shape: SelectedShapePayload, style: ShapeStyleConfig) => void;
  onClose?: () => void;
  compact?: boolean;
}

/**
 * 多页签渐进式图形工作台：
 * 一级分类（立体几何 / 平面与坐标 / 流程与架构 / 思维与标注）
 * + 立体几何二级投影视图页签（立体直观 / 正视 / 侧面 / 上面 / 展开图）
 */
export const ShapeStudioPanel: React.FC<ShapeStudioPanelProps> = ({
  shapes,
  dark,
  onSelect,
  onClose,
  compact = false
}) => {
  const [tab, setTab] = useState<'3d' | '2d' | 'flow' | 'mind'>('3d');
  const [viewMode, setViewMode] = useState<ProjectionView>('3d');
  const [query, setQuery] = useState('');
  const [strokeHex, setStrokeHex] = useState(dark ? '#689BFF' : '#2563EB');
  const [filled, setFilled] = useState(true);
  const [dashed, setDashed] = useState(false);

  const parametricItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PARAMETRIC_SHAPE_PRESETS.filter((p) => {
      if (tab === '3d' && p.category !== '3d') return false;
      if (tab === '2d' && p.category !== '2d') return false;
      if (tab === 'flow' || tab === 'mind') return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [tab, query]);

  const catalogItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shapes.filter((s) => {
      if (tab === '3d') return false;
      if (tab === '2d' && s.category !== 'math') return false;
      if (tab === 'flow' && s.category !== 'flowchart' && s.category !== 'uml') return false;
      if (tab === 'mind' && s.category !== 'basic' && s.category !== 'learning') return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
    });
  }, [shapes, tab, query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, height: '100%' }}>
      {onClose && (
        <div className="drawer-head">
          <span>图形与几何工作台</span>
          <button type="button" className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>
      )}

      <div
        style={{
          padding: compact ? '6px 8px 0' : '8px 12px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 8
        }}
      >
        {/* 一级分类页签 */}
        <div className="shape-tab-bar">
          {PRIMARY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`shape-tab-btn ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 立体几何专属二级视图页签（立体 / 正视 / 侧面 / 上面 / 展开） */}
        {tab === '3d' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {VIEW_TABS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`pill-tab ${viewMode === v.id ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 9px' }}
                onClick={() => setViewMode(v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}

        {/* 搜索框 + 风格色 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              height: 30,
              padding: '0 8px',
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
              placeholder="筛选图形..."
              style={{ flex: 1, minWidth: 0, fontSize: 12, background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-primary)' }}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} style={{ color: 'var(--text-tertiary)' }}>
                <X size={12} />
              </button>
            )}
          </div>
          <button
            type="button"
            className={`pill-tab ${filled ? 'active' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 7px' }}
            onClick={() => setFilled((v) => !v)}
          >
            {filled ? '着色' : '线框'}
          </button>
          <button
            type="button"
            className={`pill-tab ${dashed ? 'active' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 7px' }}
            onClick={() => setDashed((v) => !v)}
          >
            {dashed ? '虚线' : '实线'}
          </button>
        </div>

        {/* 线框配色 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {SHAPE_SWATCHES.map((hex) => {
            const actual = hex === '#1E293B' && dark ? '#E8EAEF' : hex;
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
          <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)', marginLeft: 'auto' }}>
            插入后可调长宽高与着色
          </span>
        </div>
      </div>

      {/* 图形栅格展示区 */}
      <div
        className="drawer-body"
        style={{
          padding: compact ? '4px 8px 10px' : '4px 12px 14px',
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
          {/* 可编辑参数化图形（立体几何 & 平面坐标系） */}
          {parametricItems.map((preset) => {
            const spec: ParametricShapeSpec = {
              ...preset.defaultSpec,
              view: supportsProjectionViews(preset.kind) ? viewMode : preset.defaultSpec.view
            };
            const rendered = buildParametricSvg(spec, strokeHex);
            return (
              <button
                key={preset.id}
                type="button"
                className="shape-tile"
                onClick={() => {
                  const item = createParametricCatalogItem(preset, viewMode, strokeHex, filled);
                  onSelect(item, {
                    color: strokeHex,
                    fillColor: filled ? `${strokeHex}18` : 'transparent',
                    strokeStyle: dashed ? 'dashed' : 'solid'
                  });
                }}
                title={`插入可调尺寸图形：${preset.name}`}
              >
                <svg
                  width={44}
                  height={34}
                  viewBox={`0 0 ${Math.round(rendered.vw)} ${Math.round(rendered.vh)}`}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ color: strokeHex }}
                >
                  {rendered.faces.map((fc, idx) => (
                    <path
                      key={idx}
                      d={fc.d}
                      fill={filled ? fc.fill : 'none'}
                      fillOpacity={fc.opacity}
                    />
                  ))}
                  {rendered.dashedPaths.map((d, idx) => (
                    <path
                      key={`d_${idx}`}
                      d={d}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      opacity={0.65}
                    />
                  ))}
                  {rendered.solidPaths.map((d, idx) => (
                    <path
                      key={`s_${idx}`}
                      d={d}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      strokeDasharray={dashed ? '6 4' : undefined}
                      strokeLinejoin="round"
                    />
                  ))}
                </svg>
                <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {preset.name}
                </span>
              </button>
            );
          })}

          {/* 标准矢量形状库 */}
          {catalogItems.map((shp) => (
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
              <svg width={38} height={28} viewBox={safeSvgViewBox(shp.viewBox)} preserveAspectRatio="xMidYMid meet" style={{ color: strokeHex }}>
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

        {parametricItems.length === 0 && catalogItems.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', textAlign: 'center', padding: 18 }}>
            未找到匹配图形
          </div>
        )}
      </div>
    </div>
  );
};
