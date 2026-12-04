import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowCounterClockwise,
  ArrowsDownUp,
  CaretRight,
  CheckSquare,
  DotsThree,
  DownloadSimple,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  FolderSimple,
  Graph,
  Notebook as NotebookIcon,
  PencilSimple,
  Plus,
  PushPin,
  Rows,
  SquaresFour,
  Star,
  Tag as TagIcon,
  Trash,
  X
} from '@phosphor-icons/react';
import {
  collectDescendantFolderIds,
  Folder,
  formatRelativeTime,
  HomeSection,
  Notebook,
  NoteItem,
  NoteKind,
  semanticSpec,
  SortMode,
  Tag,
  ThemeCatalogItem
} from '../types';
import { exportInkPagePng } from '../ink/strokeRenderer';
import { exportMindMapPng, resolveThemeVariant } from '../mindmap/layout';

interface HomeViewProps {
  section: HomeSection;
  notebookId: string;
  folderId: string;
  tagFilter: string;
  searchQuery?: string;
  sidebarOpen?: boolean;
  notebooks: Notebook[];
  folders: Folder[];
  tags: Tag[];
  notes: NoteItem[];
  themes: ThemeCatalogItem[];
  sortMode: SortMode;
  dark: boolean;
  onSelectTagFilter: (tagId: string) => void;
  onNavigate: (section: HomeSection, nbId?: string, fldId?: string) => void;
  onOpenNote: (noteId: string) => void;
  onNewNotebook: () => void;
  onEditNotebook: (nb: Notebook) => void;
  onDeleteNotebook: (nbId: string) => void;
  onNewFolder: (nbId: string, parentId?: string) => void;
  onRenameFolder: (f: Folder) => void;
  onDeleteFolder: (fId: string) => void;
  onRenameNote: (note: NoteItem) => void;
  onMoveNotes: (noteIds: string[]) => void;
  onTagNotes: (noteIds: string[]) => void;
  onToggleStar: (noteId: string) => void;
  onTogglePin: (noteId: string) => void;
  onTrashNotes: (noteIds: string[]) => void;
  onRestoreNotes: (noteIds: string[]) => void;
  onPurgeNotes: (noteIds: string[]) => void;
  onSetSort: (mode: SortMode) => void;
  onNewTag: () => void;
  onDeleteTag: (tagId: string) => void;
  onQuickCreate: (kind: NoteKind) => void;
}

const SORT_NAMES: Record<SortMode, string> = {
  updated: '按修改时间',
  created: '按创建时间',
  title: '按标题排序'
};

const KIND_LABELS: Record<NoteKind, string> = {
  doc: '纸页笔记',
  study: '纯 PDF',
  map: '思维导图',
  ink: '手写手账'
};

/** 静谧克制的四态笔记微缩预览（无角标堆叠、低饱和纸墨配色） */
const NoteMiniature: React.FC<{ note: NoteItem; dark: boolean }> = ({ note, dark }) => {
  const bgSurface = dark ? '#1A1E28' : '#F6F8FC';
  const paperSurface = dark ? '#222735' : '#FFFFFF';
  const ruleStroke = dark ? '#2E3546' : '#E2E8F0';
  const primaryInk = dark ? '#689BFF' : '#3B82F6';
  const mutedInk = dark ? '#475569' : '#CBD5E1';

  if (note.kind === 'doc') {
    const blocks = note.docDoc?.blocks ?? [];
    const hasMath = blocks.some((b) => b.type === 'math' || b.type === 'ink');
    return (
      <div className="note-thumb" style={{ background: bgSurface, padding: '12px 16px' }}>
        <svg width="100%" height="100%" viewBox="0 0 250 108" fill="none">
          <rect x="8" y="4" width="234" height="100" rx="8" fill={paperSurface} stroke={ruleStroke} strokeWidth="1" />
          <rect x="24" y="18" width="92" height="6" rx="3" fill={primaryInk} opacity="0.78" />
          <rect x="24" y="33" width="186" height="4" rx="2" fill={mutedInk} opacity="0.65" />
          <rect x="24" y="43" width="152" height="4" rx="2" fill={mutedInk} opacity="0.55" />
          {hasMath ? (
            <g>
              <rect x="24" y="57" width="202" height="30" rx="6" fill={dark ? 'rgba(104,155,255,0.10)' : '#F1F5FD'} />
              <text x="125" y="76" textAnchor="middle" fontSize="11.5" fontWeight="600" fill={primaryInk}>
                f&apos;(ξ) = [f(b) − f(a)] / (b − a)
              </text>
            </g>
          ) : (
            <rect x="24" y="57" width="132" height="4" rx="2" fill={mutedInk} opacity="0.5" />
          )}
        </svg>
      </div>
    );
  }

  if (note.kind === 'study') {
    const pdfAccent = dark ? '#F87171' : '#DC2626';
    const hlFill = dark ? 'rgba(250, 204, 21, 0.22)' : 'rgba(250, 204, 21, 0.36)';
    return (
      <div className="note-thumb" style={{ background: bgSurface }}>
        <svg width="100%" height="100%" viewBox="0 0 250 108" fill="none">
          <rect x="52" y="8" width="146" height="92" rx="7" fill={paperSurface} stroke={ruleStroke} strokeWidth="1" />
          <rect x="66" y="18" width="26" height="10" rx="3" fill={pdfAccent} opacity="0.16" />
          <text x="79" y="25.5" textAnchor="middle" fontSize="6.5" fontWeight="700" fill={pdfAccent}>
            PDF
          </text>
          <rect x="98" y="21" width="76" height="4.5" rx="2" fill={mutedInk} opacity="0.72" />
          <rect x="66" y="36" width="118" height="3.8" rx="1.9" fill={mutedInk} opacity="0.65" />
          <rect x="66" y="45" width="96" height="8" rx="2.5" fill={hlFill} />
          <rect x="66" y="47" width="92" height="3.8" rx="1.9" fill={mutedInk} opacity="0.85" />
          <rect x="66" y="59" width="112" height="3.8" rx="1.9" fill={mutedInk} opacity="0.58" />
          <rect x="66" y="69" width="84" height="3.8" rx="1.9" fill={mutedInk} opacity="0.5" />
          <path
            d="M126 78 C140 72 154 84 174 74"
            stroke={primaryInk}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (note.kind === 'ink') {
    const strokes = note.inkDoc?.pages?.[0]?.strokes ?? [];
    return (
      <div className="note-thumb" style={{ background: bgSurface }}>
        <svg width="100%" height="100%" viewBox="0 0 250 108" fill="none">
          <line x1="20" y1="30" x2="230" y2="30" stroke={ruleStroke} strokeWidth="1" />
          <line x1="20" y1="54" x2="230" y2="54" stroke={ruleStroke} strokeWidth="1" />
          <line x1="20" y1="78" x2="230" y2="78" stroke={ruleStroke} strokeWidth="1" />
          {strokes.length > 0 ? (
            strokes.slice(0, 6).map((s) => {
              const d = s.points
                .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${((p.x / 860) * 210 + 20).toFixed(1)} ${((p.y / 600) * 86 + 12).toFixed(1)}`)
                .join(' ');
              return (
                <path
                  key={s.id}
                  d={d}
                  stroke={s.tool === 'highlighter' ? primaryInk : dark ? '#CBD5E1' : '#334155'}
                  strokeOpacity={s.tool === 'highlighter' ? 0.22 : 0.85}
                  strokeWidth={s.tool === 'highlighter' ? 7 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })
          ) : (
            <path d="M36 56 C66 36 96 70 134 48 C164 32 190 60 214 48" stroke={primaryInk} strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
      </div>
    );
  }

  const nodes = (note.mapDoc?.nodes ?? []).slice(0, 6);
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 400;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 200;
  const spanX = Math.max(240, maxX - minX + 120);
  const spanY = Math.max(140, maxY - minY + 50);

  nodes.forEach((n) => {
    const sx = ((n.x - minX) / spanX) * 180 + 22;
    const sy = ((n.y - minY) / spanY) * 72 + 16;
    pos.set(n.id, { x: sx, y: sy, w: n.parentId ? 44 : 50, h: 15 });
  });

  return (
    <div className="note-thumb" style={{ backgroundColor: bgSurface }}>
      <svg width="100%" height="100%" viewBox="0 0 250 108" fill="none">
        {nodes.map((n) => {
          if (!n.parentId) return null;
          const p = pos.get(n.parentId);
          const c = pos.get(n.id);
          if (!p || !c) return null;
          const x1 = p.x + p.w;
          const y1 = p.y + p.h / 2;
          const x2 = c.x;
          const y2 = c.y + c.h / 2;
          const mx = (x1 + x2) / 2;
          return <path key={`ml_${n.id}`} d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} stroke={mutedInk} strokeWidth="1.4" />;
        })}
        {nodes.map((n) => {
          const b = pos.get(n.id)!;
          const isRoot = n.parentId === null;
          return (
            <g key={n.id}>
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={4.5}
                fill={isRoot ? primaryInk : paperSurface}
                stroke={isRoot ? primaryInk : ruleStroke}
                strokeWidth="1.1"
              />
              <rect
                x={b.x + 7}
                y={b.y + 5.5}
                width={b.w - 14}
                height={3.5}
                rx={1.7}
                fill={isRoot ? 'rgba(255,255,255,0.88)' : dark ? '#64748B' : '#94A3B8'}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  section,
  notebookId,
  folderId,
  tagFilter,
  searchQuery: externalSearch,
  sidebarOpen = true,
  notebooks,
  folders,
  tags,
  notes,
  themes,
  sortMode,
  dark,
  onSelectTagFilter,
  onNavigate,
  onOpenNote,
  onNewNotebook,
  onEditNotebook,
  onDeleteNotebook,
  onNewFolder,
  onRenameFolder,
  onDeleteFolder,
  onRenameNote,
  onMoveNotes,
  onTagNotes,
  onToggleStar,
  onTogglePin,
  onTrashNotes,
  onRestoreNotes,
  onPurgeNotes,
  onSetSort,
  onNewTag,
  onDeleteTag,
  onQuickCreate
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | NoteKind>('all');
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('motu_home_layout') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const searchQuery = externalSearch ?? '';
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [noteMenuTarget, setNoteMenuTarget] = useState<{ note: NoteItem; x: number; y: number } | null>(null);
  const [bookMenuTarget, setBookMenuTarget] = useState<{ nb: Notebook; x: number; y: number } | null>(null);
  const [folderMenuTarget, setFolderMenuTarget] = useState<{ folder: Folder; x: number; y: number } | null>(null);

  const activeNotes = useMemo(() => notes.filter((n) => !n.trashed), [notes]);
  const trashedNotes = useMemo(() => notes.filter((n) => n.trashed), [notes]);

  const sortedNotes = useMemo(() => {
    let base: NoteItem[] = [];
    if (section === 'trash') {
      base = [...trashedNotes];
    } else if (section === 'starred') {
      base = activeNotes.filter((n) => n.starred);
    } else if (section === 'notebook') {
      if (folderId) {
        const subTree = collectDescendantFolderIds(folders, folderId);
        base = activeNotes.filter((n) => n.notebookId === notebookId && subTree.has(n.folderId));
      } else {
        base = activeNotes.filter((n) => n.notebookId === notebookId);
      }
    } else if (section === 'tags') {
      base = tagFilter ? activeNotes.filter((n) => n.tagIds.includes(tagFilter)) : [...activeNotes];
    } else {
      base = [...activeNotes];
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter((n) => {
        if (n.title.toLowerCase().includes(q)) return true;
        const mapHit = n.mapDoc?.nodes?.some(
          (nd) => nd.title.toLowerCase().includes(q) || (nd.formula ?? '').toLowerCase().includes(q) || (nd.body ?? '').toLowerCase().includes(q)
        );
        if (mapHit) return true;
        if (n.mapDoc?.formulas?.some((f) => f.latex.toLowerCase().includes(q))) return true;
        const docHit = n.docDoc?.blocks?.some((b) => JSON.stringify(b).toLowerCase().includes(q));
        if (docHit) return true;
        if (n.docDoc?.formulas?.some((f) => f.latex.toLowerCase().includes(q))) return true;
        if (n.inkDoc?.pages?.some((p) => p.formulas?.some((f) => f.latex.toLowerCase().includes(q)))) return true;
        if ((n.studyDoc?.pdfName ?? '').toLowerCase().includes(q)) return true;
        return n.tagIds.some((tid) => tags.find((t) => t.id === tid)?.name.toLowerCase().includes(q));
      });
    }

    if (kindFilter !== 'all') {
      base = base.filter((n) => n.kind === kindFilter);
    }

    base.sort((a, b) => {
      if (section !== 'trash' && a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortMode === 'title') return (a.title || '未命名').localeCompare(b.title || '未命名', 'zh-CN');
      if (sortMode === 'created') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });

    if (section === 'home') return base.slice(0, 12);
    return base;
  }, [section, notebookId, folderId, tagFilter, searchQuery, kindFilter, sortMode, activeNotes, trashedNotes, tags, folders]);

  const curNotebook = useMemo(() => notebooks.find((n) => n.id === notebookId), [notebooks, notebookId]);
  const curFolder = useMemo(() => folders.find((f) => f.id === folderId), [folders, folderId]);

  const curFolders = useMemo(() => {
    if (section !== 'notebook') return [];
    return folders.filter((f) => f.notebookId === notebookId && (f.parentId || '') === (folderId || ''));
  }, [section, folders, notebookId, folderId]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleExportPng = (n: NoteItem) => {
    if (n.kind === 'map' && n.mapDoc) {
      const v = resolveThemeVariant(themes, n.themeId, dark ? 'dark' : 'light');
      exportMindMapPng(n.title || '墨图导图', n.mapDoc, v, dark);
    } else if (n.inkDoc?.pages?.[0]) {
      exportInkPagePng(n.title || '手写笔记', n.inkDoc.pages[0], dark);
    }
  };

  return (
    <div
      className="ipad-desk-scroll"
      onClick={() => {
        setSortMenuOpen(false);
        setNoteMenuTarget(null);
        setBookMenuTarget(null);
        setFolderMenuTarget(null);
      }}
    >
      <div className="ipad-desk-inner">
        {section === 'tags' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-bar">
              <div className="section-title">文集标签</div>
              <button className="chip-action" onClick={onNewTag}>
                <Plus size={14} />
                <span>新建标签</span>
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                onClick={() => onSelectTagFilter('')}
                style={{
                  padding: '5px 13px',
                  borderRadius: 999,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: tagFilter === '' ? 'var(--accent)' : 'var(--bg-content)',
                  color: tagFilter === '' ? 'var(--on-accent)' : 'var(--text-secondary)'
                }}
              >
                全部 ({activeNotes.length})
              </button>
              {tags.map((t) => {
                const sp = semanticSpec(t.color);
                const active = tagFilter === t.id;
                const cnt = activeNotes.filter((n) => n.tagIds.includes(t.id)).length;
                return (
                  <div key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <button
                      onClick={() => onSelectTagFilter(active ? '' : t.id)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: 999,
                        fontSize: 12.5,
                        fontWeight: 600,
                        background: dark ? sp.darkSoft : sp.soft,
                        color: dark ? sp.darkHex : sp.hex,
                        border: active ? `1.5px solid ${dark ? sp.darkHex : sp.hex}` : '1px solid transparent',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                      }}
                    >
                      <TagIcon size={12} />
                      <span>{t.name}</span>
                      <span style={{ opacity: 0.72 }}>{cnt}</span>
                    </button>
                    <button
                      onClick={() => onDeleteTag(t.id)}
                      style={{ width: 20, height: 20, fontSize: 11, color: 'var(--text-tertiary)' }}
                      title="删除标签"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 侧栏收起时显示文集快切条；侧栏展开时避免与左树重复 */}
        {section === 'home' && !sidebarOpen && (
          <section className="collection-shelf" aria-label="文集快切">
            {notebooks.map((nb) => {
              const sp = semanticSpec(nb.cover);
              const accentHex = dark ? sp.darkHex : sp.hex;
              const nbCount = activeNotes.filter((n) => n.notebookId === nb.id).length;
              return (
                <div
                  key={nb.id}
                  className="collection-shelf-chip"
                  onClick={() => onNavigate('notebook', nb.id, '')}
                >
                  <span style={{ width: 8, height: 8, borderRadius: 3, background: accentHex, flexShrink: 0 }} />
                  <span className="collection-shelf-name">{nb.name}</span>
                  <span className="collection-shelf-count">{nbCount}</span>
                  <button
                    type="button"
                    className="collection-shelf-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setBookMenuTarget({
                        nb,
                        x: Math.min(window.innerWidth - 180, r.left - 80),
                        y: Math.min(window.innerHeight - 160, r.bottom + 6)
                      });
                    }}
                    title="文集选项"
                  >
                    <DotsThree size={14} weight="bold" />
                  </button>
                </div>
              );
            })}
            <button type="button" className="collection-shelf-add" onClick={onNewNotebook}>
              <Plus size={12} weight="bold" />
              <span>新建文集</span>
            </button>
          </section>
        )}

        {section === 'notebook' && curNotebook && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <FolderOpen size={18} weight="duotone" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <div className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>{curFolder ? curFolder.name : curNotebook.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-tertiary)' }}>
                    ({curFolders.length} 个子文件夹 · {sortedNotes.length} 篇笔记)
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {folderId && (
                  <button
                    type="button"
                    className="chip-action"
                    onClick={() => onNavigate('notebook', notebookId, curFolder?.parentId ?? '')}
                  >
                    <CaretRight size={12} style={{ transform: 'rotate(180deg)' }} />
                    <span>返回上一级</span>
                  </button>
                )}
                <button
                  type="button"
                  className="chip-action"
                  onClick={() => onNewFolder(notebookId, folderId)}
                >
                  <FolderPlus size={14} />
                  <span>新建子文件夹</span>
                </button>
              </div>
            </div>

            {curFolders.length > 0 && (
              <div className="folders-grid">
                {curFolders.map((f) => {
                  const treeIds = collectDescendantFolderIds(folders, f.id);
                  const cnt = activeNotes.filter((n) => treeIds.has(n.folderId)).length;
                  const childFolderCount = folders.filter((x) => x.parentId === f.id).length;
                  return (
                    <div
                      key={f.id}
                      className="folder-card"
                      style={{ cursor: 'pointer' }}
                      onClick={() => onNavigate('notebook', notebookId, f.id)}
                    >
                      <div className="folder-icon-box">
                        <FolderIcon size={20} weight="duotone" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {f.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                          {childFolderCount > 0 ? `${childFolderCount} 个子目录 · ` : ''}{cnt} 篇笔记
                        </div>
                      </div>
                      <button
                        type="button"
                        className="icon-round-btn folder-more-btn"
                        style={{ width: 28, height: 28, flexShrink: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setFolderMenuTarget({
                            folder: f,
                            x: Math.min(window.innerWidth - 180, r.left - 110),
                            y: Math.min(window.innerHeight - 160, r.bottom + 6)
                          });
                        }}
                        title="文件夹操作"
                      >
                        <DotsThree size={16} weight="bold" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 纸页与画布清单：去除重复大标题，仅保留一行静谧筛选与视图切换 */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="section-bar">
            <div className="seg-capsule">
              {(
                [
                  ['all', '全部'],
                  ['map', '导图'],
                  ['doc', '纸页'],
                  ['study', '纯 PDF'],
                  ['ink', '手写']
                ] as Array<['all' | NoteKind, string]>
              ).map(([k, lbl]) => (
                <button key={k} className={kindFilter === k ? 'active' : ''} onClick={() => setKindFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="icon-round-btn"
                style={{ width: 32, height: 32 }}
                onClick={() => {
                  const next = viewLayout === 'grid' ? 'list' : 'grid';
                  setViewLayout(next);
                  try { localStorage.setItem('motu_home_layout', next); } catch { /* ignore */ }
                }}
                title={viewLayout === 'grid' ? '切换为紧凑列表' : '切换为卡片网格'}
              >
                {viewLayout === 'grid' ? <Rows size={16} /> : <SquaresFour size={16} />}
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="icon-round-btn"
                  style={{ width: 32, height: 32 }}
                  title={SORT_NAMES[sortMode]}
                  aria-label={SORT_NAMES[sortMode]}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSortMenuOpen((o) => !o);
                  }}
                >
                  <ArrowsDownUp size={15} />
                </button>
                {sortMenuOpen && (
                  <div className="popover-menu" style={{ position: 'absolute', right: 0, top: 38 }}>
                    {(['updated', 'created', 'title'] as SortMode[]).map((m) => (
                      <button
                        key={m}
                        onClick={() => {
                          onSetSort(m);
                          setSortMenuOpen(false);
                        }}
                      >
                        <span>{sortMode === m ? `✓ ${SORT_NAMES[m]}` : SORT_NAMES[m]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="desk-quiet-btn"
                onClick={() => {
                  setSelecting((s) => !s);
                  setSelectedIds([]);
                }}
                style={{
                  color: selecting ? 'var(--accent)' : undefined,
                  background: selecting ? 'var(--accent-soft)' : undefined
                }}
              >
                <CheckSquare size={14} />
                <span>{selecting ? '完成' : '整理'}</span>
              </button>
            </div>
          </div>

          {sortedNotes.length === 0 ? (
            <div
              style={{
                padding: '48px 20px',
                borderRadius: 18,
                border: '1px dashed var(--line-strong)',
                background: 'var(--bg-content)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
                textAlign: 'center'
              }}
            >
              <img
                src={`./motu-assets/images/${section === 'trash' ? 'empty_trash' : section === 'starred' ? 'empty_starred' : 'empty_notes'}-${dark ? 'dark' : 'light'}.webp`}
                alt=""
                style={{ width: 112, height: 112, objectFit: 'contain' }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                {section === 'trash' ? '废纸篓已清空' : '书案此处尚无笔记'}
              </div>
              {section !== 'trash' && (
                <div style={{ display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button className="btn-primary" onClick={() => onQuickCreate('map')}>
                    <Graph size={15} weight="duotone" />
                    <span>铺开导图白板</span>
                  </button>
                  <button className="btn-secondary" onClick={() => onQuickCreate('doc')}>
                    <NotebookIcon size={15} weight="duotone" />
                    <span>新建纸页笔记</span>
                  </button>
                </div>
              )}
            </div>
          ) : viewLayout === 'list' ? (
            <div className="notes-list-view">
              {sortedNotes.map((note) => {
                const nb = notebooks.find((x) => x.id === note.notebookId);
                const isSel = selectedIds.includes(note.id);
                return (
                  <div
                    key={note.id}
                    className={`note-list-row ${isSel ? 'selected' : ''}`}
                    onClick={() => {
                      if (selecting) toggleSelect(note.id);
                      else if (!note.trashed) onOpenNote(note.id);
                    }}
                  >
                    <span className="note-kind-badge">{KIND_LABELS[note.kind]}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="note-title">{note.title || '未命名画布'}</div>
                      <div className="note-meta">
                        <span>{nb?.name ?? '散页'}</span>
                        <span>·</span>
                        <span>{formatRelativeTime(note.updatedAt)}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {note.pinned && <PushPin size={14} weight="fill" color="var(--accent)" />}
                      {note.starred && <Star size={14} weight="fill" color="var(--star-gold)" />}
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>
                      {note.tagIds.length > 0 ? `#${tags.find((t) => t.id === note.tagIds[0])?.name ?? ''}` : ''}
                    </span>
                    {!selecting && (
                      <button
                        className="icon-round-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setNoteMenuTarget({
                            note,
                            x: Math.min(window.innerWidth - 180, r.left - 120),
                            y: Math.min(window.innerHeight - 280, r.bottom + 6)
                          });
                        }}
                        title="更多操作"
                      >
                        <DotsThree size={16} weight="bold" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="notes-grid">
              {sortedNotes.map((note) => {
                const nb = notebooks.find((x) => x.id === note.notebookId);
                const isSel = selectedIds.includes(note.id);

                return (
                  <motion.div
                    key={note.id}
                    layout
                    whileTap={{ scale: 0.975 }}
                    className={`note-card ${isSel ? 'selected' : ''}`}
                    onClick={() => {
                      if (selecting) toggleSelect(note.id);
                      else if (!note.trashed) onOpenNote(note.id);
                    }}
                  >
                    <NoteMiniature note={note} dark={dark} />

                    {selecting && (
                      <div className="note-thumb-badges">
                        <span
                          className="frosted-badge"
                          style={{
                            background: isSel ? 'var(--accent)' : 'var(--badge-frosted)',
                            color: isSel ? '#FFF' : 'var(--text-secondary)'
                          }}
                        >
                          {isSel ? '✓' : ''}
                        </span>
                      </div>
                    )}

                    <div className="note-body">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                        <div className="note-title" style={{ flex: 1 }}>
                          {note.title || '未命名画布'}
                        </div>
                        {note.pinned && (
                          <PushPin size={12} weight="fill" style={{ color: 'var(--accent)', flexShrink: 0, opacity: 0.78 }} />
                        )}
                        {note.starred && (
                          <Star size={12} weight="fill" style={{ color: 'var(--star-gold)', flexShrink: 0, opacity: 0.85 }} />
                        )}
                        {!selecting && (
                          <button
                            type="button"
                            className="icon-round-btn"
                            style={{ width: 22, height: 22, flexShrink: 0, color: 'var(--text-tertiary)', marginRight: -4 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              const r = e.currentTarget.getBoundingClientRect();
                              setNoteMenuTarget({
                                note,
                                x: Math.min(window.innerWidth - 180, r.left - 120),
                                y: Math.min(window.innerHeight - 280, r.bottom + 6)
                              });
                            }}
                            title="更多操作"
                          >
                            <DotsThree size={15} weight="bold" />
                          </button>
                        )}
                      </div>
                      <div className="note-meta">
                        <span>{KIND_LABELS[note.kind]}</span>
                        <span>/</span>
                        <span>{nb?.name ?? '散页'}</span>
                        <span style={{ marginLeft: 'auto' }}>{formatRelativeTime(note.updatedAt)}</span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {noteMenuTarget && (
        <div
          className="popover-menu"
          style={{ left: noteMenuTarget.x, top: noteMenuTarget.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {noteMenuTarget.note.trashed ? (
            <>
              <button onClick={() => { onRestoreNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <ArrowCounterClockwise size={14} />
                <span>恢复笔记</span>
              </button>
              <button className="danger" onClick={() => { onPurgeNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <Trash size={14} />
                <span>彻底删除</span>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => { onOpenNote(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <Graph size={14} />
                <span>打开画布</span>
              </button>
              <button onClick={() => { onRenameNote(noteMenuTarget.note); setNoteMenuTarget(null); }}>
                <PencilSimple size={14} />
                <span>重命名</span>
              </button>
              <button onClick={() => { onMoveNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <FolderSimple size={14} />
                <span>移动到文集…</span>
              </button>
              <button onClick={() => { onTagNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <TagIcon size={14} />
                <span>编辑标签…</span>
              </button>
              <button onClick={() => { onToggleStar(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <Star size={14} />
                <span>{noteMenuTarget.note.starred ? '取消收藏' : '星标收藏'}</span>
              </button>
              <button onClick={() => { onTogglePin(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <PushPin size={14} />
                <span>{noteMenuTarget.note.pinned ? '取消置顶' : '置顶显示'}</span>
              </button>
              <button onClick={() => { handleExportPng(noteMenuTarget.note); setNoteMenuTarget(null); }}>
                <DownloadSimple size={14} />
                <span>导出 PNG 图片</span>
              </button>
              <button className="danger" onClick={() => { onTrashNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <Trash size={14} />
                <span>移入废纸篓</span>
              </button>
            </>
          )}
        </div>
      )}

      {bookMenuTarget && (
        <div
          className="popover-menu"
          style={{ left: Math.min(window.innerWidth - 180, bookMenuTarget.x), top: bookMenuTarget.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => { onEditNotebook(bookMenuTarget.nb); setBookMenuTarget(null); }}>
            <PencilSimple size={14} />
            <span>名称与布面封面</span>
          </button>
          <button onClick={() => { onNewFolder(bookMenuTarget.nb.id); setBookMenuTarget(null); }}>
            <FolderPlus size={14} />
            <span>新建文件夹</span>
          </button>
          <button
            className="danger"
            onClick={() => {
              onDeleteNotebook(bookMenuTarget.nb.id);
              setBookMenuTarget(null);
            }}
          >
            <Trash size={14} />
            <span>删除文集</span>
          </button>
        </div>
      )}

      {folderMenuTarget && (
        <div
          className="popover-menu"
          style={{ left: Math.min(window.innerWidth - 180, folderMenuTarget.x), top: folderMenuTarget.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              onNewFolder(folderMenuTarget.folder.notebookId, folderMenuTarget.folder.id);
              setFolderMenuTarget(null);
            }}
          >
            <FolderPlus size={14} />
            <span>新建子文件夹</span>
          </button>
          <button
            onClick={() => {
              onRenameFolder(folderMenuTarget.folder);
              setFolderMenuTarget(null);
            }}
          >
            <PencilSimple size={14} />
            <span>重命名文件夹</span>
          </button>
          <button
            className="danger"
            onClick={() => {
              onDeleteFolder(folderMenuTarget.folder.id);
              setFolderMenuTarget(null);
            }}
          >
            <Trash size={14} />
            <span>删除文件夹</span>
          </button>
        </div>
      )}

      {selecting && (
        <div className="bottom-dock-pill" style={{ position: 'fixed', bottom: 24, zIndex: 80 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, padding: '0 8px' }}>已选 {selectedIds.length} 篇</span>
          <button onClick={() => setSelectedIds(sortedNotes.map((n) => n.id))}>全选</button>
          {selectedIds.length > 0 && (
            section === 'trash' ? (
              <>
                <button className="primary" onClick={() => { onRestoreNotes(selectedIds); setSelecting(false); setSelectedIds([]); }}>
                  恢复
                </button>
                <button style={{ color: 'var(--danger)' }} onClick={() => { onPurgeNotes(selectedIds); setSelecting(false); setSelectedIds([]); }}>
                  彻底删除
                </button>
              </>
            ) : (
              <>
                <button onClick={() => onTagNotes(selectedIds)}>加标签</button>
                <button onClick={() => onMoveNotes(selectedIds)}>移动</button>
                <button style={{ color: 'var(--danger)' }} onClick={() => { onTrashNotes(selectedIds); setSelecting(false); setSelectedIds([]); }}>
                  删除
                </button>
              </>
            )
          )}
          <button onClick={() => { setSelecting(false); setSelectedIds([]); }}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
