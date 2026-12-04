import React, { useMemo, useState } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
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

type StudioTabId = 'flow' | 'academic' | 'math';

const STUDIO_TABS: Array<{ id: StudioTabId; label: string }> = [
  { id: 'flow', label: '流程图' },
  { id: 'academic', label: '学术绘图' },
  { id: 'math', label: '数学几何' }
];

/** 过滤掉娱乐向剪贴画，只保留严谨的流程、学术架构与数学几何图元 */
const EXCLUDED_CLIPART_IDS = new Set([
  'star-5', 'star-4', 'star-6', 'burst', 'heart', 'cloud',
  'sticky-note', 'tag', 'callout-rect', 'callout-round',
  'trophy', 'crown', 'flag', 'bookmark', 'lightbulb',
  'target', 'check-circle', 'warn-triangle', 'question-circle',
  'book', 'graduation', 'clock', 'lock', 'key', 'eye', 'gear', 'funnel',
  'plus', 'bracket-left', 'bracket-right', 'paren-left', 'paren-right',
  'pentagon', 'octagon'
]);

const FLOW_ARROW_IDS = new Set([
  'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down',
  'arrow-left-right', 'arrow-bent', 'arrow-uturn', 'chevron'
]);

const MATH_BASIC_IDS = new Set([
  'circle', 'ellipse', 'triangle', 'right-triangle'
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
 * 极简克制的「流程图 · 学术绘图 · 数学几何」选择器：
 * - 去除冗余标题徽章、彩虹色球与长文字卡片，顶部仅保留三栏胶囊与搜索框
 * - 图标采用静谧深岩墨色描边，选中上画布后再按需调整色彩与填充
 */
export const ShapeStudioPanel: React.FC<ShapeStudioPanelProps> = ({
  shapes,
  dark,
  onSelect,
  onInsertCombo,
  onClose,
  compact = false
}) => {
  const [tab, setTab] = useState<StudioTabId>('flow');
  const [query, setQuery] = useState('');

  const iconInk = dark ? '#CBD5E1' : '#334155';
  const defaultStroke = dark ? '#93C5FD' : '#1E293B';
  const default3DStroke = dark ? '#689BFF' : '#2563EB';
  const defaultFill = dark ? '#1E2432' : '#FFFFFF';

  const mergedCatalog = useMemo(() => {
    const existingIds = new Set(EXTRA_WIREFRAME_SHAPES.map((x) => x.id));
    return [
      ...EXTRA_WIREFRAME_SHAPES,
      ...shapes.filter((s) => !existingIds.has(s.id) && !EXCLUDED_CLIPART_IDS.has(s.id))
    ];
  }, [shapes]);

  const q = query.trim().toLowerCase();

  const comboItems = useMemo(() => {
    if (!onInsertCombo || q) return [];
    if (tab === 'flow') return WIREFRAME_COMBO_TEMPLATES.filter((c) => c.tab === 'flow');
    if (tab === 'academic') return WIREFRAME_COMBO_TEMPLATES.filter((c) => c.tab === 'academic');
    return [];
  }, [onInsertCombo, q, tab]);

  const parametricItems = useMemo(() => {
    return PARAMETRIC_SHAPE_PRESETS.filter((p) => {
      if (q) {
        return p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
      }
      return tab === 'math';
    });
  }, [tab, q]);

  const catalogItems = useMemo(() => {
    return mergedCatalog.filter((s) => {
      if (q) {
        return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
      }
      if (tab === 'flow') {
        return (
          s.category === 'flowchart-core' ||
          s.category === 'flowchart' ||
          FLOW_ARROW_IDS.has(s.id)
        );
      }
      if (tab === 'academic') {
        return s.category === 'academic' || s.category === 'uml';
      }
      if (tab === 'math') {
        return s.category === 'math' || MATH_BASIC_IDS.has(s.id);
      }
      return false;
    });
  }, [mergedCatalog, tab, q]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* 极简两行头部：三栏分段胶囊 + 搜索框 */}
      <div
        style={{
          padding: compact ? '8px 10px 6px' : '10px 12px 8px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          borderBottom: '1px solid var(--line-subtle)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div className="shape-tab-bar" style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2 }}>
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
          {onClose && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 28, height: 28, flexShrink: 0 }}
              onClick={onClose}
              title="关闭"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 30,
            padding: '0 10px',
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
            placeholder="搜索流程框、张量、编码器、函数、几何体…"
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 12,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)'
            }}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} style={{ color: 'var(--text-tertiary)', display: 'inline-flex' }}>
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* 纯粹视觉四列图形栅格 */}
      <div
        className="drawer-body shape-studio-scroll"
        style={{
          padding: compact ? '8px 10px 12px' : '10px 12px 14px',
          flex: 1,
          overflowY: 'auto',
          gap: 10
        }}
      >
        <div
          className="shapes-grid"
          style={{
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 6
          }}
        >
          {/* 成套组合缩略砖（与普通图元同尺寸视觉呈现，无冗长说明字） */}
          {comboItems.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              data-combo-id={tpl.id}
              className="shape-tile"
              onClick={() => onInsertCombo?.(tpl.id, defaultStroke)}
              title={`一键插入组合：${tpl.name}`}
            >
              <svg width={44} height={28} viewBox="0 0 60 36" fill="none" style={{ color: iconInk }}>
                {tpl.iconPaths.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeDasharray={tpl.id === 'group-frame' ? '3 2.5' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
              <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {tpl.name}
              </span>
            </button>
          ))}

          {/* 参数化坐标系与三维立体几何（数学几何页签首屏置顶展示） */}
          {parametricItems.map((preset) => {
            const spec: ParametricShapeSpec = {
              ...preset.defaultSpec,
              view: '3d'
            };
            const rendered = buildParametricSvg(spec, iconInk);
            return (
              <button
                key={preset.id}
                type="button"
                data-shape-item={preset.id}
                className="shape-tile"
                onClick={() => {
                  const item = createParametricCatalogItem(preset, '3d', default3DStroke, true);
                  onSelect(item, {
                    color: default3DStroke,
                    fillColor: defaultFill,
                    strokeStyle: 'solid'
                  });
                }}
                title={preset.name}
              >
                <svg
                  width={40}
                  height={30}
                  viewBox={`0 0 ${Math.round(rendered.vw)} ${Math.round(rendered.vh)}`}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ color: iconInk }}
                >
                  {rendered.dashedPaths.map((d, idx) => (
                    <path
                      key={`d_${idx}`}
                      d={d}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.25}
                      vectorEffect="non-scaling-stroke"
                      strokeDasharray="3 2.5"
                      opacity={0.45}
                    />
                  ))}
                  {rendered.solidPaths.map((d, idx) => (
                    <path
                      key={`s_${idx}`}
                      d={d}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.65}
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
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

          {/* 平面流程、学术架构、电路与函数图元 */}
          {catalogItems.map((shp) => (
            <button
              key={shp.id}
              type="button"
              data-shape-item={shp.id}
              className="shape-tile"
              onClick={() =>
                onSelect(shp, {
                  color: defaultStroke,
                  fillColor: defaultFill,
                  strokeStyle: 'solid'
                })
              }
              title={shp.name}
            >
              <svg
                width={40}
                height={28}
                viewBox={safeSvgViewBox(shp.viewBox)}
                preserveAspectRatio="xMidYMid meet"
                style={{ color: iconInk, overflow: 'visible' }}
              >
                {shp.paths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p.d}
                    fill={p.role !== 'line' && /[Zz]\s*$/.test(p.d) ? defaultFill : 'none'}
                    stroke="currentColor"
                    strokeWidth={1.65}
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
              <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {shp.name}
              </span>
            </button>
          ))}
        </div>

        {comboItems.length === 0 && parametricItems.length === 0 && catalogItems.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', textAlign: 'center', padding: 24 }}>
            未找到匹配图形
          </div>
        )}
      </div>
    </div>
  );
};
