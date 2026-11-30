import React, { useState } from 'react';
import {
  BookmarkSimple,
  CaretDown,
  CaretRight,
  Clock,
  FolderPlus,
  FolderSimple,
  GearSix,
  GraduationCap,
  House,
  Notebook as NotebookIcon,
  Plus,
  SidebarSimple,
  Star,
  Tag as TagIcon,
  Trash
} from '@phosphor-icons/react';
import { Folder, HomeSection, Notebook, NoteItem, semanticSpec, Tag } from '../types';

interface SidebarProps {
  open: boolean;
  section: HomeSection;
  notebookId: string;
  folderId: string;
  tagFilter?: string;
  notebooks: Notebook[];
  folders: Folder[];
  notes: NoteItem[];
  tags: Tag[];
  dueReviewCount: number;
  dark: boolean;
  onToggleSidebar: () => void;
  onNavigate: (section: HomeSection, nbId?: string, fldId?: string) => void;
  onSelectTagFilter?: (tagId: string) => void;
  onNewNotebook: () => void;
  onNewFolder?: (nbId: string) => void;
  onOpenReview: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  section,
  notebookId,
  folderId,
  tagFilter,
  notebooks,
  folders,
  notes,
  tags,
  dueReviewCount,
  dark,
  onToggleSidebar,
  onNavigate,
  onSelectTagFilter,
  onNewNotebook,
  onNewFolder,
  onOpenReview,
  onOpenSettings
}) => {
  const [expandedNbs, setExpandedNbs] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    notebooks.forEach((n) => {
      map[n.id] = true;
    });
    return map;
  });

  const activeNotes = notes.filter((n) => !n.trashed);
  const starredCount = activeNotes.filter((n) => n.starred).length;
  const trashCount = notes.filter((n) => n.trashed).length;

  const countInNotebook = (nbId: string) => activeNotes.filter((n) => n.notebookId === nbId).length;
  const countInFolder = (fId: string) => activeNotes.filter((n) => n.folderId === fId).length;

  return (
    <aside className={`sidebar ${open ? '' : 'collapsed'}`}>
      {/* 品牌头与收起钮 */}
      <div className="brand-row">
        <div className="desk-brand-mark" style={{ width: 34, height: 34, borderRadius: 10 }}>
          墨
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="brand-title" style={{ fontSize: 16 }}>
            墨图 MoTu
          </div>
          <div className="brand-sub">纸砚笔记 · 导图 · 学习集</div>
        </div>
        <button
          type="button"
          className="icon-round-btn"
          style={{ marginLeft: 'auto', width: 30, height: 30 }}
          onClick={onToggleSidebar}
          title="收起侧边栏"
        >
          <SidebarSimple size={17} />
        </button>
      </div>

      {/* 主导航 */}
      <nav className="nav-stack">
        <button
          type="button"
          className={`nav-row ${section === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <House size={16} weight={section === 'home' ? 'duotone' : 'regular'} />
          <span>书案首页</span>
          <span className="count-pill">{activeNotes.length}</span>
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'recent' ? 'active' : ''}`}
          onClick={() => onNavigate('recent')}
        >
          <Clock size={16} weight={section === 'recent' ? 'duotone' : 'regular'} />
          <span>最近使用</span>
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'starred' ? 'active' : ''}`}
          onClick={() => onNavigate('starred')}
        >
          <Star size={16} weight={section === 'starred' ? 'duotone' : 'regular'} />
          <span>星标收藏</span>
          {starredCount > 0 && <span className="count-pill">{starredCount}</span>}
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'tags' ? 'active' : ''}`}
          onClick={() => onNavigate('tags')}
        >
          <BookmarkSimple size={16} weight={section === 'tags' ? 'duotone' : 'regular'} />
          <span>标签管理</span>
          {tags.length > 0 && <span className="count-pill">{tags.length}</span>}
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'templates' ? 'active' : ''}`}
          onClick={() => onNavigate('templates')}
        >
          <NotebookIcon size={16} weight={section === 'templates' ? 'duotone' : 'regular'} />
          <span>纸模与示例库</span>
        </button>
        <button type="button" className="nav-row" onClick={onOpenReview}>
          <GraduationCap size={16} />
          <span>FSRS 闪卡温习</span>
          {dueReviewCount > 0 && <span className="count-pill">{dueReviewCount}</span>}
        </button>
      </nav>

      {/* 笔记本与子文件夹目录树 */}
      <div className="nb-head">
        <span>手边文集 ({notebooks.length})</span>
        <button
          type="button"
          className="icon-round-btn"
          style={{ width: 24, height: 24 }}
          onClick={onNewNotebook}
          title="新建笔记本"
        >
          <Plus size={14} weight="bold" />
        </button>
      </div>

      <div className="nb-tree">
        {notebooks.map((nb) => {
          const kids = folders.filter((f) => f.notebookId === nb.id);
          const expanded = expandedNbs[nb.id] ?? true;
          const isActive = section === 'notebook' && notebookId === nb.id && !folderId;
          const sp = semanticSpec(nb.cover);
          const dotColor = dark ? sp.darkHex : sp.hex;
          const nbCount = countInNotebook(nb.id);

          return (
            <div key={nb.id}>
              <div className={`tree-row ${isActive ? 'active' : ''}`} style={{ cursor: 'pointer' }}>
                <button
                  type="button"
                  style={{
                    width: 16,
                    height: 24,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-tertiary)'
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedNbs((prev) => ({ ...prev, [nb.id]: !expanded }));
                  }}
                >
                  {kids.length > 0 && (expanded ? <CaretDown size={12} /> : <CaretRight size={12} />)}
                </button>
                <button
                  type="button"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', minWidth: 0 }}
                  onClick={() => {
                    if (kids.length > 0) setExpandedNbs((prev) => ({ ...prev, [nb.id]: true }));
                    onNavigate('notebook', nb.id, '');
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: 3, background: dotColor, flexShrink: 0 }} />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nb.name}</span>
                  {nbCount > 0 && <span className="count-pill">{nbCount}</span>}
                </button>
                {onNewFolder && (
                  <button
                    type="button"
                    className="icon-round-btn"
                    style={{ width: 22, height: 22, flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNewFolder(nb.id);
                    }}
                    title="在此笔记本下新建子文件夹"
                  >
                    <FolderPlus size={12} />
                  </button>
                )}
              </div>

              {expanded &&
                kids.map((f) => {
                  const fActive = section === 'notebook' && notebookId === nb.id && folderId === f.id;
                  const fCount = countInFolder(f.id);
                  return (
                    <button
                      type="button"
                      key={f.id}
                      className={`tree-row sub ${fActive ? 'active' : ''}`}
                      onClick={() => onNavigate('notebook', nb.id, f.id)}
                    >
                      <FolderSimple size={14} />
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {f.name}
                      </span>
                      {fCount > 0 && <span className="count-pill">{fCount}</span>}
                    </button>
                  );
                })}
            </div>
          );
        })}

        {tags.length > 0 && onSelectTagFilter && (
          <>
            <div className="nb-head" style={{ marginTop: 12 }}>
              <span>快捷标签</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '2px 8px 8px' }}>
              {tags.slice(0, 8).map((t) => {
                const sp = semanticSpec(t.color);
                const selected = section === 'tags' && tagFilter === t.id;
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => {
                      onSelectTagFilter(selected ? '' : t.id);
                      onNavigate('tags');
                    }}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      background: dark ? sp.darkSoft : sp.soft,
                      color: dark ? sp.darkHex : sp.hex,
                      border: selected ? `1px solid ${dark ? sp.darkHex : sp.hex}` : '1px solid transparent'
                    }}
                  >
                    <TagIcon size={10} />
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 底部：回收站 + 设置 */}
      <div className="sidebar-footer">
        <button
          type="button"
          className={`foot-btn ${section === 'trash' ? 'active' : ''}`}
          onClick={() => onNavigate('trash')}
        >
          <Trash size={15} />
          <span>废纸篓{trashCount > 0 ? ` (${trashCount})` : ''}</span>
        </button>
        <button type="button" className="foot-btn" onClick={onOpenSettings}>
          <GearSix size={15} />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
};
