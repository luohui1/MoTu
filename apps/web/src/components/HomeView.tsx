import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  Download,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  GitBranch,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Star,
  Tag as TagIcon,
  Trash2,
  X
} from 'lucide-react';
import {
  Folder,
  formatRelativeTime,
  HomeSection,
  Notebook,
  NoteItem,
  NoteKind,
  SEMANTIC_COLORS,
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
  onNewFolder: (nbId: string) => void;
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
  updated: '修改时间',
  created: '创建时间',
  title: '标题名称'
};

/** 实时 SVG 微缩四态预览卡（混合笔记 / PDF学习集 / 导图 / 手写） */
const NoteMiniature: React.FC<{ note: NoteItem; dark: boolean }> = ({ note, dark }) => {
  if (note.kind === 'doc') {
    const blocks = note.docDoc?.blocks ?? [];
    const hasMath = blocks.some((b) => b.type === 'math' || b.type === 'ink');
    return (
      <div className="note-thumb" style={{ background: dark ? '#201F2A' : '#F8F6FF', padding: '12px 16px' }}>
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <rect x="8" y="8" width="234" height="96" rx="8" fill={dark ? '#181A22' : '#FFFFFF'} stroke={dark ? '#31364A' : '#E7E2F7'} />
          <rect x="22" y="20" width="110" height="8" rx="4" fill={dark ? '#A07CF1' : '#7C3AED'} opacity="0.85" />
          <rect x="22" y="36" width="196" height="5" rx="2.5" fill={dark ? '#363D52' : '#E5E7EB'} />
          <rect x="22" y="47" width="168" height="5" rx="2.5" fill={dark ? '#363D52' : '#E5E7EB'} />
          {hasMath ? (
            <g>
              <rect x="22" y="61" width="206" height="32" rx="6" fill={dark ? 'rgba(160,124,241,0.16)' : '#F3EFFE'} />
              <text x="125" y="81" textAnchor="middle" fontSize="13" fontWeight="700" fill={dark ? '#C4B5FD' : '#6D28D9'}>
                ∑ f'(ξ) = [f(b)-f(a)]/(b-a)
              </text>
            </g>
          ) : (
            <rect x="22" y="62" width="142" height="5" rx="2.5" fill={dark ? '#363D52' : '#E5E7EB'} />
          )}
        </svg>
      </div>
    );
  }

  if (note.kind === 'study') {
    return (
      <div className="note-thumb" style={{ background: dark ? '#1B1F2A' : '#F4F7FC' }}>
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <rect x="10" y="10" width="96" height="92" rx="6" fill={dark ? '#232836' : '#FFFFFF'} stroke={dark ? '#394152' : '#DCE2EE'} />
          <rect x="18" y="20" width="56" height="5" rx="2.5" fill="#E04457" opacity="0.8" />
          <rect x="18" y="32" width="78" height="4" rx="2" fill={dark ? '#434C63' : '#CBD5E1'} />
          <rect x="18" y="42" width="70" height="4" rx="2" fill={dark ? '#434C63' : '#CBD5E1'} />
          <rect x="18" y="56" width="76" height="24" rx="4" fill={dark ? 'rgba(36,91,219,0.2)' : '#EFF6FF'} stroke="#245BDB" strokeWidth="1" />
          <rect x="118" y="46" width="38" height="18" rx="5" fill="#245BDB" />
          <path d="M156 55 C172 55 172 28 188 28 M156 55 C172 55 172 55 188 55 M156 55 C172 55 172 82 188 82" stroke="#1CA872" strokeWidth="1.8" />
          <rect x="188" y="20" width="48" height="15" rx="4" fill={dark ? '#232836' : '#FFFFFF'} stroke="#1CA872" />
          <rect x="188" y="47" width="48" height="15" rx="4" fill={dark ? '#232836' : '#FFFFFF'} stroke="#245BDB" />
          <rect x="188" y="74" width="48" height="15" rx="4" fill={dark ? '#232836' : '#FFFFFF'} stroke="#7C3AED" />
        </svg>
      </div>
    );
  }

  if (note.kind === 'ink') {
    const strokes = note.inkDoc?.pages?.[0]?.strokes ?? [];
    return (
      <div
        className="note-thumb"
        style={{ background: dark ? '#21242B' : '#FAF7F0' }}
      >
        <svg width="100%" height="100%" viewBox="0 0 250 112" fill="none">
          <line x1="18" y1="28" x2="232" y2="28" stroke={dark ? '#2D323E' : '#EAE2D2'} strokeWidth="1" />
          <line x1="18" y1="54" x2="232" y2="54" stroke={dark ? '#2D323E' : '#EAE2D2'} strokeWidth="1" />
          <line x1="18" y1="80" x2="232" y2="80" stroke={dark ? '#2D323E' : '#EAE2D2'} strokeWidth="1" />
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
            <path d="M34 58 C64 34 94 74 134 48 C164 30 190 62 214 48" stroke="#245BDB" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
      </div>
    );
  }

  const nodes = (note.mapDoc?.nodes ?? []).slice(0, 7);
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  let xs = nodes.map((n) => n.x);
  let ys = nodes.map((n) => n.y);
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
        backgroundColor: dark ? '#181E28' : '#F4F7FC',
        backgroundImage: `radial-gradient(${dark ? '#2A3346' : '#DCE2EE'} 1px, transparent 1px)`,
        backgroundSize: '14px 14px'
      }}
    >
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
                fill={isRoot ? rootColor : dark ? '#1E232D' : '#FFFFFF'}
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
                opacity={isRoot ? 1 : 0.75}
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
  const [searchQuery, setSearchQuery] = useState('');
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
      base = activeNotes.filter((n) => n.notebookId === notebookId && (!folderId || n.folderId === folderId));
    } else if (section === 'tags') {
      base = tagFilter ? activeNotes.filter((n) => n.tagIds.includes(tagFilter)) : [...activeNotes];
    } else if (section === 'search') {
      const q = searchQuery.trim().toLowerCase();
      if (!q) base = [...activeNotes];
      else {
        base = activeNotes.filter((n) => {
          if (n.title.toLowerCase().includes(q)) return true;
          const mapHit = n.mapDoc?.nodes?.some(
            (nd) => nd.title.toLowerCase().includes(q) || (nd.formula ?? '').toLowerCase().includes(q) || (nd.body ?? '').toLowerCase().includes(q)
          );
          if (mapHit) return true;
          const docHit = n.docDoc?.blocks?.some((b) => JSON.stringify(b).toLowerCase().includes(q));
          if (docHit) return true;
          if ((n.studyDoc?.pdfName ?? '').toLowerCase().includes(q)) return true;
          const tagHit = n.tagIds.some((tid) => tags.find((t) => t.id === tid)?.name.toLowerCase().includes(q));
          return tagHit;
        });
      }
    } else {
      base = [...activeNotes];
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
  }, [section, notebookId, folderId, tagFilter, searchQuery, kindFilter, sortMode, activeNotes, trashedNotes, tags]);

  const curFolders = useMemo(() => {
    if (section !== 'notebook') return [];
    return folders.filter((f) => f.notebookId === notebookId && f.parentId === folderId);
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
      className="home-scroll"
      onClick={() => {
        setSortMenuOpen(false);
        setNoteMenuTarget(null);
        setBookMenuTarget(null);
      }}
    >
      {/* 搜索页顶部大输入框 */}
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
            border: '1.5px solid var(--accent)',
            boxShadow: 'var(--shadow-card)'
          }}
        >
          <Search size={18} style={{ color: 'var(--accent)' }} />
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="输入关键词搜索笔记标题、导图卡片内容或标签…"
            style={{
              flex: 1,
              fontSize: 14.5,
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

      {/* 标签页彩色 Chip 条 */}
      {section === 'tags' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-bar">
            <div className="section-title">全部标签</div>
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
                color: tagFilter === '' ? 'var(--on-accent)' : 'var(--text-secondary)',
                border: '1px solid var(--line-subtle)'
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
                      border: active ? `2px solid ${dark ? sp.darkHex : sp.hex}` : '1px solid transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5
                    }}
                  >
                    <TagIcon size={12} />
                    <span>{t.name}</span>
                    <span style={{ opacity: 0.75 }}>{cnt}</span>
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

      {/* 首页 3D 精装笔记本封面书架 */}
      {section === 'home' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-bar">
            <div className="section-title">
              我的笔记本
              <span className="section-sub">立体装帧封面 · 右下角显示篇数</span>
            </div>
          </div>

          <div className="books-scroller">
            <div className="book-slot">
              <button className="book-add-card" onClick={onNewNotebook}>
                <span className="book-add-circle">
                  <Plus size={20} />
                </span>
                <span>新建笔记本</span>
              </button>
            </div>

            {notebooks.map((nb) => {
              const sp = semanticSpec(nb.cover);
              const cnt = activeNotes.filter((n) => n.notebookId === nb.id).length;
              return (
                <div key={nb.id} className="book-slot">
                  <div className="book-3d" onClick={() => onNavigate('notebook', nb.id, '')}>
                    <div className="book-pages-edge" />
                    <div
                      className="book-cover-face"
                      style={{
                        background: `linear-gradient(155deg, ${sp.hex} 0%, ${sp.hex}CC 100%)`
                      }}
                    >
                      <img
                        className="book-cover-img"
                        src={`./motu-assets/images/cover_${nb.cover}-light.webp`}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                      <div className="book-spine-groove" />
                      <button
                        className="book-more-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setBookMenuTarget({ nb, x: r.left, y: r.bottom + 6 });
                        }}
                        title="笔记本操作"
                      >
                        <MoreHorizontal size={14} />
                      </button>
                      <div style={{ marginTop: 14, opacity: 0.9, zIndex: 2 }}>
                        <svg width="64" height="52" viewBox="0 0 80 70" fill="none">
                          <rect x="6" y="25" width="22" height="14" rx="4" fill="rgba(255,255,255,0.28)" stroke="rgba(255,255,255,0.7)" strokeWidth="1.2" />
                          <path d="M28 32 C40 32 40 16 52 16 M28 32 C40 32 40 48 52 48" stroke="rgba(255,255,255,0.8)" strokeWidth="1.8" />
                          <rect x="52" y="10" width="24" height="12" rx="4" fill="rgba(255,255,255,0.24)" />
                          <rect x="52" y="42" width="24" height="12" rx="4" fill="rgba(255,255,255,0.24)" />
                        </svg>
                      </div>
                      <span className="book-count-badge">{cnt} 篇</span>
                    </div>
                  </div>
                  <div className="book-name">{nb.name}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 笔记本内的文件夹列表 */}
      {section === 'notebook' && curFolders.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-bar">
            <div className="section-title">文件夹 ({curFolders.length})</div>
          </div>
          <div className="folders-grid">
            {curFolders.map((f) => {
              const cnt = activeNotes.filter((n) => n.folderId === f.id).length;
              return (
                <div
                  key={f.id}
                  className="folder-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onNavigate('notebook', notebookId, f.id)}
                >
                  <div className="folder-icon-box">
                    <FolderIcon size={20} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {f.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>{cnt} 篇</div>
                  </div>
                  <button
                    className="icon-round-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRenameFolder(f);
                    }}
                    title="重命名文件夹"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    className="icon-round-btn"
                    style={{ width: 28, height: 28, color: 'var(--danger)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFolder(f.id);
                    }}
                    title="删除文件夹"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 笔记列表头与筛选 */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="section-bar">
          <div className="section-title">
            {section === 'home'
              ? '最近编辑'
              : section === 'trash'
                ? '回收站笔记'
                : section === 'search'
                  ? `搜索结果 (${sortedNotes.length})`
                  : `笔记 (${sortedNotes.length})`}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="seg-capsule">
              <button className={kindFilter === 'all' ? 'active' : ''} onClick={() => setKindFilter('all')}>
                全部
              </button>
              <button className={kindFilter === 'doc' ? 'active' : ''} onClick={() => setKindFilter('doc')}>
                混合笔记
              </button>
              <button className={kindFilter === 'study' ? 'active' : ''} onClick={() => setKindFilter('study')}>
                PDF 学习集
              </button>
              <button className={kindFilter === 'map' ? 'active' : ''} onClick={() => setKindFilter('map')}>
                思维导图
              </button>
              <button className={kindFilter === 'ink' ? 'active' : ''} onClick={() => setKindFilter('ink')}>
                手写笔记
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
                <ArrowUpDown size={13} />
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
              <CheckSquare size={13} />
              <span>{selecting ? '取消多选' : '批量管理'}</span>
            </button>

            {section === 'notebook' && (
              <button
                className="chip-action"
                style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
                onClick={() => onNewFolder(notebookId)}
              >
                <FolderPlus size={13} />
                <span>新建文件夹</span>
              </button>
            )}
          </div>
        </div>

        {/* 空状态引导 */}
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
              style={{ width: 120, height: 120, objectFit: 'contain' }}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              {section === 'trash' ? '回收站空空如也' : '这里还没有笔记'}
            </div>
            {section !== 'trash' && (
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button className="pill-btn-soft" onClick={() => onQuickCreate('map')}>
                  <GitBranch size={14} />
                  <span>新建思维导图</span>
                </button>
                <button className="pill-btn-primary" onClick={() => onQuickCreate('ink')}>
                  <Pencil size={14} />
                  <span>新建手写笔记</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="notes-grid">
            {sortedNotes.map((note) => {
              const nb = notebooks.find((x) => x.id === note.notebookId);
              const noteTags = note.tagIds.map((tid) => tags.find((t) => t.id === tid)).filter((t): t is Tag => Boolean(t));
              const isSel = selectedIds.includes(note.id);

              return (
                <div
                  key={note.id}
                  className={`note-card ${isSel ? 'selected' : ''}`}
                  onClick={() => {
                    if (selecting) toggleSelect(note.id);
                    else if (!note.trashed) onOpenNote(note.id);
                  }}
                >
                  <NoteMiniature note={note} dark={dark} />

                  {/* 左上角角标 */}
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
                            <Pin size={12} color="var(--accent)" />
                          </span>
                        )}
                        {note.starred && (
                          <span className="frosted-badge" title="已收藏">
                            <Star size={12} fill="var(--star-gold)" color="var(--star-gold)" />
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* 右上角常驻 ⋯ 菜单钮 */}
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
                      title="笔记操作"
                    >
                      <MoreHorizontal size={15} />
                    </button>
                  )}

                  <div className="note-body">
                    <div className="note-title">{note.title || '未命名'}</div>
                    <div className="note-meta">
                      <span
                        className={`kind-chip ${note.kind}`}
                        style={{ padding: '1px 6px', borderRadius: 999, fontSize: 10.5, fontWeight: 700 }}
                      >
                        {note.kind === 'doc'
                          ? '混合笔记'
                          : note.kind === 'study'
                            ? 'PDF学习集'
                            : note.kind === 'ink'
                              ? '手写'
                              : '导图'}
                      </span>
                      <span>{nb?.name ?? '默认书架'}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(note.updatedAt)}</span>
                    </div>
                    {noteTags.length > 0 && (
                      <div className="tags-line">
                        {noteTags.slice(0, 3).map((t) => {
                          const sp = semanticSpec(t.color);
                          return (
                            <span
                              key={t.id}
                              className="tag-pill"
                              style={{
                                background: dark ? sp.darkSoft : sp.soft,
                                color: dark ? sp.darkHex : sp.hex
                              }}
                            >
                              {t.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 笔记卡片快捷菜单 */}
      {noteMenuTarget && (
        <div
          className="popover-menu"
          style={{ left: noteMenuTarget.x, top: noteMenuTarget.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {noteMenuTarget.note.trashed ? (
            <>
              <button onClick={() => { onRestoreNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <RotateCcw size={14} />
                <span>恢复笔记</span>
              </button>
              <button className="danger" onClick={() => { onPurgeNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <Trash2 size={14} />
                <span>彻底删除</span>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => { onOpenNote(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <GitBranch size={14} />
                <span>打开</span>
              </button>
              <button onClick={() => { onRenameNote(noteMenuTarget.note); setNoteMenuTarget(null); }}>
                <Pencil size={14} />
                <span>重命名</span>
              </button>
              <button onClick={() => { onMoveNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <FolderInput size={14} />
                <span>移动到…</span>
              </button>
              <button onClick={() => { onTagNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <TagIcon size={14} />
                <span>加标签…</span>
              </button>
              <button onClick={() => { onToggleStar(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <Star size={14} />
                <span>{noteMenuTarget.note.starred ? '取消收藏' : '星标收藏'}</span>
              </button>
              <button onClick={() => { onTogglePin(noteMenuTarget.note.id); setNoteMenuTarget(null); }}>
                <Pin size={14} />
                <span>{noteMenuTarget.note.pinned ? '取消置顶' : '置顶'}</span>
              </button>
              <button onClick={() => { handleExportPng(noteMenuTarget.note); setNoteMenuTarget(null); }}>
                <Download size={14} />
                <span>导出 PNG 图片</span>
              </button>
              <button className="danger" onClick={() => { onTrashNotes([noteMenuTarget.note.id]); setNoteMenuTarget(null); }}>
                <Trash2 size={14} />
                <span>移入回收站</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* 笔记本菜单 */}
      {bookMenuTarget && (
        <div
          className="popover-menu"
          style={{ left: Math.min(window.innerWidth - 180, bookMenuTarget.x), top: bookMenuTarget.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => { onEditNotebook(bookMenuTarget.nb); setBookMenuTarget(null); }}>
            <Pencil size={14} />
            <span>名称与封面</span>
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
            <Trash2 size={14} />
            <span>删除笔记本</span>
          </button>
        </div>
      )}

      {/* 底部批量操作浮动条 */}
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

// 给外部调用的随机覆盖色帮助（留备用）
export function nextNotebookCover(count: number): typeof SEMANTIC_COLORS[number]['key'] {
  return SEMANTIC_COLORS[count % SEMANTIC_COLORS.length].key;
}
