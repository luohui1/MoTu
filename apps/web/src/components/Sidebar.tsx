import React, { useState } from 'react';
import {
  BookmarkSimple,
  CaretDown,
  CaretRight,
  DotsThree,
  FolderOpen,
  FolderPlus,
  FolderSimple,
  GearSix,
  House,
  PencilSimple,
  Plus,
  SidebarSimple,
  SignOut,
  Star,
  Tag as TagIcon,
  Trash
} from '@phosphor-icons/react';
import { AuthUser } from '../auth/authStore';
import {
  Folder,
  HomeSection,
  Notebook,
  NoteItem,
  semanticSpec,
  Tag
} from '../types';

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
  dueReviewCount?: number;
  dark: boolean;
  currentUser?: AuthUser;
  onToggleSidebar: () => void;
  onNavigate: (section: HomeSection, nbId?: string, fldId?: string) => void;
  onSelectTagFilter?: (tagId: string) => void;
  onNewNotebook: () => void;
  onEditNotebook?: (nb: Notebook) => void;
  onDeleteNotebook?: (nbId: string) => void;
  onNewFolder?: (nbId: string, parentId?: string) => void;
  onRenameFolder?: (f: Folder) => void;
  onDeleteFolder?: (fId: string) => void;
  onOpenReview?: () => void;
  onOpenSettings: () => void;
  onOpenLanding?: () => void;
  onLogout?: () => void;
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
  dark,
  currentUser,
  onToggleSidebar,
  onNavigate,
  onSelectTagFilter,
  onNewNotebook,
  onEditNotebook,
  onDeleteNotebook,
  onNewFolder,
  onRenameFolder,
  onDeleteFolder,
  onOpenSettings,
  onLogout
}) => {
  // 默认按需折叠子目录树，避免首屏展开十几层文件夹造成视觉压迫
  const [expandedNbs, setExpandedNbs] = useState<Record<string, boolean>>({});
  const [expandedFlds, setExpandedFlds] = useState<Record<string, boolean>>({});
  const [tagsOpen, setTagsOpen] = useState(false);
  const [treeMenu, setTreeMenu] = useState<
    | { kind: 'nb'; nb: Notebook; x: number; y: number }
    | { kind: 'fld'; folder: Folder; x: number; y: number }
    | null
  >(null);

  const activeNotes = notes.filter((n) => !n.trashed);
  const starredCount = activeNotes.filter((n) => n.starred).length;
  const trashCount = notes.filter((n) => n.trashed).length;

  const countInNotebook = (nbId: string) => activeNotes.filter((n) => n.notebookId === nbId).length;

  const renderFolderBranch = (nbId: string, parentId: string, depth: number): React.ReactNode => {
    const children = folders.filter((f) => f.notebookId === nbId && (f.parentId || '') === parentId);
    if (children.length === 0) return null;

    return children.map((f) => {
      const subKids = folders.filter((x) => x.notebookId === nbId && x.parentId === f.id);
      const isExpanded = expandedFlds[f.id] ?? false;
      const isActive = section === 'notebook' && notebookId === nbId && folderId === f.id;

      return (
        <div key={f.id}>
          <div
            className={`tree-row sub ${isActive ? 'active' : ''}`}
            style={{ paddingLeft: 18 + depth * 13, cursor: 'pointer' }}
            onClick={() => {
              if (subKids.length > 0) setExpandedFlds((prev) => ({ ...prev, [f.id]: !isExpanded }));
              onNavigate('notebook', nbId, f.id);
            }}
          >
            {subKids.length > 0 ? (
              <span style={{ width: 12, display: 'inline-flex', color: 'var(--text-tertiary)', flexShrink: 0 }}>
                {isExpanded ? <CaretDown size={10} /> : <CaretRight size={10} />}
              </span>
            ) : (
              <span style={{ width: 12, flexShrink: 0 }} />
            )}
            {isActive ? (
              <FolderOpen size={13.5} weight="duotone" style={{ flexShrink: 0 }} />
            ) : (
              <FolderSimple size={13.5} style={{ flexShrink: 0, opacity: 0.72 }} />
            )}
            <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {f.name}
            </span>
            {(onRenameFolder || onDeleteFolder) && (
              <button
                type="button"
                className="icon-round-btn tree-hover-act"
                style={{ width: 20, height: 20, flexShrink: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setTreeMenu({
                    kind: 'fld',
                    folder: f,
                    x: Math.min(window.innerWidth - 180, r.left),
                    y: Math.min(window.innerHeight - 150, r.bottom + 4)
                  });
                }}
                title="目录选项"
              >
                <DotsThree size={13} weight="bold" />
              </button>
            )}
          </div>
          {isExpanded && renderFolderBranch(nbId, f.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside className={`sidebar ${open ? '' : 'collapsed'}`}>
      <div className="brand-row">
        <div className="desk-brand-mark" style={{ width: 28, height: 28, borderRadius: 8, fontSize: 13 }}>
          墨
        </div>
        <span className="brand-title" style={{ fontSize: 15, fontWeight: 700 }}>
          墨图
        </span>
        <button
          type="button"
          className="icon-round-btn"
          style={{ marginLeft: 'auto', width: 28, height: 28 }}
          onClick={onToggleSidebar}
          title="收起侧边栏"
        >
          <SidebarSimple size={16} />
        </button>
      </div>

      {/* 核心导航：全部笔记 · 星标收藏 · 废纸篓 */}
      <nav className="nav-stack">
        <button
          type="button"
          className={`nav-row ${section === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <House size={15.5} weight={section === 'home' ? 'duotone' : 'regular'} />
          <span>全部笔记</span>
          <span className="sidebar-muted-num">{activeNotes.length}</span>
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'starred' ? 'active' : ''}`}
          onClick={() => onNavigate('starred')}
        >
          <Star size={15.5} weight={section === 'starred' ? 'duotone' : 'regular'} />
          <span>星标收藏</span>
          {starredCount > 0 && <span className="sidebar-muted-num">{starredCount}</span>}
        </button>
        <button
          type="button"
          className={`nav-row ${section === 'trash' ? 'active' : ''}`}
          onClick={() => onNavigate('trash')}
        >
          <Trash size={15.5} weight={section === 'trash' ? 'duotone' : 'regular'} />
          <span>废纸篓</span>
          {trashCount > 0 && <span className="sidebar-muted-num">{trashCount}</span>}
        </button>
      </nav>

      {/* 文集列表（默认静谧折叠，点击按需展开下属文件夹） */}
      <div className="nb-head">
        <span>文集</span>
        <button
          type="button"
          className="icon-round-btn"
          style={{ width: 24, height: 24 }}
          onClick={onNewNotebook}
          title="新建文集"
        >
          <Plus size={13.5} weight="bold" />
        </button>
      </div>

      <div className="nb-tree">
        {notebooks.map((nb) => {
          const topKids = folders.filter((f) => f.notebookId === nb.id && !f.parentId);
          const expanded = expandedNbs[nb.id] ?? (section === 'notebook' && notebookId === nb.id);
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
                    width: 14,
                    height: 22,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-tertiary)',
                    flexShrink: 0
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (topKids.length > 0) {
                      setExpandedNbs((prev) => ({ ...prev, [nb.id]: !expanded }));
                    }
                  }}
                >
                  {topKids.length > 0 && (expanded ? <CaretDown size={11} /> : <CaretRight size={11} />)}
                </button>
                <button
                  type="button"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', minWidth: 0 }}
                  onClick={() => {
                    if (topKids.length > 0) {
                      setExpandedNbs((prev) => ({ ...prev, [nb.id]: isActive ? !expanded : true }));
                    }
                    onNavigate('notebook', nb.id, '');
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                  <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {nb.name}
                  </span>
                  {nbCount > 0 && <span className="sidebar-muted-num">{nbCount}</span>}
                </button>
                {(onEditNotebook || onDeleteNotebook || onNewFolder) && (
                  <button
                    type="button"
                    className="icon-round-btn tree-hover-act"
                    style={{ width: 22, height: 22, flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setTreeMenu({
                        kind: 'nb',
                        nb,
                        x: Math.min(window.innerWidth - 180, r.left),
                        y: Math.min(window.innerHeight - 150, r.bottom + 4)
                      });
                    }}
                    title="文集选项"
                  >
                    <DotsThree size={14} weight="bold" />
                  </button>
                )}
              </div>

              {expanded && renderFolderBranch(nb.id, '', 0)}
            </div>
          );
        })}

        {/* 标签按需折叠 */}
        {tags.length > 0 && onSelectTagFilter && (
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="nb-head"
              style={{ width: '100%', cursor: 'pointer' }}
              onClick={() => setTagsOpen((v) => !v)}
            >
              <span>标签</span>
              {tagsOpen ? <CaretDown size={11} /> : <CaretRight size={11} />}
            </button>
            {tagsOpen && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '2px 8px 8px' }}>
                <button
                  type="button"
                  onClick={() => onNavigate('tags')}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'var(--bg-pill)',
                    color: 'var(--text-secondary)'
                  }}
                >
                  <BookmarkSimple size={10} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                  管理
                </button>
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
            )}
          </div>
        )}
      </div>

      {/* 底部合二为一的清爽账户与设置栏 */}
      <div className="sidebar-bottom-bar">
        {currentUser ? (
          <>
            <div
              className="sidebar-account-avatar"
              style={{ background: currentUser.avatarColor, width: 26, height: 26, borderRadius: 8, fontSize: 12 }}
              aria-hidden="true"
            >
              {currentUser.displayName.slice(0, 1).toUpperCase()}
            </div>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {currentUser.displayName}
            </span>
          </>
        ) : (
          <span style={{ flex: 1 }} />
        )}
        <button
          type="button"
          className="icon-round-btn"
          style={{ width: 28, height: 28, flexShrink: 0 }}
          onClick={onOpenSettings}
          title="设置与数据备份"
          aria-label="设置"
        >
          <GearSix size={15.5} />
        </button>
        {onLogout && (
          <button
            type="button"
            className="icon-round-btn"
            style={{ width: 28, height: 28, flexShrink: 0 }}
            onClick={onLogout}
            title="退出当前账号"
            aria-label="退出登录"
          >
            <SignOut size={15} />
          </button>
        )}
      </div>

      {treeMenu && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 140 }} onClick={() => setTreeMenu(null)} />
          <div
            className="popover-menu"
            style={{ position: 'fixed', left: treeMenu.x, top: treeMenu.y, zIndex: 150 }}
            onClick={(e) => e.stopPropagation()}
          >
            {treeMenu.kind === 'nb' ? (
              <>
                {onNewFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedNbs((prev) => ({ ...prev, [treeMenu.nb.id]: true }));
                      onNewFolder(treeMenu.nb.id, '');
                      setTreeMenu(null);
                    }}
                  >
                    <FolderPlus size={14} />
                    <span>新建文件夹</span>
                  </button>
                )}
                {onEditNotebook && (
                  <button
                    type="button"
                    onClick={() => {
                      onEditNotebook(treeMenu.nb);
                      setTreeMenu(null);
                    }}
                  >
                    <PencilSimple size={14} />
                    <span>重命名与配色</span>
                  </button>
                )}
                {onDeleteNotebook && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      onDeleteNotebook(treeMenu.nb.id);
                      setTreeMenu(null);
                    }}
                  >
                    <Trash size={14} />
                    <span>删除文集</span>
                  </button>
                )}
              </>
            ) : (
              <>
                {onNewFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedFlds((prev) => ({ ...prev, [treeMenu.folder.id]: true }));
                      onNewFolder(treeMenu.folder.notebookId, treeMenu.folder.id);
                      setTreeMenu(null);
                    }}
                  >
                    <FolderPlus size={14} />
                    <span>新建子文件夹</span>
                  </button>
                )}
                {onRenameFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      onRenameFolder(treeMenu.folder);
                      setTreeMenu(null);
                    }}
                  >
                    <PencilSimple size={14} />
                    <span>重命名文件夹</span>
                  </button>
                )}
                {onDeleteFolder && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      onDeleteFolder(treeMenu.folder.id);
                      setTreeMenu(null);
                    }}
                  >
                    <Trash size={14} />
                    <span>删除文件夹</span>
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
