/**
 * 思维导图三大辅助面板（2.5D 液态玻璃极简版）：
 *   1. OutlineFloatPanel：左侧悬浮大纲，支持定位与双击改名；
 *   2. CardStyleModal：去重后的紧凑卡片外观面板（分支连线已由连线专属浮条独立承载）；
 *   3. ThemeSwatchModal：一屏尽览的 2 列导图主题色卡。
 */
import React, { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import {
  CardFill,
  CardShape,
  MindNode,
  SEMANTIC_COLORS,
  SemanticColor,
  ThemeCatalogItem
} from '../types';
import { computeVisibility, nodeAccentHex } from './layout';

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
          padding: '11px 12px 9px 15px',
          borderBottom: '1px solid var(--line-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <strong style={{ fontSize: 14 }}>大纲</strong>
          <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
            {nodes.length}
          </span>
        </div>
        <button className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onClose} title="收起大纲">
          <X size={14} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 2 }}>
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
                minHeight: 32,
                padding: `4px 9px 4px ${10 + depth * 14}px`,
                borderRadius: 8,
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
                  width: 6.5,
                  height: 6.5,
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
                    fontSize: 12.5,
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
                    fontSize: depth === 0 ? 13 : 12.5,
                    fontWeight: depth === 0 || active ? 600 : 400,
                    opacity: node.title.length === 0 ? 0.55 : 1,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {node.title.length > 0 ? node.title : '未命名卡片'}
                </span>
              )}
              {foldCount > 0 && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: 'rgba(229,153,23,0.16)',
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
  { key: 'rect', label: '直角' },
  { key: 'pill', label: '胶囊' },
  { key: 'underline', label: '底线' },
  { key: 'none', label: '无框' }
];

export const CardStyleModal: React.FC<CardStyleModalProps> = ({
  node,
  dark,
  onPatch,
  onReset,
  onClose
}) => {
  const shape = node.shape ?? 'rounded';
  const fill = node.fill ?? (node.parentId === null ? 'solid' : 'soft');
  const borderW = node.borderW ?? (node.parentId === null ? 0 : 1);
  const fontSize = node.fontSize ?? (node.parentId === null ? 17 : 14.5);

  return (
    <div className="modal-backdrop" style={{ background: 'rgba(15, 23, 42, 0.16)' }} onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 368 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head" style={{ padding: '13px 16px 10px' }}>
          <strong style={{ fontSize: 15 }}>卡片样式</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="desk-quiet-btn"
              style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
              onClick={onReset}
              title="恢复默认外观"
            >
              <RotateCcw size={12} />
              <span>重置</span>
            </button>
            <button type="button" className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ padding: '12px 16px 16px', gap: 14 }}>
          {/* 1. 外框形态 */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 7 }}>
              边框形态
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
              {SHAPE_LIST.map((s) => {
                const active = shape === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => onPatch({ shape: s.key })}
                    className="shape-tile"
                    style={{
                      height: 50,
                      padding: '6px 2px',
                      background: active ? 'var(--accent-soft)' : undefined,
                      borderColor: active ? 'rgba(37, 99, 235, 0.35)' : undefined,
                      color: active ? 'var(--accent)' : undefined,
                      fontWeight: active ? 700 : 500
                    }}
                  >
                    <svg width="24" height="14" viewBox="0 0 24 14" fill="none">
                      {s.key === 'rounded' && (
                        <rect x="1.5" y="1.5" width="21" height="11" rx="4" stroke="currentColor" strokeWidth="1.6" />
                      )}
                      {s.key === 'pill' && (
                        <rect x="1.5" y="1.5" width="21" height="11" rx="5.5" stroke="currentColor" strokeWidth="1.6" />
                      )}
                      {s.key === 'rect' && (
                        <rect x="1.5" y="1.5" width="21" height="11" rx="1" stroke="currentColor" strokeWidth="1.6" />
                      )}
                      {s.key === 'underline' && (
                        <line x1="2" y1="11.5" x2="22" y2="11.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                      )}
                      {s.key === 'none' && (
                        <rect x="2" y="2" width="20" height="10" rx="3.5" stroke="currentColor" strokeDasharray="2.5 2" strokeWidth="1.3" />
                      )}
                    </svg>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 填充与框线粗细 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-tertiary)' }}>填充与线宽</div>
            <div className="shape-tab-bar" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {([
                ['soft', '柔彩底'],
                ['solid', '实色底'],
                ['none', '透明底']
              ] as Array<[CardFill, string]>).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  className={`shape-tab-btn ${fill === k ? 'active' : ''}`}
                  onClick={() => onPatch({ fill: k, textColor: undefined })}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="shape-tab-bar" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {([
                [0, '无框线'],
                [1, '细框线'],
                [2, '粗框线']
              ] as Array<[0 | 1 | 2, string]>).map(([bw, label]) => (
                <button
                  key={bw}
                  type="button"
                  className={`shape-tab-btn ${borderW === bw ? 'active' : ''}`}
                  onClick={() => onPatch({ borderW: bw })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. 语义配色（克制圆点） */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 7 }}>色彩</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' }}>
              {SEMANTIC_COLORS.map((c) => {
                const hex = dark ? c.darkHex : c.hex;
                const active = node.color === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => onPatch({ color: c.key as SemanticColor })}
                    title={c.label}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: hex,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: active ? '0 0 0 2px var(--bg-content), 0 0 0 3.5px var(--accent)' : undefined
                    }}
                  >
                    {active && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. 字号与字重（单排紧凑呈现） */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 7 }}>文字</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div className="seg-capsule" style={{ height: 32, padding: '2px 4px', flex: 1, justifyContent: 'space-between', alignItems: 'center' }}>
                <button type="button" onClick={() => onPatch({ fontSize: Math.max(11, fontSize - 1.5) })}>
                  A−
                </button>
                <span style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                  {Math.round(fontSize)} px
                </span>
                <button type="button" onClick={() => onPatch({ fontSize: Math.min(28, fontSize + 1.5) })}>
                  A+
                </button>
              </div>
              <div className="seg-capsule" style={{ height: 32, padding: '2px 3px' }}>
                <button
                  type="button"
                  className={node.bold ? 'active' : ''}
                  style={{ fontWeight: 700, minWidth: 28 }}
                  onClick={() => onPatch({ bold: !node.bold })}
                >
                  B
                </button>
                <button
                  type="button"
                  className={node.italic ? 'active' : ''}
                  style={{ fontStyle: 'italic', minWidth: 28 }}
                  onClick={() => onPatch({ italic: !node.italic })}
                >
                  I
                </button>
                <button
                  type="button"
                  className={node.underline ? 'active' : ''}
                  style={{ textDecoration: 'underline', minWidth: 28 }}
                  onClick={() => onPatch({ underline: !node.underline })}
                >
                  U
                </button>
              </div>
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
      <div className="modal-card" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head" style={{ padding: '14px 18px 11px' }}>
          <strong style={{ fontSize: 15.5 }}>画布纸纹与配色</strong>
          <button type="button" className="icon-round-btn" style={{ width: 28, height: 28 }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: '12px 18px 18px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
            {themes.map((t) => {
              const v = dark ? t.variants.dark : t.variants.light;
              const selected = t.id === activeThemeId;
              const branchHexes = Object.values(v.branchColors).slice(0, 4);
              const l1Fill =
                v.level1.fill === 'transparent'
                  ? 'transparent'
                  : v.level1.fill === 'branchSoft'
                    ? Object.values(v.branchSoftColors)[0]
                    : v.level1.fill;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelect(t.id);
                    onClose();
                  }}
                  style={{
                    borderRadius: 13,
                    overflow: 'hidden',
                    border: selected ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                    background: 'var(--bg-content)',
                    textAlign: 'left',
                    boxShadow: selected ? '0 6px 18px rgba(36,91,219,0.14)' : 'var(--shadow-card)'
                  }}
                >
                  <div
                    style={{
                      height: 78,
                      padding: '10px 12px',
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
                      alignItems: 'center'
                    }}
                  >
                    {selected && (
                      <span
                        style={{
                          position: 'absolute',
                          right: 8,
                          top: 8,
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          background: 'var(--accent)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                    <svg width="144" height="50" viewBox="0 0 144 50" fill="none">
                      <path
                        d="M48 25 C64 25 64 12 80 12 M48 25 C64 25 64 38 80 38"
                        stroke={branchHexes[0] ?? '#3B82F6'}
                        strokeWidth="1.8"
                      />
                      <rect x="4" y="15" width="44" height="20" rx={Math.min(10, v.root.radius)} fill={v.root.fill} />
                      <rect x="12" y="23.5" width="28" height="3" rx="1.5" fill={v.root.text} />
                      <rect
                        x="80"
                        y="5"
                        width="50"
                        height="14"
                        rx={Math.min(7, v.level1.radius)}
                        fill={l1Fill}
                        stroke={branchHexes[0] ?? '#3B82F6'}
                      />
                      <rect
                        x="80"
                        y="31"
                        width="50"
                        height="14"
                        rx={Math.min(7, v.level1.radius)}
                        fill={l1Fill}
                        stroke={branchHexes[1] ?? '#1CA872'}
                      />
                    </svg>
                  </div>
                  <div
                    style={{
                      padding: '7px 11px',
                      borderTop: '1px solid var(--line-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>{t.name}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {branchHexes.map((hex, i) => (
                        <span
                          key={i}
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: hex
                          }}
                        />
                      ))}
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
