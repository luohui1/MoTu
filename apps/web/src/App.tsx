import React, { useEffect, useState } from 'react';
import {
  Clock,
  GitBranch,
  Home,
  LayoutTemplate,
  Moon,
  PanelLeftOpen,
  Pencil,
  Search,
  Settings,
  Star,
  Sun
} from 'lucide-react';
import {
  Appearance,
  Folder,
  HomeSection,
  Notebook,
  NoteItem,
  NoteKind,
  PaperCatalogItem,
  SemanticColor,
  SortMode,
  TemplateCatalogItem,
  ThemeCatalogItem,
  WorkspaceData
} from './types';
import {
  downloadJson,
  loadAssetCatalogs,
  loadWorkspace,
  loadWorkspaceSync,
  saveWorkspace,
  uid
} from './store/storage';
import { buildMapFromTemplate, createSeedWorkspace } from './store/seed';
import { autoLayoutNodes } from './mindmap/layout';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { TemplatesView } from './components/TemplatesView';
import { MindMapEditor } from './mindmap/MindMapEditor';
import { InkNoteEditor } from './ink/InkNoteEditor';
import {
  MoveNotesModal,
  NotebookDialog,
  SettingsModal,
  TagPickerModal,
  TextPromptDialog
} from './components/Modals';

export const App: React.FC = () => {
  const [ws, setWs] = useState<WorkspaceData>(() => loadWorkspaceSync());
  const [themes, setThemes] = useState<ThemeCatalogItem[]>([]);
  const [templates, setTemplates] = useState<TemplateCatalogItem[]>([]);
  const [papers, setPapers] = useState<PaperCatalogItem[]>([]);

  const [section, setSection] = useState<HomeSection>('home');
  const [notebookId, setNotebookId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [openedId, setOpenedId] = useState<string | null>(() => {
    const qNote = new URLSearchParams(window.location.search).get('note');
    return qNote || null;
  });
  const [toast, setToast] = useState('');

  // 对话框状态
  const [nbDialog, setNbDialog] = useState<{ open: boolean; edit?: Notebook }>({ open: false });
  const [folderDialog, setFolderDialog] = useState<{ open: boolean; nbId: string; edit?: Folder }>({ open: false, nbId: '' });
  const [renameNoteTarget, setRenameNoteTarget] = useState<NoteItem | null>(null);
  const [moveTargetIds, setMoveTargetIds] = useState<string[] | null>(null);
  const [tagTargetIds, setTagTargetIds] = useState<string[] | null>(null);
  const [newTagModal, setNewTagModal] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const dirtyRef = React.useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', ws.prefs.appearance);
    loadWorkspace().then((data) => {
      if (dirtyRef.current) return;
      setWs(data);
      document.documentElement.setAttribute('data-theme', data.prefs.appearance);
      const qNote = new URLSearchParams(window.location.search).get('note');
      if (qNote && data.notes.some((n) => n.id === qNote && !n.trashed)) {
        setOpenedId(qNote);
      }
    });
    loadAssetCatalogs().then((cat) => {
      setThemes(cat.themes);
      setTemplates(cat.templates);
      setPapers(cat.papers);
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2400);
  };

  const commitWs = (updater: (prev: WorkspaceData) => WorkspaceData) => {
    dirtyRef.current = true;
    setWs((prev) => {
      const next = updater(prev);
      saveWorkspace(next);
      return next;
    });
  };

  const dark = ws.prefs.appearance === 'dark';
  const openedNote = openedId ? ws.notes.find((n) => n.id === openedId) : undefined;

  const setAppearance = (next: Appearance) => {
    document.documentElement.setAttribute('data-theme', next);
    commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, appearance: next } }));
  };

  // 一步直建：导图默认生成空白根卡片，零默认“新卡片”字样
  const createBlankNote = (kind: NoteKind, customPaper?: string) => {
    const targetNb = section === 'notebook' && notebookId ? notebookId : ws.notebooks[0]?.id ?? '';
    const targetFld = section === 'notebook' ? folderId : '';
    const now = Date.now();
    const id = uid('note');
    const paperId = customPaper || 'ruled-7mm';
    const note: NoteItem = {
      id,
      kind,
      title: kind === 'ink' ? '手写笔记' : '',
      notebookId: targetNb,
      folderId: targetFld,
      tagIds: [],
      starred: false,
      pinned: false,
      trashed: false,
      themeId: dark ? 'dark-night' : 'default-fresh',
      paperId,
      createdAt: now,
      updatedAt: now,
      mapDoc:
        kind === 'map'
          ? {
              nodes: [{ id: 'root', parentId: null, title: '', x: 180, y: 240, color: 'sky' }],
              relations: [],
              frames: [],
              strokes: []
            }
          : undefined,
      inkDoc: kind === 'ink' ? { pages: [{ id: uid('pg'), paperId, strokes: [] }] } : undefined
    };
    commitWs((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setOpenedId(id);
  };

  const createFromTemplate = (tpl: TemplateCatalogItem) => {
    const now = Date.now();
    const id = uid('note');
    const nodes = autoLayoutNodes(buildMapFromTemplate(tpl.root));
    const note: NoteItem = {
      id,
      kind: 'map',
      title: tpl.name,
      notebookId: ws.notebooks[0]?.id ?? '',
      folderId: '',
      tagIds: [],
      starred: false,
      pinned: false,
      trashed: false,
      themeId: dark ? 'dark-night' : 'default-fresh',
      paperId: 'ruled-7mm',
      createdAt: now,
      updatedAt: now,
      mapDoc: { nodes, relations: [], frames: [], strokes: [] }
    };
    commitWs((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setOpenedId(id);
  };

  if (openedNote) {
    if (openedNote.kind === 'ink') {
      return (
        <InkNoteEditor
          note={openedNote}
          papers={papers}
          dark={dark}
          onBack={() => setOpenedId(null)}
          onUpdateNote={(patch) =>
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === openedNote.id ? { ...n, ...patch } : n))
            }))
          }
        />
      );
    }
    return (
      <MindMapEditor
        note={openedNote}
        themes={themes}
        dark={dark}
        onBack={() => setOpenedId(null)}
        onUpdateNote={(patch) =>
          commitWs((prev) => ({
            ...prev,
            notes: prev.notes.map((n) => (n.id === openedNote.id ? { ...n, ...patch } : n))
          }))
        }
      />
    );
  }

  const pageHeading = (() => {
    switch (section) {
      case 'recent':
        return '最近使用';
      case 'starred':
        return '星标收藏';
      case 'tags':
        return '标签管理';
      case 'templates':
        return '模板中心';
      case 'search':
        return '搜索笔记';
      case 'trash':
        return '回收站';
      case 'notebook': {
        const nb = ws.notebooks.find((n) => n.id === notebookId);
        const fld = folderId ? ws.folders.find((f) => f.id === folderId) : undefined;
        return fld ? `${nb?.name ?? ''} / ${fld.name}` : nb?.name ?? '笔记本';
      }
      default:
        return '书架首页';
    }
  })();

  const activeNoteCount = ws.notes.filter((n) => !n.trashed).length;

  return (
    <div className="app-shell">
      <Sidebar
        open={ws.prefs.sidebarOpen}
        section={section}
        notebookId={notebookId}
        folderId={folderId}
        notebooks={ws.notebooks}
        folders={ws.folders}
        notes={ws.notes}
        tags={ws.tags}
        dark={dark}
        onToggleSidebar={() =>
          commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sidebarOpen: !prev.prefs.sidebarOpen } }))
        }
        onNavigate={(sec, nbId = '', fldId = '') => {
          setSection(sec);
          setNotebookId(nbId);
          setFolderId(fldId);
        }}
        onNewNotebook={() => setNbDialog({ open: true })}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="main-pane">
        {/* 主工作区顶栏 */}
        <header className="home-topbar">
          {!ws.prefs.sidebarOpen && (
            <button
              className="icon-round-btn"
              onClick={() => commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sidebarOpen: true } }))}
              title="展开侧栏"
            >
              <PanelLeftOpen size={18} />
            </button>
          )}
          <span className="home-title">{pageHeading}</span>
          <span className="pill-badge">{activeNoteCount} 篇</span>
          <div style={{ flex: 1 }} />

          {section !== 'search' && (
            <button className="search-trigger" onClick={() => setSection('search')}>
              <Search size={15} />
              <span>搜索笔记或导图卡片…</span>
            </button>
          )}

          <button className="pill-btn-soft" onClick={() => createBlankNote('map')}>
            <GitBranch size={15} />
            <span>+ 导图</span>
          </button>

          <button className="pill-btn-primary" onClick={() => createBlankNote('ink')}>
            <Pencil size={15} />
            <span>+ 手写</span>
          </button>

          <button
            className="icon-round-btn"
            onClick={() => setAppearance(dark ? 'light' : 'dark')}
            title={dark ? '切换到素宣浅色' : '切换到松烟深色'}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            className="icon-round-btn"
            onClick={() => setSettingsOpen(true)}
            title="外观与数据备份设置"
          >
            <Settings size={17} />
          </button>
        </header>

        {section === 'templates' ? (
          <TemplatesView
            templates={templates}
            papers={papers}
            dark={dark}
            onUseTemplate={createFromTemplate}
            onUsePaper={(p) => createBlankNote('ink', p.id)}
          />
        ) : (
          <HomeView
            section={section}
            notebookId={notebookId}
            folderId={folderId}
            tagFilter={tagFilter}
            notebooks={ws.notebooks}
            folders={ws.folders}
            tags={ws.tags}
            notes={ws.notes}
            themes={themes}
            sortMode={ws.prefs.sortMode}
            dark={dark}
            onSelectTagFilter={setTagFilter}
            onNavigate={(sec, nbId = '', fldId = '') => {
              setSection(sec);
              setNotebookId(nbId);
              setFolderId(fldId);
            }}
            onOpenNote={(id) => setOpenedId(id)}
            onNewNotebook={() => setNbDialog({ open: true })}
            onEditNotebook={(nb) => setNbDialog({ open: true, edit: nb })}
            onDeleteNotebook={(nbId) => {
              commitWs((prev) => ({
                ...prev,
                notebooks: prev.notebooks.filter((n) => n.id !== nbId),
                folders: prev.folders.filter((f) => f.notebookId !== nbId),
                notes: prev.notes.map((n) => (n.notebookId === nbId ? { ...n, notebookId: '', folderId: '' } : n))
              }));
              if (notebookId === nbId) {
                setSection('home');
                setNotebookId('');
              }
              showToast('已删除笔记本');
            }}
            onNewFolder={(nbId) => setFolderDialog({ open: true, nbId })}
            onRenameFolder={(f) => setFolderDialog({ open: true, nbId: f.notebookId, edit: f })}
            onDeleteFolder={(fId) => {
              commitWs((prev) => ({
                ...prev,
                folders: prev.folders.filter((f) => f.id !== fId),
                notes: prev.notes.map((n) => (n.folderId === fId ? { ...n, folderId: '' } : n))
              }));
            }}
            onRenameNote={(note) => setRenameNoteTarget(note)}
            onMoveNotes={(ids) => setMoveTargetIds(ids)}
            onTagNotes={(ids) => setTagTargetIds(ids)}
            onToggleStar={(id) =>
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === id ? { ...n, starred: !n.starred } : n))
              }))
            }
            onTogglePin={(id) =>
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
              }))
            }
            onTrashNotes={(ids) => {
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (ids.includes(n.id) ? { ...n, trashed: true } : n))
              }));
              showToast(`已将 ${ids.length} 篇移入回收站`);
            }}
            onRestoreNotes={(ids) => {
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (ids.includes(n.id) ? { ...n, trashed: false } : n))
              }));
              showToast(`已恢复 ${ids.length} 篇笔记`);
            }}
            onPurgeNotes={(ids) => {
              commitWs((prev) => ({ ...prev, notes: prev.notes.filter((n) => !ids.includes(n.id)) }));
              showToast('已彻底删除');
            }}
            onSetSort={(sortMode: SortMode) =>
              commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sortMode } }))
            }
            onNewTag={() => setNewTagModal(true)}
            onDeleteTag={(tId) =>
              commitWs((prev) => ({
                ...prev,
                tags: prev.tags.filter((t) => t.id !== tId),
                notes: prev.notes.map((n) => ({ ...n, tagIds: n.tagIds.filter((x) => x !== tId) }))
              }))
            }
            onQuickCreate={(kind) => createBlankNote(kind)}
          />
        )}

        {/* 手机竖屏底部四 Tab 导航 */}
        <nav className="mobile-bottom-tabs">
          <button className={section === 'home' ? 'active' : ''} onClick={() => setSection('home')}>
            <Home size={18} />
            <span>首页</span>
          </button>
          <button className={section === 'recent' ? 'active' : ''} onClick={() => setSection('recent')}>
            <Clock size={18} />
            <span>最近</span>
          </button>
          <button className={section === 'starred' ? 'active' : ''} onClick={() => setSection('starred')}>
            <Star size={18} />
            <span>收藏</span>
          </button>
          <button className={section === 'templates' ? 'active' : ''} onClick={() => setSection('templates')}>
            <LayoutTemplate size={18} />
            <span>模板</span>
          </button>
        </nav>
      </main>

      {/* 对话框集合 */}
      {nbDialog.open && (
        <NotebookDialog
          initial={nbDialog.edit}
          onConfirm={(name, cover) => {
            if (nbDialog.edit) {
              const targetId = nbDialog.edit.id;
              commitWs((prev) => ({
                ...prev,
                notebooks: prev.notebooks.map((n) => (n.id === targetId ? { ...n, name, cover } : n))
              }));
            } else {
              const nb: Notebook = { id: uid('nb'), name, cover, createdAt: Date.now() };
              commitWs((prev) => ({ ...prev, notebooks: [...prev.notebooks, nb] }));
            }
            setNbDialog({ open: false });
          }}
          onClose={() => setNbDialog({ open: false })}
        />
      )}

      {folderDialog.open && (
        <TextPromptDialog
          title={folderDialog.edit ? '重命名文件夹' : '新建文件夹'}
          placeholder="输入文件夹名称"
          initialValue={folderDialog.edit?.name}
          onConfirm={(name) => {
            if (folderDialog.edit) {
              const fId = folderDialog.edit.id;
              commitWs((prev) => ({
                ...prev,
                folders: prev.folders.map((f) => (f.id === fId ? { ...f, name } : f))
              }));
            } else {
              const fld: Folder = { id: uid('fld'), notebookId: folderDialog.nbId, parentId: '', name };
              commitWs((prev) => ({ ...prev, folders: [...prev.folders, fld] }));
            }
            setFolderDialog({ open: false, nbId: '' });
          }}
          onClose={() => setFolderDialog({ open: false, nbId: '' })}
        />
      )}

      {renameNoteTarget && (
        <TextPromptDialog
          title="重命名笔记"
          placeholder="输入笔记标题"
          initialValue={renameNoteTarget.title}
          onConfirm={(title) => {
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === renameNoteTarget.id ? { ...n, title, updatedAt: Date.now() } : n))
            }));
            setRenameNoteTarget(null);
          }}
          onClose={() => setRenameNoteTarget(null)}
        />
      )}

      {newTagModal && (
        <TextPromptDialog
          title="新建标签"
          placeholder="例如：期末重点 / 论文拆解"
          onConfirm={(name) => {
            const color: SemanticColor = ['sky', 'mint', 'amber', 'rose', 'violet', 'teal'][ws.tags.length % 6] as SemanticColor;
            commitWs((prev) => ({ ...prev, tags: [...prev.tags, { id: uid('tag'), name, color }] }));
            setNewTagModal(false);
          }}
          onClose={() => setNewTagModal(false)}
        />
      )}

      {moveTargetIds && (
        <MoveNotesModal
          notebooks={ws.notebooks}
          folders={ws.folders}
          onMove={(nbId, fldId) => {
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (moveTargetIds.includes(n.id) ? { ...n, notebookId: nbId, folderId: fldId } : n))
            }));
            setMoveTargetIds(null);
            showToast('已移动笔记');
          }}
          onClose={() => setMoveTargetIds(null)}
        />
      )}

      {tagTargetIds && (
        <TagPickerModal
          tags={ws.tags}
          noteIds={tagTargetIds}
          notes={ws.notes}
          dark={dark}
          onToggleTag={(nIds, tId) => {
            commitWs((prev) => {
              const hasAll = nIds.every((nid) => prev.notes.find((n) => n.id === nid)?.tagIds.includes(tId));
              return {
                ...prev,
                notes: prev.notes.map((n) => {
                  if (!nIds.includes(n.id)) return n;
                  const nextTags = hasAll ? n.tagIds.filter((x) => x !== tId) : Array.from(new Set([...n.tagIds, tId]));
                  return { ...n, tagIds: nextTags };
                })
              };
            });
          }}
          onCreateTag={(name, color) =>
            commitWs((prev) => ({ ...prev, tags: [...prev.tags, { id: uid('tag'), name, color }] }))
          }
          onClose={() => setTagTargetIds(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          appearance={ws.prefs.appearance}
          onToggleAppearance={setAppearance}
          onExportBackup={() => {
            downloadJson(`motu-backup-${new Date().toISOString().slice(0, 10)}.json`, ws);
            showToast('已导出 JSON 备份');
          }}
          onImportBackup={(text) => {
            try {
              const parsed = JSON.parse(text) as WorkspaceData;
              if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.notebooks)) {
                showToast('备份格式无效');
                return;
              }
              commitWs(() => parsed);
              setSettingsOpen(false);
              showToast('已成功从备份恢复');
            } catch {
              showToast('JSON 解析失败');
            }
          }}
          onResetDemo={() => {
            const fresh = createSeedWorkspace();
            commitWs(() => fresh);
            setSection('home');
            setSettingsOpen(false);
            showToast('已重置示例书架');
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            padding: '8px 16px',
            borderRadius: 999,
            background: 'rgba(23, 25, 30, 0.88)',
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 500,
            zIndex: 1200,
            boxShadow: 'var(--shadow-float)'
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
};
