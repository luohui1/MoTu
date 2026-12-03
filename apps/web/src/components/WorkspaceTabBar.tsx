import React, { useMemo, useState } from 'react';
import {
  BookOpenText,
  Columns,
  Graph,
  FolderSimple,
  House,
  Notebook as NotebookIcon,
  PencilSimple,
  PenNib,
  Plus,
  X
} from '@phosphor-icons/react';
import { NoteItem, NoteKind } from '../types';

interface WorkspaceTabBarProps {
  notes: NoteItem[];
  openTabIds: string[];
  activeTabId: string | null;
  splitTabId: string | null;
  onSelectDesk: () => void;
  onActivateTab: (noteId: string) => void;
  onCloseTab: (noteId: string) => void;
  onOpenNote: (noteId: string) => void;
  onToggleSplitForNote: (noteId: string) => void;
  onQuickToggleSplit: () => void;
  onCreateBlankNote: (kind: NoteKind) => void;
  onOpenNoteFiles?: () => void;
  onRenameNote?: (noteId: string, nextTitle: string) => void;
}

function renderKindIcon(kind: NoteKind) {
  if (kind === 'map') return <Graph size={13} weight="duotone" style={{ color: '#2563EB', flexShrink: 0 }} />;
  if (kind === 'doc') return <NotebookIcon size={13} weight="duotone" style={{ color: '#0F766E', flexShrink: 0 }} />;
  if (kind === 'study') return <BookOpenText size={13} weight="duotone" style={{ color: '#DC2626', flexShrink: 0 }} />;
  return <PenNib size={13} weight="duotone" style={{ color: '#D97706', flexShrink: 0 }} />;
}

/**
 * 顶部全局多笔记页签栏与双笔记并排分屏切换条：
 *   - 左侧常驻「书案」页签，点击秒回首页目录同时保留已打开笔记页签
 *   - 中部展示多篇已打开笔记页签，支持切换、点击「分屏」置入右侧并排对照、以及关闭页签
 *   - 尾端 `+` 支持一键新建四类笔记或打开其他未打开的已有笔记
 */
export const WorkspaceTabBar: React.FC<WorkspaceTabBarProps> = ({
  notes,
  openTabIds,
  activeTabId,
  splitTabId,
  onSelectDesk,
  onActivateTab,
  onCloseTab,
  onOpenNote,
  onToggleSplitForNote,
  onQuickToggleSplit,
  onCreateBlankNote,
  onOpenNoteFiles,
  onRenameNote
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const commitRename = () => {
    if (renamingId && onRenameNote) {
      onRenameNote(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  };

  const noteById = useMemo(() => {
    const m = new Map<string, NoteItem>();
    for (const n of notes) {
      if (!n.trashed) m.set(n.id, n);
    }
    return m;
  }, [notes]);

  const openNotes = useMemo(
    () => openTabIds.map((id) => noteById.get(id)).filter((n): n is NoteItem => Boolean(n)),
    [openTabIds, noteById]
  );

  const unopenedNotes = useMemo(() => {
    const openedSet = new Set(openTabIds);
    return notes
      .filter((n) => !n.trashed && !openedSet.has(n.id))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notes, openTabIds]);

  const activeNotesCount = useMemo(() => notes.filter((n) => !n.trashed).length, [notes]);

  return (
    <div className="workspace-tabstrip" role="tablist" aria-label="已打开笔记页签栏">
      <button
        type="button"
        role="tab"
        aria-selected={activeTabId === null}
        data-tab-desk
        className={`workspace-desk-tab ${activeTabId === null ? 'active' : ''}`}
        onClick={onSelectDesk}
        title="返回书案整理与检索笔记"
      >
        <House size={14} weight={activeTabId === null ? 'duotone' : 'regular'} />
        <span>书案</span>
      </button>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
        <div className="workspace-tabs-scroll" style={{ flex: '0 1 auto', maxWidth: '100%' }}>
          {openNotes.map((n) => {
            const isActive = n.id === activeTabId;
            const isSplit = Boolean(activeTabId && splitTabId === n.id);
            return (
              <div
                key={n.id}
                role="tab"
                aria-selected={isActive}
                data-tab-id={n.id}
                className={`workspace-tab ${isActive ? 'active' : ''} ${isSplit ? 'split-right' : ''}`}
                onClick={() => {
                  if (renamingId !== n.id) onActivateTab(n.id);
                }}
                onDoubleClick={(e) => {
                  if (!onRenameNote) return;
                  e.stopPropagation();
                  setRenamingId(n.id);
                  setRenameDraft(n.title);
                }}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onCloseTab(n.id);
                  }
                }}
                title={`${n.title || '无标题笔记'}（双击页签可直接改名）`}
              >
                {renderKindIcon(n.kind)}
                {renamingId === n.id ? (
                  <input
                    autoFocus
                    value={renameDraft}
                    placeholder="输入标题…"
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') commitRename();
                      else if (e.key === 'Escape') setRenamingId(null);
                    }}
                    style={{
                      width: 116,
                      height: 21,
                      padding: '0 5px',
                      borderRadius: 6,
                      border: '1px solid var(--accent)',
                      background: 'var(--bg-paper)',
                      color: 'var(--text-primary)',
                      fontSize: 12,
                      fontWeight: 600,
                      outline: 'none'
                    }}
                  />
                ) : (
                  <span className="workspace-tab-title">{n.title || '无标题笔记'}</span>
                )}
                {isActive && renamingId !== n.id && onRenameNote && (
                  <button
                    type="button"
                    className="workspace-tab-act"
                    style={{ opacity: 0.72 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(n.id);
                      setRenameDraft(n.title);
                    }}
                    title="重命名当前笔记"
                  >
                    <PencilSimple size={11} />
                  </button>
                )}
                {isSplit && <span className="workspace-tab-split-badge">副屏</span>}
                {(!isActive || isSplit) && (
                  <button
                    type="button"
                    className="workspace-tab-act"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSplitForNote(n.id);
                    }}
                    title={isSplit ? '取消右侧分屏' : '置入右侧分屏同看'}
                  >
                    <Columns size={12} weight={isSplit ? 'fill' : 'regular'} />
                  </button>
                )}
                <button
                  type="button"
                  className="workspace-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(n.id);
                  }}
                  title="关闭页签"
                >
                  <X size={11} weight="bold" />
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ position: 'relative', flexShrink: 0 }}>
          <button
            type="button"
            data-tab-add
            className={`workspace-tab-add ${addMenuOpen ? 'active' : ''}`}
            onClick={() => setAddMenuOpen((v) => !v)}
            title="新建或从书案打开新页签"
          >
            <Plus size={13} weight="bold" />
          </button>

          {addMenuOpen && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 180 }} onClick={() => setAddMenuOpen(false)} />
              <div className="workspace-tab-popover">
                <div className="workspace-tab-popover-sec">新建页签</div>
                <div className="workspace-tab-new-grid">
                  {(
                    [
                      ['doc', '图文纸页'],
                      ['map', '思维导图'],
                      ['ink', '手写手账'],
                      ['study', 'PDF 学习集']
                    ] as Array<[NoteKind, string]>
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      className="workspace-tab-new-btn"
                      onClick={() => {
                        setAddMenuOpen(false);
                        onCreateBlankNote(kind);
                      }}
                    >
                      {renderKindIcon(kind)}
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {unopenedNotes.length > 0 && (
                  <>
                    <div className="workspace-tab-popover-sec" style={{ marginTop: 8 }}>
                      打开已有笔记
                    </div>
                    <div className="workspace-tab-open-list">
                      {unopenedNotes.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="workspace-tab-open-row"
                          onClick={() => {
                            setAddMenuOpen(false);
                            onOpenNote(n.id);
                          }}
                        >
                          {renderKindIcon(n.kind)}
                          <span>{n.title || '无标题笔记'}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {onOpenNoteFiles && (
        <button type="button" className="workspace-split-btn" onClick={onOpenNoteFiles}>
          <FolderSimple size={14} /><span>文件空间</span>
        </button>
      )}
      {activeTabId !== null && activeNotesCount >= 2 && (
        <button
          type="button"
          data-split-toggle
          className={`workspace-split-btn ${splitTabId ? 'active' : ''}`}
          onClick={onQuickToggleSplit}
          title={splitTabId ? '退出双笔记并排分屏' : '开启双笔记左右分屏同看'}
        >
          <Columns size={14} weight={splitTabId ? 'fill' : 'regular'} />
          <span>{splitTabId ? '退出分屏' : '分屏同看'}</span>
        </button>
      )}
    </div>
  );
};
