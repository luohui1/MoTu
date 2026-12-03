/**
 * 思维导图三大悬浮/抽屉辅助面板：
 *   1. OutlineFloatPanel：左侧圆角悬浮玻璃大纲，带分支色点与直接改名；
 *   2. CardStyleModal：带顶部实时预览的图形化样式与排版面板；
 *   3. ThemeSwatchModal：2 列可视化导图主题色卡网格。
 */
import React, { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import {
  CardFill,
  CardShape,
  LineRouteStyle,
  MindNode,
  SEMANTIC_COLORS,
  SemanticColor,
  TEXT_INK_COLORS,
  ThemeCatalogItem
} from '../types';
import { computeVisibility, nodeAccentHex, nodeSoftHex } from './layout';

interface OutlineFloatPanelProps {
  nodes: MindNode[];
  selectedId: string | null;
  dark: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onClose: () => void;
}

export const OutlineFloatPanel: React.FC<OutlineFloatPanelProps> = ({
  nodes,
  selectedId,
  dark,
  onSelect,
  onRename,
  onClose
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const { hiddenCounts } = computeVisibility(nodes);

  const childrenMap = new Map<string, MindNode[]>();
  const roots: MindNode[] = [];
  const idSet = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    if (!n.parentId || !idSet.has(n.parentId)) {
      roots.push(n);
    } else {
      const list = childrenMap.get(n.parentId) ?? [];
      list.push(n);
      childrenMap.set(n.parentId, list);
    }
  }

  const ordered: Array<{ node: MindNode; depth: number }> = [];
  const walk = (n: MindNode, depth: number) => {
    ordered.push({ node: n, depth });
    if (n.collapsed) return;
    for (const c of childrenMap.get(n.id) ?? []) {
      walk(c, depth + 1);
    }
  };
  roots.forEach((r) => walk(r, 0));

  return (
    <div className="outline-float-card" onPointerDown={(e) => e.stopPropagation()}>
      <div
        style={{
          padding: '13px 14px 10px 16px',
          borderBottom: '1px solid var(--line-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div>
          <strong style={{ fontSize: 14.5 }}>大纲</strong>
          <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginLeft: 6 }}>
            {nodes.length} 张卡片
          </span>
        </div>
        <button className="icon-round-btn" style={{ width: 28, height: 28 }} onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {ordered.map(({ node, depth }) => {
          const active = node.id === selectedId;
          const color = nodeAccentHex(node, undefined, dark);
          const foldCount = hiddenCounts.get(node.id) ?? 0;
          const isEdit = editingId === node.id;

          return (
            <div
              key={node.id}
              onClick={() => onSelect(node.id)}
              onDoubleClick={() => {
                setEditingId(node.id);
                setDraft(node.title);
              }}
              style={{
                minHeight: 34,
                padding: `4px 10px 4px ${10 + depth * 15}px`,
                borderRadius: 9,
                background: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer'
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: color,
                  flexShrink: 0
                }}
              />
              {isEdit ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => {
                    onRename(node.id, draft.trim());
                    setEditingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onRename(node.id, draft.trim());
                      setEditingId(null);
                    } else if (e.key === 'Escape') {
                      setEditingId(null);
                    }
                  }}
                  style={{
                    flex: 1,
                    fontSize: 13,
                    padding: '2px 6px',
                    borderRadius: 6,
                    border: '1px solid var(--accent)',
                    background: 'var(--bg-content)',
                    color: 'var(--text-primary)',
                    outline: 'none'
                  }}
                />
              ) : (
                <span
                  style={{
                    flex: 1,
                    fontSize: depth === 0 ? 13.5 : 13,
                    fontWeight: depth === 0 || active ? 600 : 400,
                    fontStyle: node.title.length === 0 ? 'italic' : 'normal',
                    opacity: node.title.length === 0 ? 0.65 : 1,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {node.title.length > 0 ? node.title : '（空白节点）'}
                </span>
              )}
              {foldCount > 0 && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: 'rgba(229,153,23,0.18)',
                    color: 'var(--star-gold)'
                  }}
                >
                  {foldCount}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          padding: '9px 14px',
          fontSize: 11,
          color: 'var(--text-tertiary)',
          borderTop: '1px solid var(--line-subtle)'
        }}
      >
        单击居中定位，双击行即可直接改标题
      </div>
    </div>
  );
};

interface CardStyleModalProps {
  node: MindNode;
  dark: boolean;
  onPatch: (patch: Partial<MindNode>) => void;
  onReset: () => void;
  onClose: () => void;
}

const SHAPE_LIST: Array<{ key: CardShape; label: string }> = [
  { key: 'rounded', label: '圆角' },
  { key: 'pill', label: '胶囊' },
  { key: 'rect', label: '矩形' },
  { key: 'underline', label: '下划线' },
  { key: 'none', label: '无框' }
];

export const CardStyleModal: React.FC<CardStyleModalProps> = ({
  node,
  dark,
  onPatch,
  onReset,
  onClose
}) => {
  const accent = nodeAccentHex(node, undefined, dark);
  const soft = nodeSoftHex(node, undefined, dark);
  const shape = node.shape ?? 'rounded';
  const fill = node.fill ?? (node.parentId === null ? 'solid' : 'soft');
  const borderW = node.borderW ?? (node.parentId === null ? 0 : 1);
  const previewBorder = shape === 'underline' || shape === 'none' || borderW === 0 ? 'none' : `${borderW}px solid ${accent}`;
  const fontSize = node.fontSize ?? (node.parentId === null ? 17 : 14.5);

  const previewBg =
    shape === 'underline' || shape === 'none' || fill === 'none'
      ? 'transparent'
      : fill === 'solid'
        ? accent
        : soft;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <strong style={{ fontSize: 16.5 }}>卡片样式与文字</strong>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 2 }}>
              所见即所得，实时作用于当前选中卡片
            </div>
          </div>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {/* 实时预览区 */}
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              border: '1px solid var(--line-subtle)',
              backgroundColor: 'var(--bg-map)',
              backgroundImage: 'radial-gradient(var(--map-dot) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12
            }}
          >
            <svg width="48" height="22" viewBox="0 0 48 22" fill="none">
              <path
                d="M2 11 C20 11 26 11 46 11"
                stroke={accent}
                strokeWidth={node.lineW ?? 2}
                strokeDasharray={node.lineDash ? '5 4' : undefined}
              />
            </svg>
            <div
              style={{
                position: 'relative',
                padding: '9px 16px',
                borderRadius: shape === 'pill' ? 999 : shape === 'rect' ? 4 : shape === 'underline' ? 0 : 12,
                background: previewBg,
                borderTop: previewBorder,
                borderLeft: previewBorder,
                borderRight: previewBorder,
                borderBottom: shape === 'underline' ? `2.5px solid ${accent}` : previewBorder,
                color: node.textColor ?? (fill === 'solid' ? '#FFFFFF' : 'var(--text-primary)'),
                fontSize: Math.min(20, fontSize),
                fontWeight: node.bold ? 700 : 500,
                fontStyle: node.italic ? 'italic' : 'normal',
                textDecoration: node.underline ? 'underline' : 'none'
              }}
            >
              {node.title.trim() || '样式预览卡片'}
            </div>
          </div>

          {/* 形状图形选择 */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', marginBottom: 8 }}>
              卡片形状
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
              {SHAPE_LIST.map((s) => {
                const active = shape === s.key;
                return (
                  <button
                    key={s.key}
                    onClick={() => onPatch({ shape: s.key })}
                    style={{
                      height: 58,
                      borderRadius: 12,
                      background: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      border: active ? '1.5px solid var(--accent)' : '1px solid var(--line-subtle)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      fontWeight: active ? 700 : 500
                    }}
                  >
                    <svg width="26" height="16" viewBox="0 0 26 16" fill="none">
                      {s.key === 'rounded' && (
                        <rect x="1.5" y="1.5" width="23" height="13" rx="4.5" stroke="currentColor" strokeWidth="1.7" />
                      )}
                      {s.key === 'pill' && (
                        <rect x="1.5" y="1.5" width="23" height="13" rx="6.5" stroke="currentColor" strokeWidth="1.7" />
                      )}
                      {s.key === 'rect' && (
                        <rect x="1.5" y="1.5" width="23" height="13" rx="1" stroke="currentColor" strokeWidth="1.7" />
                      )}
                      {s.key === 'underline' && (
                        <line x1="2" y1="12.5" x2="24" y2="12.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                      )}
                      {s.key === 'none' && (
                        <rect x="2" y="2" width="22" height="12" rx="4" stroke="currentColor" strokeDasharray="3 2" strokeWidth="1.4" />
                      )}
                    </svg>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 填充与边框 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)' }}>填充与边框</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, padding: 4, borderRadius: 11, background: 'var(--bg-pill)' }}>
              {([
                ['soft', '浅色填充'],
                ['solid', '实色填充'],
                ['none', '无填充']
              ] as Array<[CardFill, string]>).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => onPatch({ fill: k })}
                  style={{
                    height: 30,
                    borderRadius: 8,
                    fontSize: 12.5,
                    fontWeight: fill === k ? 600 : 500,
                    background: fill === k ? 'var(--bg-content)' : 'transparent',
                    color: fill === k ? 'var(--text-primary)' : 'var(--text-secondary)'
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, padding: 4, borderRadius: 11, background: 'var(--bg-pill)' }}>
              {([0, 1, 2] as Array<0 | 1 | 2>).map((bw) => (
                <button
                  key={bw}
                  onClick={() => onPatch({ borderW: bw })}
                  style={{
                    height: 30,
                    borderRadius: 8,
                    fontSize: 12.5,
                    fontWeight: borderW === bw ? 600 : 500,
                    background: borderW === bw ? 'var(--bg-content)' : 'transparent',
                    color: borderW === bw ? 'var(--text-primary)' : 'var(--text-secondary)'
                  }}
                >
                  {bw === 0 ? '无边线' : `${bw} px 边框`}
                </button>
              ))}
            </div>
          </div>

          {/* 8 语义色 */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', marginBottom: 8 }}>分支色彩</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {SEMANTIC_COLORS.map((c) => {
                const hex = dark ? c.darkHex : c.hex;
                const active = node.color === c.key;
                return (
                  <button
                    key={c.key}
                    onClick={() => onPatch({ color: c.key as SemanticColor })}
                    title={c.label}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: hex,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: active ? '0 0 0 2.5px var(--bg-content), 0 0 0 4.5px var(--accent)' : undefined
                    }}
                  >
                    {active && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 连线形式、虚实与粗细 */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', marginBottom: 8 }}>进线形式与粗细</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 8 }}>
              {(
                [
                  ['curve', '平滑曲线'],
                  ['elbow', '圆角折线'],
                  ['straight', '利落直线']
                ] as Array<[LineRouteStyle, string]>
              ).map(([st, label]) => {
                const cur = node.lineStyle ?? 'curve';
                const active = cur === st;
                return (
                  <button
                    key={st}
                    onClick={() => onPatch({ lineStyle: st })}
                    className={`chip-action ${active ? 'active' : ''}`}
                    style={{
                      justifyContent: 'center',
                      borderColor: active ? 'var(--accent)' : undefined,
                      color: active ? 'var(--accent)' : undefined,
                      fontWeight: active ? 700 : 500
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={() => onPatch({ lineDash: false })}
                className={`chip-action ${!node.lineDash ? 'active' : ''}`}
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  borderColor: !node.lineDash ? 'var(--accent)' : undefined,
                  color: !node.lineDash ? 'var(--accent)' : undefined
                }}
              >
                实线
              </button>
              <button
                onClick={() => onPatch({ lineDash: true })}
                className="chip-action"
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  borderColor: node.lineDash ? 'var(--accent)' : undefined,
                  color: node.lineDash ? 'var(--accent)' : undefined
                }}
              >
                虚线
              </button>
              {([1, 2, 3] as Array<1 | 2 | 3>).map((lw) => (
                <button
                  key={lw}
                  onClick={() => onPatch({ lineW: lw })}
                  className="chip-action"
                  style={{
                    minWidth: 48,
                    justifyContent: 'center',
                    borderColor: (node.lineW ?? 2) === lw ? 'var(--accent)' : undefined,
                    color: (node.lineW ?? 2) === lw ? 'var(--accent)' : undefined
                  }}
                >
                  {lw}px
                </button>
              ))}
            </div>
          </div>

          {/* 文字排版 */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', marginBottom: 8 }}>文字排版</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <div className="chip-action" style={{ height: 34, gap: 10 }}>
                <button onClick={() => onPatch({ fontSize: Math.max(11, fontSize - 1.5) })}>A-</button>
                <span style={{ minWidth: 34, textAlign: 'center', fontWeight: 600 }}>{Math.round(fontSize)}</span>
                <button onClick={() => onPatch({ fontSize: Math.min(28, fontSize + 1.5) })} style={{ color: 'var(--accent)' }}>
                  A+
                </button>
              </div>
              <button
                className="chip-action"
                onClick={() => onPatch({ bold: !node.bold })}
                style={{
                  width: 34,
                  height: 34,
                  justifyContent: 'center',
                  fontWeight: 700,
                  borderColor: node.bold ? 'var(--accent)' : undefined,
                  color: node.bold ? 'var(--accent)' : undefined
                }}
              >
                B
              </button>
              <button
                className="chip-action"
                onClick={() => onPatch({ italic: !node.italic })}
                style={{
                  width: 34,
                  height: 34,
                  justifyContent: 'center',
                  fontStyle: 'italic',
                  borderColor: node.italic ? 'var(--accent)' : undefined,
                  color: node.italic ? 'var(--accent)' : undefined
                }}
              >
                I
              </button>
              <button
                className="chip-action"
                onClick={() => onPatch({ underline: !node.underline })}
                style={{
                  width: 34,
                  height: 34,
                  justifyContent: 'center',
                  textDecoration: 'underline',
                  borderColor: node.underline ? 'var(--accent)' : undefined,
                  color: node.underline ? 'var(--accent)' : undefined
                }}
              >
                U
              </button>
              <button
                className="chip-action"
                onClick={onReset}
                style={{ marginLeft: 'auto', color: 'var(--accent)' }}
                title="恢复卡片默认样式"
              >
                <RotateCcw size={13} />
                <span>重置</span>
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {TEXT_INK_COLORS.map((c) => {
                const active = node.textColor === c;
                return (
                  <button
                    key={c}
                    onClick={() => onPatch({ textColor: active ? undefined : c })}
                    className={`color-swatch-dot ${active ? 'active' : ''}`}
                    style={{ background: c, width: 22, height: 22 }}
                    title={`文字颜色 ${c}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ThemeSwatchModalProps {
  themes: ThemeCatalogItem[];
  activeThemeId: string;
  dark: boolean;
  onSelect: (themeId: string) => void;
  onClose: () => void;
}

export const ThemeSwatchModal: React.FC<ThemeSwatchModalProps> = ({
  themes,
  activeThemeId,
  dark,
  onSelect,
  onClose
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <strong style={{ fontSize: 16.5 }}>导图主题色卡</strong>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 2 }}>
              点击切换整张思维导图的画布底色、节点风格与分支配色（{themes.length} 套）
            </div>
          </div>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
            {themes.map((t) => {
              const v = dark ? t.variants.dark : t.variants.light;
              const selected = t.id === activeThemeId;
              const branchHexes = Object.values(v.branchColors).slice(0, 4);
              const l1Fill = v.level1.fill === 'transparent' ? 'transparent' : v.level1.fill === 'branchSoft' ? Object.values(v.branchSoftColors)[0] : v.level1.fill;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelect(t.id);
                    onClose();
                  }}
                  style={{
                    borderRadius: 15,
                    overflow: 'hidden',
                    border: selected ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                    background: 'var(--bg-content)',
                    textAlign: 'left',
                    boxShadow: selected ? '0 8px 20px rgba(36,91,219,0.16)' : 'var(--shadow-card)'
                  }}
                >
                  <div
                    style={{
                      height: 112,
                      padding: 12,
                      position: 'relative',
                      backgroundColor: v.canvas.background,
                      backgroundImage:
                        v.canvas.pattern === 'dot'
                          ? `radial-gradient(${v.canvas.patternColor} 1px, transparent 1px)`
                          : v.canvas.pattern === 'grid'
                            ? `linear-gradient(${v.canvas.patternColor} 1px, transparent 1px), linear-gradient(90deg, ${v.canvas.patternColor} 1px, transparent 1px)`
                            : undefined,
                      backgroundSize: `${v.canvas.patternGap || 16}px ${v.canvas.patternGap || 16}px`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    {selected && (
                      <span
                        style={{
                          position: 'absolute',
                          right: 8,
                          top: 8,
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: 'var(--accent)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <Check size={13} strokeWidth={3} />
                      </span>
                    )}
                    <svg width="160" height="60" viewBox="0 0 160 60" fill="none">
                      <path
                        d={`M54 30 C72 30 72 14 90 14 M54 30 C72 30 72 46 90 46`}
                        stroke={branchHexes[0] ?? '#3B82F6'}
                        strokeWidth="2"
                      />
                      <rect
                        x="6"
                        y="18"
                        width="48"
                        height="24"
                        rx={Math.min(12, v.root.radius)}
                        fill={v.root.fill}
                      />
                      <rect x="14" y="28" width="32" height="4" rx="2" fill={v.root.text} />
                      <rect
                        x="90"
                        y="6"
                        width="56"
                        height="16"
                        rx={Math.min(8, v.level1.radius)}
                        fill={l1Fill}
                        stroke={branchHexes[0] ?? '#3B82F6'}
                      />
                      <rect
                        x="90"
                        y="38"
                        width="56"
                        height="16"
                        rx={Math.min(8, v.level1.radius)}
                        fill={l1Fill}
                        stroke={branchHexes[1] ?? '#1CA872'}
                      />
                    </svg>
                    <div style={{ display: 'flex', gap: 5 }}>
                      {branchHexes.map((hex, i) => (
                        <span
                          key={i}
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: '50%',
                            background: hex,
                            border: '1px solid rgba(255,255,255,0.4)'
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <div style={{ padding: '9px 12px', borderTop: '1px solid var(--line-subtle)' }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{t.name}</div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text-tertiary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginTop: 2
                      }}
                    >
                      {t.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
