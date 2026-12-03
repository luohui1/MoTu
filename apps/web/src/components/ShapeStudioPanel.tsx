import React, { useMemo, useState } from 'react';
import { MagnifyingGlass, Sparkle, X } from '@phosphor-icons/react';
import { ParametricShapeSpec, ShapeCatalogItem } from '../types';
import { safeSvgViewBox } from '../store/storage';
import {
  buildParametricSvg,
  createParametricCatalogItem,
  PARAMETRIC_SHAPE_PRESETS
} from './parametricShapes';
import {
  EXTRA_WIREFRAME_SHAPES,
  WIREFRAME_COMBO_TEMPLATES,
  WireframeComboTemplate
} from './wireframeCatalog';

type StudioTabId = 'wireframe' | 'flow' | 'math' | '3d' | 'science' | 'annot';

const STUDIO_TABS: Array<{ id: StudioTabId; label: string }> = [
  { id: 'wireframe', label: '常用线框' },
  { id: 'flow', label: '流程架构' },
  { id: 'math', label: '数学函数' },
  { id: '3d', label: '立体几何' },
  { id: 'science', label: '理化电路' },
  { id: 'annot', label: '箭头标注' }
];

const SHAPE_SWATCHES = ['#2563EB', '#1D9A6C', '#D97706', '#DC2626', '#7C3AED', '#0F172A'];

const ANNOT_BASIC_IDS = new Set([
  'star-5', 'star-4', 'star-6', 'burst', 'plus',
  'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down',
  'arrow-left-right', 'arrow-up-down', 'arrow-bent', 'arrow-uturn', 'chevron',
  'cloud', 'heart', 'callout-rect', 'callout-round', 'sticky-note', 'tag'
]);

const SCIENCE_LEARNING_IDS = new Set([
  'scale', 'microscope', 'ecg', 'molecule', 'dna'
]);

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
  onInsertCombo?: (templateId: WireframeComboTemplate['id'], strokeColor: string) => void;
  onClose?: () => void;
  compact?: boolean;
}

/**
 * 统一 2.5D 液态玻璃「线框与学科图形工坊」：
 * 整合常用线框、一键成套流程模板、流程图/UML、数学函数曲线、GeoGebra 3D 立体几何、理化电路器材与箭头标注（共 145+ 图元）
 */
export const ShapeStudioPanel: React.FC<ShapeStudioPanelProps> = ({
  shapes,
  dark,
  onSelect,
  onInsertCombo,
  onClose,
  compact = false
}) => {
  const [tab, setTab] = useState<StudioTabId>('wireframe');
  const [query, setQuery] = useState('');
  const [strokeHex, setStrokeHex] = useState(dark ? '#689BFF' : '#2563EB');
  const [fillMode, setFillMode] = useState<'paper' | 'tint' | 'none'>('paper');
  const [dashed, setDashed] = useState(false);

  const resolvedFill =
    fillMode === 'paper'
      ? dark
        ? '#1E2432'
        : '#FFFFFF'
      : fillMode === 'tint'
        ? `${strokeHex}18`
        : 'transparent';

  const mergedCatalog = useMemo(() => {
    const existingIds = new Set(EXTRA_WIREFRAME_SHAPES.map((x) => x.id));
    return [...EXTRA_WIREFRAME_SHAPES, ...shapes.filter((s) => !existingIds.has(s.id))];
  }, [shapes]);

  const q = query.trim().toLowerCase();

  const parametricItems = useMemo(() => {
    return PARAMETRIC_SHAPE_PRESETS.filter((p) => {
      if (q) {
        return p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
      }
      if (tab === '3d') return p.category === '3d';
      if (tab === 'math') return p.category === '2d';
      return false;
    });
  }, [tab, q]);

  const catalogItems = useMemo(() => {
    return mergedCatalog.filter((s) => {
      if (q) {
        return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
      }
      if (tab === 'wireframe') {
        return s.category === 'wireframe' || (s.category === 'basic' && !ANNOT_BASIC_IDS.has(s.id));
      }
      if (tab === 'flow') {
        return s.category === 'flowchart' || s.category === 'uml';
      }
      if (tab === 'math') {
        return s.category === 'math';
      }
      if (tab === 'science') {
        return s.category === 'science' || (s.category === 'learning' && SCIENCE_LEARNING_IDS.has(s.id));
      }
      if (tab === 'annot') {
        return (
          (s.category === 'basic' && ANNOT_BASIC_IDS.has(s.id)) ||
          (s.category === 'learning' && !SCIENCE_LEARNING_IDS.has(s.id))
        );
      }
      return false;
    });
  }, [mergedCatalog, tab, q]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
      {onClose && (
        <div className="drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>线框与学科图形库</span>
            <span className="saved-chip" style={{ fontSize: 10.5 }}>145+ 图元</span>
          </div>
          <button type="button" className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onClose} title="关闭面板">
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
        {/* 六大清晰分类胶囊栏 */}
        <div
          className="shape-tab-bar"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3 }}
        >
          {STUDIO_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-shape-tab={t.id}
              className={`shape-tab-btn ${!q && tab === t.id ? 'active' : ''}`}
              onClick={() => {
                setTab(t.id);
                if (q) setQuery('');
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 全局跨分类检索 + 底色填充与线型切换 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              height: 30,
              padding: '0 8px',
              borderRadius: 999,
              border: '1px solid var(--glass-border)',
              background: 'var(--bg-paper)',
              boxShadow: 'inset 0 1px 2px rgba(15, 28, 58, 0.05)'
            }}
          >
            <MagnifyingGlass size={13} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜线框、判断、电阻、圆柱、正弦…"
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 11.5,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)'
              }}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} style={{ color: 'var(--text-tertiary)' }}>
                <X size={12} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="pill-tab active"
            style={{ fontSize: 10.5, padding: '3px 8px' }}
            onClick={() =>
              setFillMode((m) => (m === 'paper' ? 'tint' : m === 'tint' ? 'none' : 'paper'))
            }
            title="切换默认底色：白底实框 / 柔彩填充 / 透明空心"
          >
            {fillMode === 'paper' ? '白底' : fillMode === 'tint' ? '柔彩' : '空心'}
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

        {/* 主题色盘 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {SHAPE_SWATCHES.map((hex) => {
            const actual = hex === '#0F172A' && dark ? '#E8EAEF' : hex;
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
            双击框内可写字 / $公式$
          </span>
        </div>
      </div>

      {/* 图形与一键成套线框栅格 */}
      <div
        className="drawer-body"
        style={{
          padding: compact ? '4px 8px 10px' : '4px 12px 14px',
          flex: 1,
          overflowY: 'auto',
          gap: 10
        }}
      >
        {onInsertCombo && !q && tab === 'wireframe' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Sparkle size={12} weight="duotone" style={{ color: 'var(--accent)' }} />
              <span>一键成套线框组（自动排版并连好箭头）</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
              {WIREFRAME_COMBO_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  data-combo-id={tpl.id}
                  className="shape-tile"
                  style={{
                    alignItems: 'flex-start',
                    padding: '7px 9px',
                    textAlign: 'left',
                    gridColumn: tpl.id === 'group-frame' ? '1 / -1' : undefined
                  }}
                  onClick={() => onInsertCombo(tpl.id, strokeHex)}
                  title={tpl.desc}
                >
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>{tpl.name}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-tertiary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                    {tpl.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className="shapes-grid"
          style={{
            gridTemplateColumns: compact ? 'repeat(auto-fill, minmax(78px, 1fr))' : 'repeat(3, 1fr)',
            gap: 6
          }}
        >
          {/* 参数化三维几何与动态平面图形 */}
          {parametricItems.map((preset) => {
            const spec: ParametricShapeSpec = {
              ...preset.defaultSpec,
              view: '3d'
            };
            const rendered = buildParametricSvg(spec, strokeHex);
            return (
              <button
                key={preset.id}
                type="button"
                data-shape-item={preset.id}
                className="shape-tile"
                onClick={() => {
                  const item = createParametricCatalogItem(preset, '3d', strokeHex, fillMode !== 'none');
                  onSelect(item, {
                    color: strokeHex,
                    fillColor: resolvedFill,
                    strokeStyle: dashed ? 'dashed' : 'solid'
                  });
                }}
                title={`插入可调 3D/参数图形：${preset.name}`}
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
                      fill={fillMode !== 'none' ? fc.fill : 'none'}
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
                      strokeWidth={2}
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

          {/* 矢量线框、流程图、函数曲线与理化实验元件 */}
          {catalogItems.map((shp) => (
            <button
              key={shp.id}
              type="button"
              data-shape-item={shp.id}
              className="shape-tile"
              onClick={() =>
                onSelect(shp, {
                  color: strokeHex,
                  fillColor: resolvedFill,
                  strokeStyle: dashed ? 'dashed' : 'solid'
                })
              }
              title={`点击插入：${shp.name}`}
            >
              <svg
                width={42}
                height={30}
                viewBox={safeSvgViewBox(shp.viewBox)}
                preserveAspectRatio="xMidYMid meet"
                style={{ color: strokeHex, overflow: 'visible' }}
              >
                {shp.paths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill={p.role !== 'line' && /[Zz]\s*$/.test(p.d) ? resolvedFill : 'none'}
                    stroke="currentColor"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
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
            未找到匹配图元
          </div>
        )}
      </div>
    </div>
  );
};
