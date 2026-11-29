import React, { useMemo, useState } from 'react';
import { PaperCatalogItem, SEMANTIC_COLORS, TemplateCatalogItem } from '../types';

interface TemplatesViewProps {
  templates: TemplateCatalogItem[];
  papers: PaperCatalogItem[];
  dark: boolean;
  onUseTemplate: (tpl: TemplateCatalogItem) => void;
  onUsePaper: (paper: PaperCatalogItem) => void;
}

const CAT_COLORS: Record<string, string> = {
  学习方法: '#245BDB',
  阅读: '#1CA872',
  科研: '#7C3AED',
  学术: '#7C3AED',
  备考: '#E04457',
  考试: '#E04457',
  工作: '#E59917',
  语言: '#14B8A6',
  医学: '#EC4899'
};

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  papers,
  dark,
  onUseTemplate,
  onUsePaper
}) => {
  const [tab, setTab] = useState<'map' | 'paper'>('map');
  const [category, setCategory] = useState('全部');

  const categories = useMemo(() => {
    const set = new Set<string>(['全部']);
    templates.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (category === '全部') return templates;
    return templates.filter((t) => t.category === category);
  }, [templates, category]);

  return (
    <div className="home-scroll">
      <div className="section-bar">
        <div className="section-title">
          模板中心
          <span className="section-sub">点击立即创建画布 · 同步自仓库共用素材库</span>
        </div>

        <div className="seg-capsule">
          <button className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}>
            导图模板 ({templates.length})
          </button>
          <button className={tab === 'paper' ? 'active' : ''} onClick={() => setTab('paper')}>
            手写纸张 ({papers.length})
          </button>
        </div>
      </div>

      {tab === 'map' ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {categories.map((c) => {
              const active = category === c;
              return (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  style={{
                    padding: '5px 13px',
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: active ? 600 : 500,
                    background: active ? 'var(--accent)' : 'var(--bg-content)',
                    color: active ? 'var(--on-accent)' : 'var(--text-secondary)',
                    border: '1px solid var(--line-subtle)'
                  }}
                >
                  {c}
                </button>
              );
            })}
          </div>

          <div className="notes-grid">
            {filteredTemplates.map((tpl, i) => {
              const hex = CAT_COLORS[tpl.category] ?? SEMANTIC_COLORS[i % SEMANTIC_COLORS.length].hex;
              const branchCount = tpl.root.children?.length ?? 2;
              return (
                <div
                  key={tpl.id}
                  className="note-card"
                  onClick={() => onUseTemplate(tpl)}
                >
                  <div
                    className="note-thumb"
                    style={{
                      height: 124,
                      backgroundColor: dark ? '#181E28' : '#F4F7FC',
                      backgroundImage: `radial-gradient(${dark ? '#2A3346' : '#DCE2EE'} 1px, transparent 1px)`,
                      backgroundSize: '14px 14px'
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: 10,
                        padding: '2px 9px',
                        borderRadius: 999,
                        fontSize: 10.5,
                        fontWeight: 700,
                        background: 'var(--badge-frosted)',
                        border: '1px solid var(--badge-frosted-border)',
                        color: hex
                      }}
                    >
                      {tpl.category}
                    </span>
                    <svg width="100%" height="100%" viewBox="0 0 240 124" fill="none">
                      <path d="M80 62 C108 62 108 36 136 36 M80 62 C108 62 108 62 136 62 M80 62 C108 62 108 88 136 88" stroke={hex} strokeWidth="2" />
                      <rect x="20" y="48" width="60" height="28" rx="8" fill={hex} />
                      <rect x="30" y="59" width="40" height="6" rx="3" fill="#FFFFFF" />
                      <rect x="136" y="26" width="76" height="20" rx="6" fill={dark ? '#1E232D' : '#FFFFFF'} stroke={hex} strokeWidth="1" />
                      <rect x="136" y="52" width="84" height="20" rx="6" fill={dark ? '#1E232D' : '#FFFFFF'} stroke={hex} strokeWidth="1" />
                      {branchCount >= 3 && (
                        <rect x="136" y="78" width="68" height="20" rx="6" fill={dark ? '#1E232D' : '#FFFFFF'} stroke={hex} strokeWidth="1" />
                      )}
                    </svg>
                  </div>

                  <div className="note-body" style={{ flex: 1 }}>
                    <div className="note-title">{tpl.name}</div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-tertiary)',
                        lineHeight: 1.45,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        minHeight: 33
                      }}
                    >
                      {tpl.description}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto', paddingTop: 4 }}>
                      <span
                        style={{
                          padding: '4px 12px',
                          borderRadius: 999,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          fontSize: 11.5,
                          fontWeight: 700
                        }}
                      >
                        使用模板 →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="notes-grid">
          {papers.map((p) => (
            <div key={p.id} className="note-card" onClick={() => onUsePaper(p)}>
              <div
                className="note-thumb"
                style={{
                  height: 152,
                  backgroundColor: 'var(--bg-paper)',
                  backgroundImage: `url("${dark ? p.darkUrl : p.lightUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'top center'
                }}
              />
              <div className="note-body">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="note-title">{p.name}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>立即书写 →</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
