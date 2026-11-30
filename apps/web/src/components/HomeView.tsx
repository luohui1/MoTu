import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowCounterClockwise,
  ArrowsDownUp,
  BookOpenText,
  CaretRight,
  CheckSquare,
  DotsThree,
  DownloadSimple,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  FolderSimple,
  Graph,
  MagnifyingGlass,
  Notebook as NotebookIcon,
  PencilSimple,
  PenNib,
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
  study: 'PDF 学习集',
  map: '思维导图',
  ink: '手写手账'
};

/** 静谧文具质感的四态笔记纸张微缩预览 */
const NoteMiniature: React.FC<{ note: NoteItem; dark: boolean }> = ({ note, dark }) => {
  const mediumGlyph =
    note.kind === 'doc' ? (
      <NotebookIcon size={13} weight="duotone" />
    ) : note.kind === 'study' ? (
      <BookOpenText size={13} weight="duotone" />
    ) : note.kind === 'ink' ? (
      <PenNib size={13} weight="duotone" />
    ) : (
      <Graph size={13} weight="duotone" />
    );

  if (note.kind === 'doc') {
    const blocks = note.docDoc?.blocks ?? [];
    const hasMath = blocks.some((b) => b.type === 'math' || b.type === 'ink');
    return (
      <div className="note-thumb" style={{ background: dark ? '#20222A' : '#FAF7F0', padding: '12px 16px' }}>
        <span className="frosted-badge" style={{ position: 'absolute', right: 10, bottom: 9, zIndex: 2 }} title="纸页公式笔记">
          {mediumGlyph}
        </span>
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <rect x="6" y="6" width="238" height="100" rx="8" fill={dark ? '#181A22' : '#FFFFFF'} />
          <rect x="20" y="18" width="112" height="7" rx="3.5" fill={dark ? '#689BFF' : '#2351C6'} opacity="0.82" />
          <rect x="20" y="34" width="196" height="4.5" rx="2" fill={dark ? '#343846' : '#E6E1D5'} />
          <rect x="20" y="44" width="164" height="4.5" rx="2" fill={dark ? '#343846' : '#E6E1D5'} />
          {hasMath ? (
            <g>
              <rect x="20" y="58" width="206" height="32" rx="7" fill={dark ? 'rgba(104,155,255,0.12)' : '#F5F2EA'} />
              <text x="123" y="78" textAnchor="middle" fontSize="12.5" fontWeight="600" fill={dark ? '#9BB8FF' : '#2351C6'}>
                f'(ξ) = [f(b) − f(a)] / (b − a)
              </text>
            </g>
          ) : (
            <rect x="20" y="58" width="142" height="4.5" rx="2" fill={dark ? '#343846' : '#E6E1D5'} />
          )}
        </svg>
      </div>
    );
  }

  if (note.kind === 'study') {
    return (
      <div className="note-thumb" style={{ background: dark ? '#1B1D24' : '#F4F1E8' }}>
        <span className="frosted-badge" style={{ position: 'absolute', right: 10, bottom: 9, zIndex: 2 }} title="PDF 分屏学习集">
          {mediumGlyph}
        </span>
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <rect x="10" y="10" width="94" height="92" rx="6" fill={dark ? '#232631' : '#FFFFFF'} />
          <rect x="18" y="20" width="54" height="5" rx="2.5" fill="#D63E49" opacity="0.78" />
          <rect x="18" y="32" width="76" height="4" rx="2" fill={dark ? '#434857' : '#D5CFC1'} />
          <rect x="18" y="42" width="68" height="4" rx="2" fill={dark ? '#434857' : '#D5CFC1'} />
          <rect x="18" y="56" width="74" height="24" rx="4" fill={dark ? 'rgba(104,155,255,0.16)' : '#EDF2FC'} />
          <rect x="116" y="47" width="38" height="17" rx="5" fill="#2351C6" />
          <path d="M154 55 C170 55 170 28 186 28 M154 55 C170 55 170 55 186 55 M154 55 C170 55 170 82 186 82" stroke="#1D9A6C" strokeWidth="1.7" />
          <rect x="186" y="21" width="48" height="14" rx="4" fill={dark ? '#232631' : '#FFFFFF'} stroke="#1D9A6C" />
          <rect x="186" y="48" width="48" height="14" rx="4" fill={dark ? '#232631' : '#FFFFFF'} stroke="#2351C6" />
          <rect x="186" y="75" width="48" height="14" rx="4" fill={dark ? '#232631' : '#FFFFFF'} stroke="#6E3CBC" />
        </svg>
      </div>
    );
  }

  if (note.kind === 'ink') {
    const strokes = note.inkDoc?.pages?.[0]?.strokes ?? [];
    return (
      <div className="note-thumb" style={{ background: dark ? '#20222A' : '#FAF6ED' }}>
        <span className="frosted-badge" style={{ position: 'absolute', right: 10, bottom: 9, zIndex: 2 }} title="手写手账纸本">
          {mediumGlyph}
        </span>
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <line x1="18" y1="28" x2="232" y2="28" stroke={dark ? '#2C303B' : '#E9E2D1'} strokeWidth="1" />
          <line x1="18" y1="54" x2="232" y2="54" stroke={dark ? '#2C303B' : '#E9E2D1'} strokeWidth="1" />
          <line x1="18" y1="80" x2="232" y2="80" stroke={dark ? '#2C303B' : '#E9E2D1'} strokeWidth="1" />
          {strokes.length > 0 ? (
            strokes.slice(0, 8).map((s) => {
              const d = s.points
                .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${((p.x / 860) * 230 + 10).toFixed(1)} ${((p.y / 600) * 96 + 10).toFixed(1)}`)
                .join(' ');
              return (
                <path
                  key={s.id}
                  d={d}
                  stroke={s.color === '#17191E' && dark ? '#EDF0F5' : s.color}
                  strokeOpacity={s.tool === 'highlighter' ? 0.34 : 0.92}
                  strokeWidth={s.tool === 'highlighter' ? 8 : Math.min(3, Math.max(1.6, s.width * 0.55))}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })
          ) : (
            <path d="M34 58 C64 34 94 74 134 48 C164 30 190 62 214 48" stroke="#2351C6" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
      </div>
    );
  }

  const nodes = (note.mapDoc?.nodes ?? []).slice(0, 7);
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
    const sx = ((n.x - minX) / spanX) * 185 + 18;
    const sy = ((n.y - minY) / spanY) * 76 + 14;
    pos.set(n.id, { x: sx, y: sy, w: n.parentId ? 44 : 50, h: 16 });
  });

  const rootColor = semanticSpec(nodes[0]?.color).hex;
  return (
    <div
      className="note-thumb"
      style={{
        backgroundColor: dark ? '#181B22' : '#F6F3EB',
        backgroundImage: `radial-gradient(${dark ? '#2B303D' : '#DAD4C6'} 1px, transparent 1px)`,
        backgroundSize: '14px 14px'
      }}
    >
      <span className="frosted-badge" style={{ position: 'absolute', right: 10, bottom: 9, zIndex: 2 }} title="无界导图白板">
        {mediumGlyph}
      </span>
      <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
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
          const sp = semanticSpec(n.color);
          return <path key={`ml_${n.id}`} d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} stroke={dark ? sp.darkHex : sp.hex} strokeWidth="1.7" />;
        })}
        {nodes.map((n) => {
          const b = pos.get(n.id)!;
          const sp = semanticSpec(n.color);
          const col = dark ? sp.darkHex : sp.hex;
          const isRoot = n.parentId === null;
          return (
            <g key={n.id}>
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={isRoot ? 5 : 4}
                fill={isRoot ? rootColor : dark ? '#20232B' : '#FFFFFF'}
                stroke={col}
                strokeWidth="1"
              />
              <rect
                x={b.x + 6}
                y={b.y + 6}
                width={b.w - 14}
                height={4}
                rx={2}
                fill={isRoot ? 'rgba(255,255,255,0.86)' : col}
                opacity={isRoot ? 1 : 0.72}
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
  const [localSearch, setLocalSearch] = useState('');
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('motu_home_layout') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const searchQuery = externalSearch !== undefined ? externalSearch : localSearch;
  const setSearchQuery = setLocalSearch;
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [noteMenuTarget, setNoteMenuTarget] = useState<{ note: NoteItem; x: number; y: number } | null>(null);
  const [bookMenuTarget, setBookMenuTarget] = useState<{ nb: Notebook; x: number; y: number } | null>(null);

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
    if ((n.kind === 'map' || n.kind === 'study') && n.mapDoc) {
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
      }}
    >
      <div className="ipad-desk-inner">
        {section === 'search' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '0 16px',
              height: 46,
              borderRadius: 14,
              background: 'var(--bg-content)',
              boxShadow: 'var(--shadow-card)'
            }}
          >
            <MagnifyingGlass size={18} style={{ color: 'var(--accent)' }} />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜寻文集、手写标题、公式与导图卡片…"
              style={{
                flex: 1,
                fontSize: 15,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--text-primary)'
              }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="icon-round-btn" style={{ width: 28, height: 28 }}>
                <X size={15} />
              </button>
            )}
          </div>
        )}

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

        {/* 我的文集（文集 -> 文件夹 -> 多级目录入口） */}
        {section === 'home' && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-bar">
              <div className="section-title">我的文集 ({notebooks.length})</div>
            </div>

            <div className="collection-grid">
              {notebooks.map((nb) => {
                const sp = semanticSpec(nb.cover);
                const accentHex = dark ? sp.darkHex : sp.hex;
                const nbNotes = activeNotes.filter((n) => n.notebookId === nb.id);
                const topFolders = folders.filter((f) => f.notebookId === nb.id && !f.parentId);
                const totalFolderCount = folders.filter((f) => f.notebookId === nb.id).length;

                return (
                  <div
                    key={nb.id}
                    className="collection-card"
                    onClick={() => onNavigate('notebook', nb.id, '')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 4,
                          background: accentHex,
                          flexShrink: 0
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="binder-card-title">{nb.name}</div>
                        <div className="binder-card-meta">
                          <span>{nbNotes.length} 篇笔记</span>
                          <span>·</span>
                          <span>{totalFolderCount} 个文件夹</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="binder-more-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setBookMenuTarget({
                            nb,
                            x: Math.min(window.innerWidth - 170, r.left - 110),
                            y: Math.min(window.innerHeight - 160, r.bottom + 6)
                          });
                        }}
                        title="文集选项"
                      >
                        <DotsThree size={16} weight="bold" />
                      </button>
                    </div>

                    <div className="collection-folder-pills">
                      {topFolders.slice(0, 3).map((fld) => (
                        <button
                          key={fld.id}
                          type="button"
                          className="collection-folder-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate('notebook', nb.id, fld.id);
                          }}
                          title={`进入文件夹：${fld.name}`}
                        >
                          <FolderSimple size={11} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{fld.name}</span>
                        </button>
                      ))}
                      {topFolders.length > 3 && (
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)', alignSelf: 'center' }}>
                          +{topFolders.length - 3}
                        </span>
                      )}
                      <button
                        type="button"
                        className="collection-folder-pill"
                        style={{ color: 'var(--accent)', borderStyle: 'dashed' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNewFolder(nb.id, '');
                        }}
                        title={`在「${nb.name}」下新建文件夹`}
                      >
                        <Plus size={10} weight="bold" />
                        <span>建文件夹</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <button type="button" className="collection-card add-new" onClick={onNewNotebook}>
                <Plus size={16} weight="bold" />
                <span style={{ fontSize: 13, fontWeight: 600 }}>新建文集</span>
              </button>
            </div>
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
                  style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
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
                        className="icon-round-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNewFolder(notebookId, f.id);
                        }}
                        title="在此文件夹下新建子文件夹"
                      >
                        <FolderPlus size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-round-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRenameFolder(f);
                        }}
                        title="重命名文件夹"
                      >
                        <PencilSimple size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-round-btn"
                        style={{ width: 28, height: 28, color: 'var(--danger)' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFolder(f.id);
                        }}
                        title="删除文件夹"
                      >
                        <Trash size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 纸页与画布清单 */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="section-bar">
            <div className="section-title">
              {section === 'home'
                ? '近期书页'
                : section === 'trash'
                  ? '回收废纸篓'
                  : section === 'search'
                    ? `检索结果 (${sortedNotes.length})`
                    : `全部笔记 (${sortedNotes.length})`}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="seg-capsule">
                {(
                  [
                    ['all', '全部'],
                    ['doc', '纸页'],
                    ['map', '导图'],
                    ['study', '学习集'],
                    ['ink', '手写']
                  ] as Array<['all' | NoteKind, string]>
                ).map(([k, lbl]) => (
                  <button key={k} className={kindFilter === k ? 'active' : ''} onClick={() => setKindFilter(k)}>
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="seg-capsule" title="切换排版视图">
                <button
                  type="button"
                  className={viewLayout === 'grid' ? 'active' : ''}
                  onClick={() => {
                    setViewLayout('grid');
                    try { localStorage.setItem('motu_home_layout', 'grid'); } catch { /* ignore */ }
                  }}
                  title="卡片网格"
                >
                  <SquaresFour size={14} weight={viewLayout === 'grid' ? 'fill' : 'regular'} />
                </button>
                <button
                  type="button"
                  className={viewLayout === 'list' ? 'active' : ''}
                  onClick={() => {
                    setViewLayout('list');
                    try { localStorage.setItem('motu_home_layout', 'list'); } catch { /* ignore */ }
                  }}
                  title="紧凑列表"
                >
                  <Rows size={14} weight={viewLayout === 'list' ? 'fill' : 'regular'} />
                </button>
              </div>

              <div style={{ position: 'relative' }}>
                <button
                  className="chip-action"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSortMenuOpen((o) => !o);
                  }}
                >
                  <ArrowsDownUp size={13} />
                  <span>{SORT_NAMES[sortMode]}</span>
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
                className="chip-action"
                onClick={() => {
                  setSelecting((s) => !s);
                  setSelectedIds([]);
                }}
                style={{
                  borderColor: selecting ? 'var(--accent)' : undefined,
                  color: selecting ? 'var(--accent)' : undefined,
                  background: selecting ? 'var(--accent-soft)' : undefined
                }}
              >
                <CheckSquare size={14} />
                <span>{selecting ? '完成管理' : '多选'}</span>
              </button>

              {section === 'notebook' && (
                <button
                  className="chip-action"
                  style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
                  onClick={() => onNewFolder(notebookId, folderId)}
                >
                  <FolderPlus size={14} />
                  <span>新文件夹</span>
                </button>
              )}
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

                    <div className="note-thumb-badges">
                      {selecting ? (
                        <span
                          className="frosted-badge"
                          style={{
                            background: isSel ? 'var(--accent)' : 'var(--badge-frosted)',
                            color: isSel ? '#FFF' : 'var(--text-secondary)'
                          }}
                        >
                          {isSel ? '✓' : ''}
                        </span>
                      ) : (
                        <>
                          {note.pinned && (
                            <span className="frosted-badge" title="已置顶">
                              <PushPin size={12} weight="fill" color="var(--accent)" />
                            </span>
                          )}
                          {note.starred && (
                            <span className="frosted-badge" title="已收藏">
                              <Star size={12} weight="fill" color="var(--star-gold)" />
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {!selecting && (
                      <button
                        className="note-more-trigger"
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

                    <div className="note-body">
                      <div className="note-title">{note.title || '未命名画布'}</div>
                      <div className="note-meta">
                        <span>{KIND_LABELS[note.kind]}</span>
                        <span>·</span>
                        <span>{nb?.name ?? '散页'}</span>
                        <span>·</span>
                        <span>{formatRelativeTime(note.updatedAt)}</span>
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
