import React, { useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  Folder as FolderIcon,
  GraduationCap,
  Home,
  LayoutTemplate,
  PanelLeftClose,
  Plus,
  Settings,
  Star,
  Trash2
} from 'lucide-react';
import { Folder, HomeSection, Notebook, NoteItem, semanticSpec, Tag } from '../types';

interface SidebarProps {
  open: boolean;
  section: HomeSection;
  notebookId: string;
  folderId: string;
  notebooks: Notebook[];
  folders: Folder[];
  notes: NoteItem[];
  tags: Tag[];
  dueReviewCount: number;
  dark: boolean;
  onToggleSidebar: () => void;
  onNavigate: (section: HomeSection, nbId?: string, fldId?: string) => void;
  onNewNotebook: () => void;
  onOpenReview: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  section,
  notebookId,
  folderId,
  notebooks,
  folders,
  notes,
  tags,
  dueReviewCount,
  dark,
  onToggleSidebar,
  onNavigate,
  onNewNotebook,
  onOpenReview,
  onOpenSettings
}) => {
  const [expandedNbs, setExpandedNbs] = useState<Record<string, boolean>>({ nb_math: true });

  const activeNotes = notes.filter((n) => !n.trashed);
  const starredCount = activeNotes.filter((n) => n.starred).length;
  const trashCount = notes.filter((n) => n.trashed).length;

  const countInNotebook = (nbId: string) => activeNotes.filter((n) => n.notebookId === nbId).length;
  const countInFolder = (fId: string) => activeNotes.filter((n) => n.folderId === fId).length;

  return (
    <aside className={`sidebar ${open ? '' : 'collapsed'}`}>
      {/* 品牌头与收起钮 */}
      <div className="brand-row">
        <div className="brand-logo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="6" cy="12" r="2.5" fill="#FFFFFF" />
            <path d="M8.5 12 C12 12 12 7 16 7" />
            <path d="M8.5 12 C12 12 12 17 16 17" />
            <circle cx="17.5" cy="7" r="2" fill="#93C5FD" stroke="none" />
            <circle cx="17.5" cy="17" r="2" fill="#86EFAC" stroke="none" />
          </svg>
        </div>
        <div>
          <div className="brand-title">墨图 MoTu</div>
          <div className="brand-sub">块笔记 · 公式 · PDF · 导图</div>
        </div>
        <button
          className="icon-round-btn"
          style={{ marginLeft: 'auto', width: 30, height: 30 }}
          onClick={onToggleSidebar}
          title="收起侧栏"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>

      {/* 主导航 */}
      <nav className="nav-stack">
        <button className={`nav-row ${section === 'home' ? 'active' : ''}`} onClick={() => onNavigate('home')}>
          <Home size={16} />
          <span>书架首页</span>
        </button>
        <button className={`nav-row ${section === 'recent' ? 'active' : ''}`} onClick={() => onNavigate('recent')}>
          <Clock size={16} />
          <span>最近使用</span>
        </button>
        <button className={`nav-row ${section === 'starred' ? 'active' : ''}`} onClick={() => onNavigate('starred')}>
          <Star size={16} />
          <span>星标收藏</span>
          {starredCount > 0 && <span className="count-pill">{starredCount}</span>}
        </button>
        <button className={`nav-row ${section === 'tags' ? 'active' : ''}`} onClick={() => onNavigate('tags')}>
          <Bookmark size={16} />
          <span>标签管理</span>
          {tags.length > 0 && <span className="count-pill">{tags.length}</span>}
        </button>
        <button className={`nav-row ${section === 'templates' ? 'active' : ''}`} onClick={() => onNavigate('templates')}>
          <LayoutTemplate size={16} />
          <span>模板中心</span>
        </button>
        <button className="nav-row" onClick={onOpenReview}>
          <GraduationCap size={16} />
          <span>闪卡复习</span>
          {dueReviewCount > 0 && <span className="count-pill">{dueReviewCount}</span>}
        </button>
      </nav>

      {/* 笔记本目录树 */}
      <div className="nb-head">
        <span>笔记本</span>
        <button className="icon-round-btn" style={{ width: 26, height: 26 }} onClick={onNewNotebook} title="新建笔记本">
          <Plus size={15} />
        </button>
      </div>

      <div className="nb-tree">
        {notebooks.map((nb) => {
          const kids = folders.filter((f) => f.notebookId === nb.id);
          const expanded = Boolean(expandedNbs[nb.id]);
          const isActive = section === 'notebook' && notebookId === nb.id && !folderId;
          const sp = semanticSpec(nb.cover);
          const dotColor = dark ? sp.darkHex : sp.hex;
          const nbCount = countInNotebook(nb.id);

          return (
            <div key={nb.id}>
              <div className={`tree-row ${isActive ? 'active' : ''}`} style={{ cursor: 'pointer' }}>
                <button
                  style={{ width: 16, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedNbs((prev) => ({ ...prev, [nb.id]: !prev[nb.id] }));
                  }}
                >
                  {kids.length > 0 && (expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
                </button>
                <button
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
              </div>

              {expanded &&
                kids.map((f) => {
                  const fActive = section === 'notebook' && notebookId === nb.id && folderId === f.id;
                  const fCount = countInFolder(f.id);
                  return (
                    <button
                      key={f.id}
                      className={`tree-row sub ${fActive ? 'active' : ''}`}
                      onClick={() => onNavigate('notebook', nb.id, f.id)}
                    >
                      <FolderIcon size={14} />
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
                      {fCount > 0 && <span className="count-pill">{fCount}</span>}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </div>

      {/* 底部：回收站 + 设置 */}
      <div className="sidebar-footer">
        <button className={`foot-btn ${section === 'trash' ? 'active' : ''}`} onClick={() => onNavigate('trash')}>
          <Trash2 size={15} />
          <span>回收站{trashCount > 0 ? ` (${trashCount})` : ''}</span>
        </button>
        <button className="foot-btn" onClick={onOpenSettings}>
          <Settings size={15} />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
};
