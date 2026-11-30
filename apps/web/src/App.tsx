import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpenText,
  CaretRight,
  GearSix,
  GraduationCap,
  Graph,
  MagnifyingGlass,
  Notebook as NotebookIcon,
  PenNib,
  Plus,
  SidebarSimple,
  X
} from '@phosphor-icons/react';
import {
  Appearance,
  BrushSettings,
  buildFolderBreadcrumb,
  collectDescendantFolderIds,
  Folder,
  HomeSection,
  Notebook,
  NoteItem,
  NoteKind,
  PaperCatalogItem,
  ReviewCardState,
  SemanticColor,
  ShapeCatalogItem,
  SortMode,
  SymbolGroup,
  ThemeCatalogItem,
  WorkspaceData
} from './types';
import {
  downloadJson,
  downloadText,
  loadAssetCatalogs,
  loadWorkspace,
  loadWorkspaceSync,
  saveWorkspace,
  uid
} from './store/storage';
import { createSeedWorkspace } from './store/seed';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { MindMapEditor } from './mindmap/MindMapEditor';
import { InkNoteEditor } from './ink/InkNoteEditor';
import { NoteBlockEditor } from './doc/NoteBlockEditor';
import { StudySetWorkspace } from './study/StudySetWorkspace';
import { FormulaStudioModal } from './formula/FormulaStudioModal';
import { ReviewModal } from './review/ReviewModal';
import { MediaInsertModal, MediaInsertResult, MediaModalMode } from './components/MediaInsertModal';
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
  const [papers, setPapers] = useState<PaperCatalogItem[]>([]);
  const [symbolGroups, setSymbolGroups] = useState<SymbolGroup[]>([]);
  const [shapesCatalog, setShapesCatalog] = useState<ShapeCatalogItem[]>([]);

  const [section, setSection] = useState<HomeSection>('home');
  const [notebookId, setNotebookId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openedId, setOpenedId] = useState<string | null>(() => {
    const qNote = new URLSearchParams(window.location.search).get('note');
    return qNote || null;
  });
  const [initialPenOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('penopen') === '1'
  );
  const [brushSettings, setBrushSettings] = useState<BrushSettings>(() => {
    const initialWs = loadWorkspaceSync();
    const isDark = initialWs.prefs.appearance === 'dark';
    const params = new URLSearchParams(window.location.search);
    const qNote = params.get('note');
    const qPenOpen = params.get('penopen') === '1';
    const targetKind = qNote ? initialWs.notes.find((n) => n.id === qNote)?.kind : undefined;
    return {
      tool: targetKind === 'ink' || qPenOpen ? 'fountain' : 'hand',
      lastPen: 'fountain',
      color: isDark ? '#F3F4F6' : '#1C1B19',
      size: 3.5,
      thinning: 0.62,
      streamline: 0.52,
      opacity: 1
    };
  });

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [toast, setToast] = useState('');

  // 对话框与全局工坊模态状态
  const [nbDialog, setNbDialog] = useState<{ open: boolean; edit?: Notebook }>({ open: false });
  const [folderDialog, setFolderDialog] = useState<{ open: boolean; nbId: string; parentId?: string; edit?: Folder }>({
    open: false,
    nbId: ''
  });
  const [renameNoteTarget, setRenameNoteTarget] = useState<NoteItem | null>(null);
  const [moveTargetIds, setMoveTargetIds] = useState<string[] | null>(null);
  const [tagTargetIds, setTagTargetIds] = useState<string[] | null>(null);
  const [newTagModal, setNewTagModal] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reviewModal, setReviewModal] = useState<{ open: boolean; scopeNoteId?: string | null }>({ open: false });
  const [formulaModal, setFormulaModal] = useState<{
    open: boolean;
    initialLatex: string;
    initialTab: 'symbols' | 'handwrite';
    inlineTargetLabel?: string;
    onApply: (latex: string) => void;
    onConfirmFloating?: (latex: string) => void;
  }>({
    open: false,
    initialLatex: '',
    initialTab: 'handwrite',
    onApply: () => {}
  });
  const [mediaModal, setMediaModal] = useState<{
    open: boolean;
    mode: MediaModalMode;
    title?: string;
    onApply: (res: MediaInsertResult) => void;
  }>({
    open: false,
    mode: 'any',
    onApply: () => {}
  });

  const dirtyRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    const params = new URLSearchParams(window.location.search);
    if (params.get('modal') === 'formula') {
      setFormulaModal({
        open: true,
        initialLatex: 'e^{i\\pi}+1=0',
        initialTab: 'handwrite',
        onApply: () => {}
      });
    }
    loadWorkspace().then((data) => {
      if (dirtyRef.current) return;
      setWs(data);
      document.documentElement.setAttribute('data-theme', 'light');
      const qNote = params.get('note');
      if (qNote && data.notes.some((n) => n.id === qNote && !n.trashed)) {
        setOpenedId(qNote);
      }
    });
    loadAssetCatalogs().then((cat) => {
      setThemes(cat.themes);
      setPapers(cat.papers);
      setSymbolGroups(cat.symbols);
      setShapesCatalog(cat.shapes);
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2500);
  };

  const commitWs = (updater: (prev: WorkspaceData) => WorkspaceData) => {
    dirtyRef.current = true;
    setWs((prev) => {
      const next = updater(prev);
      saveWorkspace(next);
      return next;
    });
  };

  const dark = false;
  const openedNote = openedId ? ws.notes.find((n) => n.id === openedId) : undefined;

  useEffect(() => {
    if (openedNote?.kind === 'ink') {
      setBrushSettings((prev) => (prev.tool === 'hand' ? { ...prev, tool: prev.lastPen } : prev));
    }
  }, [openedNote?.id, openedNote?.kind]);

  const dueReviewCount = useMemo(() => {
    const now = Date.now();
    let count = 0;
    for (const n of ws.notes) {
      if (n.trashed || !n.mapDoc) continue;
      for (const node of n.mapDoc.nodes) {
        if ((node.flashcard || node.formula) && (!node.review || node.review.dueAt <= now)) {
          count += 1;
        }
      }
    }
    return count;
  }, [ws.notes]);

  const setAppearance = (_next: Appearance) => {
    document.documentElement.setAttribute('data-theme', 'light');
    commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, appearance: 'light' } }));
  };

  const openFormulaStudio = (opts: {
    initialLatex: string;
    initialTab?: 'symbols' | 'handwrite';
    inlineTargetLabel?: string;
    onApply: (latex: string) => void;
    onConfirmFloating?: (latex: string) => void;
  }) => {
    setFormulaModal({
      open: true,
      initialLatex: opts.initialLatex,
      initialTab: opts.initialTab ?? 'handwrite',
      inlineTargetLabel: opts.inlineTargetLabel,
      onApply: opts.onApply,
      onConfirmFloating: opts.onConfirmFloating
    });
  };

  const openMediaModal = (opts: {
    mode: MediaModalMode;
    title?: string;
    onApply: (res: MediaInsertResult) => void;
  }) => {
    setMediaModal({
      open: true,
      mode: opts.mode,
      title: opts.title,
      onApply: opts.onApply
    });
  };

  // 一步直建四类笔记：导图继续坚持新建零默认字样空白卡片
  const createBlankNote = (kind: NoteKind, customPaper?: string) => {
    setCreateMenuOpen(false);
    const targetNb = section === 'notebook' && notebookId ? notebookId : ws.notebooks[0]?.id ?? '';
    const targetFld = section === 'notebook' ? folderId : '';
    const now = Date.now();
    const id = uid('note');
    const paperId = customPaper || 'ruled-7mm';
    const defaultTitle =
      kind === 'ink'
        ? '手写手账'
        : kind === 'doc'
          ? '新建混合笔记'
          : kind === 'study'
            ? 'PDF 学习集'
            : '';

    const note: NoteItem = {
      id,
      kind,
      title: defaultTitle,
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
      docDoc:
        kind === 'doc'
          ? {
              blocks: [
                { id: uid('blk'), type: 'heading', level: 1, text: '未命名笔记' },
                { id: uid('blk'), type: 'paragraph', text: '输入正文或键入 `/ ` 或点右上「插入组件」加入公式、视频、图片、图形或双栏对比...' }
              ]
            }
          : undefined,
      mapDoc:
        kind === 'map' || kind === 'study'
          ? {
              nodes: [{ id: 'root', parentId: null, title: kind === 'study' ? '核心知识体系' : '', x: 140, y: 240, color: 'sky' }],
              relations: [],
              frames: [],
              strokes: []
            }
          : undefined,
      inkDoc: kind === 'ink' ? { pages: [{ id: uid('pg'), paperId, strokes: [] }] } : undefined,
      studyDoc:
        kind === 'study'
          ? {
              pdfName: '微积分核心定理精讲讲义.pdf（可左上角导入本地 PDF）',
              isSamplePdf: true,
              totalPages: 3,
              activePage: 1,
              scale: 1.15
            }
          : undefined
    };
    commitWs((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setOpenedId(id);
  };

  const openOrCreateWikiNote = (targetTitle: string) => {
    const clean = targetTitle.trim().toLowerCase();
    const found = ws.notes.find(
      (n) => !n.trashed && (n.title.trim().toLowerCase() === clean || n.title.toLowerCase().includes(clean))
    );
    if (found) {
      setOpenedId(found.id);
      return;
    }
    const now = Date.now();
    const id = uid('note');
    const note: NoteItem = {
      id,
      kind: 'doc',
      title: targetTitle.trim(),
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
      docDoc: {
        blocks: [
          { id: uid('blk'), type: 'heading', level: 1, text: targetTitle.trim() },
          { id: uid('blk'), type: 'paragraph', text: '' }
        ]
      }
    };
    commitWs((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setOpenedId(id);
    showToast(`已新建双链笔记「${targetTitle.trim()}」`);
  };

  const handleUpdateReview = (noteId: string, nodeId: string, nextReview: ReviewCardState) => {
    commitWs((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId && n.mapDoc
          ? {
              ...n,
              mapDoc: {
                ...n.mapDoc,
                nodes: n.mapDoc.nodes.map((nd) => (nd.id === nodeId ? { ...nd, review: nextReview } : nd))
              }
            }
          : n
      )
    }));
  };

  const currentScopeLabel = (() => {
    switch (section) {
      case 'recent':
        return '最近打开';
      case 'starred':
        return '星标收藏';
      case 'tags':
        return '文集标签';
      case 'search':
        return '全局搜索';
      case 'trash':
        return '废纸篓';
      case 'notebook': {
        const nb = ws.notebooks.find((n) => n.id === notebookId);
        const fld = folderId ? ws.folders.find((f) => f.id === folderId) : undefined;
        return fld ? `${nb?.name ?? ''} / ${fld.name}` : nb?.name ?? '笔记本';
      }
      default:
        return '全部笔记本';
    }
  })();

  const currentNotebook = ws.notebooks.find((n) => n.id === notebookId);
  const folderTrail = useMemo(
    () => (folderId ? buildFolderBreadcrumb(ws.folders, folderId) : []),
    [ws.folders, folderId]
  );

  const renderWorkspaceContent = () => {
    if (openedNote) {
      if (openedNote.kind === 'doc') {
        return (
          <NoteBlockEditor
            note={openedNote}
            allNotes={ws.notes}
            appearance={ws.prefs.appearance}
            papers={papers}
            shapesCatalog={shapesCatalog}
            brush={brushSettings}
            onChangeBrush={setBrushSettings}
            initialPenPopoverOpen={initialPenOpen}
            aiVision={ws.prefs.aiVision}
            onUpdateNote={(updater) =>
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === openedNote.id ? updater(n) : n))
              }))
            }
            onBack={() => setOpenedId(null)}
            onToggleAppearance={() => setAppearance(dark ? 'light' : 'dark')}
            onOpenFormulaStudio={openFormulaStudio}
            onOpenMediaModal={openMediaModal}
            onOpenOrCreateWikiNote={openOrCreateWikiNote}
            onExportMarkdown={(fn, txt) => {
              downloadText(fn, txt, 'text/markdown;charset=utf-8');
              showToast(`已导出 ${fn}`);
            }}
          />
        );
      }

      if (openedNote.kind === 'study') {
        return (
          <StudySetWorkspace
            note={openedNote}
            themes={themes}
            shapesCatalog={shapesCatalog}
            symbolGroups={symbolGroups}
            appearance={ws.prefs.appearance}
            brush={brushSettings}
            onChangeBrush={setBrushSettings}
            aiVision={ws.prefs.aiVision}
            onUpdateNote={(patch) =>
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === openedNote.id ? { ...n, ...patch } : n))
              }))
            }
            onBack={() => setOpenedId(null)}
            onToggleAppearance={() => setAppearance(dark ? 'light' : 'dark')}
            onOpenFormulaStudio={openFormulaStudio}
            onOpenMediaModal={openMediaModal}
            onStartReview={() => setReviewModal({ open: true, scopeNoteId: openedNote.id })}
          />
        );
      }

      if (openedNote.kind === 'ink') {
        return (
          <InkNoteEditor
            note={openedNote}
            papers={papers}
            shapesCatalog={shapesCatalog}
            dark={dark}
            brush={brushSettings}
            onChangeBrush={setBrushSettings}
            aiVision={ws.prefs.aiVision}
            initialPenPopoverOpen={initialPenOpen}
            onOpenFormulaStudio={openFormulaStudio}
            onOpenMediaModal={openMediaModal}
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
          shapesCatalog={shapesCatalog}
          dark={dark}
          brush={brushSettings}
          onChangeBrush={setBrushSettings}
          aiVision={ws.prefs.aiVision}
          initialPenPopoverOpen={initialPenOpen}
          onBack={() => setOpenedId(null)}
          onOpenFormulaStudio={openFormulaStudio}
          onOpenMediaModal={openMediaModal}
          onStartReview={() => setReviewModal({ open: true, scopeNoteId: openedNote.id })}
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
      <div className="app-shell">
        {ws.prefs.sidebarOpen && (
          <div
            className="sidebar-backdrop"
            onClick={() =>
              commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sidebarOpen: false } }))
            }
          />
        )}

        {/* 左侧可折叠书房边栏 */}
        <Sidebar
          open={ws.prefs.sidebarOpen}
          section={section}
          notebookId={notebookId}
          folderId={folderId}
          tagFilter={tagFilter}
          notebooks={ws.notebooks}
          folders={ws.folders}
          notes={ws.notes}
          tags={ws.tags}
          dueReviewCount={dueReviewCount}
          dark={dark}
          onToggleSidebar={() =>
            commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sidebarOpen: !prev.prefs.sidebarOpen } }))
          }
          onNavigate={(sec, nbId = '', fldId = '') => {
            setSection(sec);
            setNotebookId(nbId);
            setFolderId(fldId);
          }}
          onSelectTagFilter={setTagFilter}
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
              setFolderId('');
            }
            showToast('已删除文集');
          }}
          onNewFolder={(nbId, pId = '') => setFolderDialog({ open: true, nbId, parentId: pId })}
          onRenameFolder={(f) => setFolderDialog({ open: true, nbId: f.notebookId, parentId: f.parentId, edit: f })}
          onDeleteFolder={(fId) => {
            commitWs((prev) => {
              const target = prev.folders.find((f) => f.id === fId);
              const fallbackParent = target?.parentId ?? '';
              const removeIds = collectDescendantFolderIds(prev.folders, fId);
              return {
                ...prev,
                folders: prev.folders.filter((f) => !removeIds.has(f.id)),
                notes: prev.notes.map((n) => (removeIds.has(n.folderId) ? { ...n, folderId: fallbackParent } : n))
              };
            });
            if (folderId === fId) {
              const target = ws.folders.find((f) => f.id === fId);
              setFolderId(target?.parentId ?? '');
            }
          }}
          onOpenReview={() => setReviewModal({ open: true, scopeNoteId: null })}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* 右侧澄明浅色桌面视口 */}
        <div className="ipad-desk-shell">
          <header className="ipad-topbar">
            <div className="ipad-topbar-left">
              {!ws.prefs.sidebarOpen && (
                <>
                  <button
                    type="button"
                    className="icon-round-btn"
                    onClick={() =>
                      commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, sidebarOpen: true } }))
                    }
                    title="展开左侧边栏"
                  >
                    <SidebarSimple size={18} />
                  </button>
                  <div className="desk-brand-mark" title="墨图 MoTu">
                    墨
                  </div>
                </>
              )}
              <nav className="topbar-breadcrumbs" aria-label="目录面包屑导航">
                <button
                  type="button"
                  className={`crumb-btn ${section === 'home' ? 'active' : ''}`}
                  onClick={() => {
                    setSection('home');
                    setNotebookId('');
                    setFolderId('');
                  }}
                >
                  <span>全部笔记</span>
                </button>

                {section === 'notebook' && currentNotebook ? (
                  <>
                    <span className="crumb-sep"><CaretRight size={12} /></span>
                    <button
                      type="button"
                      className={`crumb-btn ${!folderId ? 'active' : ''}`}
                      onClick={() => setFolderId('')}
                    >
                      <span>{currentNotebook.name}</span>
                    </button>
                    {folderTrail.map((fld, idx) => (
                      <React.Fragment key={fld.id}>
                        <span className="crumb-sep"><CaretRight size={12} /></span>
                        <button
                          type="button"
                          className={`crumb-btn ${idx === folderTrail.length - 1 ? 'active' : ''}`}
                          onClick={() => setFolderId(fld.id)}
                        >
                          <span>{fld.name}</span>
                        </button>
                      </React.Fragment>
                    ))}
                  </>
                ) : section !== 'home' ? (
                  <>
                    <span className="crumb-sep"><CaretRight size={12} /></span>
                    <span className="crumb-btn active">{currentScopeLabel}</span>
                  </>
                ) : null}
              </nav>
            </div>

            {/* 中央实时检索输入框 */}
            <div className="topbar-search-box" role="search">
              <MagnifyingGlass size={15} />
              <input
                className="topbar-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="实时搜索文集、导图、公式或连线注记…"
                aria-label="实时搜索"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="icon-round-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => setSearchQuery('')}
                  title="清空搜索"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="ipad-topbar-right">
              <button
                type="button"
                className="nb-filter-btn"
                onClick={() => setReviewModal({ open: true, scopeNoteId: null })}
                title="FSRS 间隔重复闪卡温习"
              >
                <GraduationCap size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
                <span>温习</span>
                {dueReviewCount > 0 && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 999,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {dueReviewCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="desk-create-btn"
                onClick={() => setCreateMenuOpen((o) => !o)}
              >
                <Plus size={15} weight="bold" />
                <span>新建</span>
              </button>

              <button
                type="button"
                className="icon-round-btn"
                onClick={() => setSettingsOpen(true)}
                title="公式识别模型与数据备份"
              >
                <GearSix size={17} />
              </button>
            </div>
          </header>

          {/* 右上角 + 新建 2×2 触感纸卡网格弹层 */}
          <AnimatePresence>
            {createMenuOpen && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 190 }}
                  onClick={() => setCreateMenuOpen(false)}
                />
                <motion.div
                  className="create-popover-grid"
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                >
                  {(
                    [
                      ['map', '无限导图画布', '导图 · 自由卡片 · 手写 · 立体几何', <Graph key="m" size={22} weight="duotone" style={{ color: '#2563EB' }} />],
                      ['doc', '流式图文纸页', '正文排版 · 原地公式 · 嵌入画板', <NotebookIcon key="d" size={22} weight="duotone" style={{ color: '#0F766E' }} />],
                      ['study', 'PDF 协同学习集', '文献划词框选 · 同屏脑图联动', <BookOpenText key="s" size={22} weight="duotone" style={{ color: '#DC2626' }} />],
                      ['ink', '全屏手写本', '多页信笺 · 压感手写批注', <PenNib key="i" size={22} weight="duotone" style={{ color: '#D97706' }} />]
                    ] as Array<[NoteKind, string, string, React.ReactNode]>
                  ).map(([kind, title, desc, icon]) => (
                    <button
                      key={kind}
                      type="button"
                      className="create-tile-btn"
                      onClick={() => createBlankNote(kind)}
                    >
                      {icon}
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 2 }}>{desc}</div>
                      </div>
                    </button>
                  ))}
                </motion.div>
              </>
            )}
          </AnimatePresence>

          <HomeView
            section={section}
              notebookId={notebookId}
              folderId={folderId}
              tagFilter={tagFilter}
              searchQuery={searchQuery}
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
              onNewFolder={(nbId, pId = '') => setFolderDialog({ open: true, nbId, parentId: pId })}
              onRenameFolder={(f) => setFolderDialog({ open: true, nbId: f.notebookId, parentId: f.parentId, edit: f })}
              onDeleteFolder={(fId) => {
                commitWs((prev) => {
                  const target = prev.folders.find((f) => f.id === fId);
                  const fallbackParent = target?.parentId ?? '';
                  const removeIds = collectDescendantFolderIds(prev.folders, fId);
                  return {
                    ...prev,
                    folders: prev.folders.filter((f) => !removeIds.has(f.id)),
                    notes: prev.notes.map((n) =>
                      removeIds.has(n.folderId) ? { ...n, folderId: fallbackParent } : n
                    )
                  };
                });
                if (folderId === fId) {
                  const target = ws.folders.find((f) => f.id === fId);
                  setFolderId(target?.parentId ?? '');
                }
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
                showToast(`已将 ${ids.length} 篇移入废纸篓`);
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
        </div>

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
                const fld: Folder = {
                  id: uid('fld'),
                  notebookId: folderDialog.nbId,
                  parentId: folderDialog.parentId ?? '',
                  name
                };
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
            appearance="light"
            aiVision={ws.prefs.aiVision}
            onToggleAppearance={setAppearance}
            onChangeAiVision={(aiVision) =>
              commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, aiVision } }))
            }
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
              showToast('已重置示例书案');
            }}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    );
  };

  return (
    <>
      {renderWorkspaceContent()}

      {/* 全局公式工坊与 AI 手写公式识别模态框 */}
      <FormulaStudioModal
        open={formulaModal.open}
        initialLatex={formulaModal.initialLatex}
        initialTab={formulaModal.initialTab}
        inlineTargetLabel={formulaModal.inlineTargetLabel}
        symbolGroups={symbolGroups}
        aiVision={ws.prefs.aiVision}
        onClose={() => setFormulaModal((prev) => ({ ...prev, open: false }))}
        onConfirm={(latex) => {
          formulaModal.onApply(latex);
        }}
        onConfirmFloating={formulaModal.onConfirmFloating}
      />

      {/* 全局多模态媒体插入模态框（本地图片 / 视频 / 语音录音 / B站 & YouTube） */}
      <MediaInsertModal
        open={mediaModal.open}
        mode={mediaModal.mode}
        title={mediaModal.title}
        onClose={() => setMediaModal((prev) => ({ ...prev, open: false }))}
        onConfirm={(res) => {
          mediaModal.onApply(res);
        }}
      />

      {/* 全局 FSRS 闪卡与挖空复习模态框 */}
      <ReviewModal
        open={reviewModal.open}
        notes={ws.notes}
        scopeNoteId={reviewModal.scopeNoteId}
        onUpdateReview={handleUpdateReview}
        onClose={() => setReviewModal({ open: false })}
      />

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            padding: '8px 16px',
            borderRadius: 999,
            background: 'rgba(28, 27, 25, 0.90)',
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
    </>
  );
};
