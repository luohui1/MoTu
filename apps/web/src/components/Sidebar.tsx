import React, { useState } from 'react';
import {
  BookmarkSimple,
  CaretDown,
  CaretRight,
  Cube,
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
  collectDescendantFolderIds,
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
  onOpenLanding,
  onLogout
}) => {
  const [expandedNbs, setExpandedNbs] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    notebooks.forEach((n) => {
      map[n.id] = true;
    });
    return map;
  });
  const [expandedFlds, setExpandedFlds] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    folders.forEach((f) => {
      map[f.id] = true;
    });
    return map;
  });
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
  const countInFolderTree = (fId: string) => {
    const ids = collectDescendantFolderIds(folders, fId);
    return activeNotes.filter((n) => ids.has(n.folderId)).length;
  };

  const renderFolderBranch = (nbId: string, parentId: string, depth: number): React.ReactNode => {
    const children = folders.filter((f) => f.notebookId === nbId && (f.parentId || '') === parentId);
    if (children.length === 0) return null;

    return children.map((f) => {
      const subKids = folders.filter((x) => x.notebookId === nbId && x.parentId === f.id);
      const isExpanded = expandedFlds[f.id] ?? true;
      const isActive = section === 'notebook' && notebookId === nbId && folderId === f.id;
      const fCount = countInFolderTree(f.id);

      return (
        <div key={f.id}>
          <div
            className={`tree-row sub ${isActive ? 'active' : ''}`}
            style={{ paddingLeft: 14 + depth * 14, cursor: 'pointer' }}
            onClick={() => {
              if (subKids.length > 0) setExpandedFlds((prev) => ({ ...prev, [f.id]: true }));
              onNavigate('notebook', nbId, f.id);
            }}
          >
            <button
              type="button"
              style={{
                width: 14,
                height: 20,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-tertiary)',
                flexShrink: 0
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (subKids.length > 0) {
                  setExpandedFlds((prev) => ({ ...prev, [f.id]: !isExpanded }));
                }
              }}
            >
              {subKids.length > 0 ? isExpanded ? <CaretDown size={11} /> : <CaretRight size={11} /> : null}
            </button>
            {isActive ? <FolderOpen size={14} weight="duotone" style={{ flexShrink: 0 }} /> : <FolderSimple size={14} style={{ flexShrink: 0 }} />}
            <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {f.name}
            </span>
            {fCount > 0 && <span className="count-pill">{fCount}</span>}
            {onNewFolder && (
              <button
                type="button"
                className="icon-round-btn tree-hover-act"
                style={{ width: 20, height: 20, flexShrink: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedFlds((prev) => ({ ...prev, [f.id]: true }));
                  onNewFolder(nbId, f.id);
                }}
                title={`在「${f.name}」下新建子文件夹`}
              >
                <FolderPlus size={12} />
              </button>
            )}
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
        <div className="desk-brand-mark" style={{ width: 32, height: 32, borderRadius: 9 }}>
          墨
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="brand-title" style={{ fontSize: 15.5 }}>
            墨图 MoTu
          </div>
          <div className="brand-sub">笔记 · 导图 · 几何手写</div>
        </div>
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

      {/* 极简核心导航 */}
      <nav className="nav-stack">
        <button
          type="button"
          className={`nav-row ${section === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <House size={16} weight={section === 'home' ? 'duotone' : 'regular'} />
          <span>全部笔记</span>
          <span className="count-pill">{activeNotes.length}</span>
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
      </nav>

      {/* 文集 -> 文件夹 -> 多级子文件夹目录树 */}
      <div className="nb-head">
        <span>文集与目录 ({notebooks.length})</span>
        <button
          type="button"
          className="icon-round-btn"
          style={{ width: 24, height: 24 }}
          onClick={onNewNotebook}
          title="新建文集"
        >
          <Plus size={14} weight="bold" />
        </button>
      </div>

      <div className="nb-tree">
        {notebooks.map((nb) => {
          const topKids = folders.filter((f) => f.notebookId === nb.id && !f.parentId);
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
                  {topKids.length > 0 && (expanded ? <CaretDown size={12} /> : <CaretRight size={12} />)}
                </button>
                <button
                  type="button"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', minWidth: 0 }}
                  onClick={() => {
                    if (topKids.length > 0) setExpandedNbs((prev) => ({ ...prev, [nb.id]: true }));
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
                    className="icon-round-btn tree-hover-act"
                    style={{ width: 22, height: 22, flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedNbs((prev) => ({ ...prev, [nb.id]: true }));
                      onNewFolder(nb.id, '');
                    }}
                    title="在文集下新建文件夹"
                  >
                    <FolderPlus size={12} />
                  </button>
                )}
                {(onEditNotebook || onDeleteNotebook) && (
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

        {/* 标签按需渐进展开 */}
        {tags.length > 0 && onSelectTagFilter && (
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className="nb-head"
              style={{ width: '100%', cursor: 'pointer' }}
              onClick={() => setTagsOpen((v) => !v)}
            >
              <span>标签筛选 ({tags.length})</span>
              {tagsOpen ? <CaretDown size={12} /> : <CaretRight size={12} />}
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
                  管理全部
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

      {currentUser && (
        <div className="sidebar-account-row">
          <div
            className="sidebar-account-avatar"
            style={{ background: currentUser.avatarColor }}
            aria-hidden="true"
          >
            {currentUser.displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className="sidebar-account-meta">
            <span className="sidebar-account-name">{currentUser.displayName}</span>
            <span className="sidebar-account-email">{currentUser.email}</span>
          </div>
          {onLogout && (
            <button
              type="button"
              className="icon-round-btn"
              style={{ width: 26, height: 26, flexShrink: 0 }}
              onClick={onLogout}
              title="退出当前账号"
              aria-label="退出登录"
            >
              <SignOut size={15} />
            </button>
          )}
        </div>
      )}

      <div className="sidebar-footer">
        <button
          type="button"
          className={`foot-btn ${section === 'trash' ? 'active' : ''}`}
          onClick={() => onNavigate('trash')}
        >
          <Trash size={15} />
          <span>废纸篓{trashCount > 0 ? ` (${trashCount})` : ''}</span>
        </button>
        {onOpenLanding && (
          <button
            type="button"
            className="foot-btn"
            onClick={onOpenLanding}
            title="浏览 3D 产品介绍页"
          >
            <Cube size={15} />
            <span>产品页</span>
          </button>
        )}
        <button type="button" className="foot-btn" onClick={onOpenSettings}>
          <GearSix size={15} />
          <span>设置</span>
        </button>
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
