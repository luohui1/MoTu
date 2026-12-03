import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpenText,
  CaretRight,
  GearSix,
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
  SemanticColor,
  ShapeCatalogItem,
  SortMode,
  ThemeCatalogItem,
  WorkspaceData
} from './types';
import {
  downloadText,
  exportWorkspaceBackup,
  loadAssetCatalogs,
  loadWorkspace,
  loadWorkspaceSync,
  readVisionApiKey,
  restoreWorkspaceBackup,
  saveWorkspace,
  uid,
  writeVisionApiKey
} from './store/storage';
import { createSeedWorkspace } from './store/seed';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { WorkspaceTabBar } from './components/WorkspaceTabBar';
import { NoteFilesDialog } from './components/NoteFilesDialog';
import { DemoHubModal } from './components/DemoHubModal';
import { normalizeDemoHubUrl } from './store/demoHub';
import type { HtmlCardInsertHandler } from './components/HtmlCard';
import { useViewportScrollLock } from './hooks/useViewportScrollLock';
import { MindMapEditor } from './mindmap/MindMapEditor';
import { InkNoteEditor } from './ink/InkNoteEditor';
import { NoteBlockEditor } from './doc/NoteBlockEditor';
import { MediaInsertModal, MediaInsertResult, MediaModalMode } from './components/MediaInsertModal';
import { AuthUser, changeAccountPassword, loadCurrentSession, logoutSession } from './auth/authStore';
import { AuthView } from './auth/AuthView';
import { LandingPage } from './landing/LandingPage';
import {
  MoveNotesModal,
  NotebookDialog,
  SettingsModal,
  TagPickerModal,
  TextPromptDialog
} from './components/Modals';

const StudySetWorkspace = lazy(() => import('./study/StudySetWorkspace').then((module) => ({ default: module.StudySetWorkspace })));

const AuthenticatedWorkspace: React.FC<{
  currentUser: AuthUser;
  onOpenLanding: () => void;
  onLogout: () => void;
}> = ({ currentUser, onOpenLanding, onLogout }) => {
  const [ws, setWs] = useState<WorkspaceData>(() => {
    const base = loadWorkspaceSync(currentUser.email);
    const qNote = new URLSearchParams(window.location.search).get('note');
    if (qNote && base.notes.some((n) => n.id === qNote && !n.trashed)) {
      const prevOpen = base.prefs.openTabIds ?? [];
      return {
        ...base,
        prefs: {
          ...base.prefs,
          openTabIds: prevOpen.includes(qNote) ? prevOpen : [...prevOpen, qNote],
          activeTabId: qNote
        }
      };
    }
    return base;
  });
  const [themes, setThemes] = useState<ThemeCatalogItem[]>([]);
  const [papers, setPapers] = useState<PaperCatalogItem[]>([]);
  const [shapesCatalog, setShapesCatalog] = useState<ShapeCatalogItem[]>([]);
  const [visionKey, setVisionKey] = useState(() => readVisionApiKey(currentUser.email));
  const aiVision = ws.prefs.aiVision && { ...ws.prefs.aiVision, apiKey: visionKey };

  const [section, setSection] = useState<HomeSection>('home');
  const [notebookId, setNotebookId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [focusedSplitSide, setFocusedSplitSide] = useState<'left' | 'right'>('left');
  const [initialPenOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('penopen') === '1'
  );
  const [brushSettings, setBrushSettings] = useState<BrushSettings>(() => {
    const isDark = ws.prefs.appearance === 'dark';
    const params = new URLSearchParams(window.location.search);
    const qNote = params.get('note');
    const qPenOpen = params.get('penopen') === '1';
    const targetKind = qNote ? ws.notes.find((n) => n.id === qNote)?.kind : undefined;
    let savedDock: Partial<Pick<BrushSettings, 'dockPlacement' | 'dockCollapsed' | 'dockFreePos' | 'dockScale'>> = {};
    try {
      const raw = localStorage.getItem('motu_pencase_prefs_v1');
      if (raw) savedDock = JSON.parse(raw);
    } catch {
      // 忽略损坏的本地笔盒布局缓存
    }
    return {
      tool: targetKind === 'ink' || qPenOpen ? 'fountain' : 'hand',
      lastPen: 'fountain',
      color: isDark ? '#F3F4F6' : '#1C1B19',
      size: 3.5,
      thinning: 0.62,
      streamline: 0.52,
      opacity: 1,
      dockPlacement: savedDock.dockPlacement ?? 'bottom',
      dockCollapsed: qPenOpen ? false : Boolean(savedDock.dockCollapsed),
      dockFreePos: savedDock.dockFreePos ?? null,
      dockScale: typeof savedDock.dockScale === 'number' ? Math.max(0.62, Math.min(1.35, savedDock.dockScale)) : 1
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'motu_pencase_prefs_v1',
        JSON.stringify({
          dockPlacement: brushSettings.dockPlacement ?? 'bottom',
          dockCollapsed: Boolean(brushSettings.dockCollapsed),
          dockFreePos: brushSettings.dockFreePos ?? null,
          dockScale: brushSettings.dockScale ?? 1
        })
      );
    } catch {
      // 忽略无痕模式写入异常
    }
  }, [brushSettings.dockPlacement, brushSettings.dockCollapsed, brushSettings.dockFreePos, brushSettings.dockScale]);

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
  const [backupBusy, setBackupBusy] = useState(false);
  const [fileSpaceNoteId, setFileSpaceNoteId] = useState<string | null>(null);
  const [demoHubNoteId, setDemoHubNoteId] = useState<string | null>(null);
  const htmlInsertHandlers = useRef(new Map<string, HtmlCardInsertHandler>());
  const [fileRelinkVersions, setFileRelinkVersions] = useState<Record<string, number>>({});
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
  const splitHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    const params = new URLSearchParams(window.location.search);
    loadWorkspace(currentUser.email).then((data) => {
      setVisionKey(readVisionApiKey(currentUser.email));
      if (dirtyRef.current) return;
      document.documentElement.setAttribute('data-theme', 'light');
      const qNote = params.get('note');
      if (qNote && data.notes.some((n) => n.id === qNote && !n.trashed)) {
        const prevOpen = data.prefs.openTabIds ?? [];
        setWs({
          ...data,
          prefs: {
            ...data.prefs,
            openTabIds: prevOpen.includes(qNote) ? prevOpen : [...prevOpen, qNote],
            activeTabId: qNote
          }
        });
      } else {
        setWs(data);
      }
    });
    loadAssetCatalogs().then((cat) => {
      setThemes(cat.themes);
      setPapers(cat.papers);
      setShapesCatalog(cat.shapes);
    });
  }, [currentUser.email]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2500);
  };

  const commitWs = (updater: (prev: WorkspaceData) => WorkspaceData, obsoleteMedia?: string[]) => {
    dirtyRef.current = true;
    setWs((prev) => {
      const next = updater(prev);
      saveWorkspace(next, currentUser.email, obsoleteMedia);
      return next;
    });
  };

  const handleLogout = () => {
    saveWorkspace(ws, currentUser.email);
    onLogout();
  };

  const exportBackup = async (reset = false) => {
    if (backupBusy || (reset && !window.confirm('重置将用示例数据覆盖当前工作区。确认后将先下载 JSON 备份，再重置。是否继续？'))) return;
    setBackupBusy(true);
    try {
      const missing = await exportWorkspaceBackup(ws);
      if (reset) {
        const warning = missing ? `（有 ${missing} 份附件缺失）` : '';
        if (!window.confirm(`请确认备份文件已保存${warning}。是否继续重置？`)) {
          showToast('已取消重置，工作区未更改');
          return;
        }
        commitWs((prev) => {
          const fresh = createSeedWorkspace();
          return { ...fresh, prefs: { ...fresh.prefs, aiVision: prev.prefs.aiVision } };
        });
        setSection('home');
        setSettingsOpen(false);
      }
      const action = reset ? '已下载备份并重置示例书案' : '已导出 JSON 备份';
      showToast(missing ? `${action}（${missing} 份附件缺失）` : action);
    } catch {
      showToast(reset ? '备份失败，未重置工作区' : '备份导出失败');
    } finally {
      setBackupBusy(false);
    }
  };

  const importBackup = async (file: File) => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const data = await restoreWorkspaceBackup(await file.text());
      commitWs((prev) => ({ ...data, prefs: { ...data.prefs, aiVision: prev.prefs.aiVision } }));
      setSettingsOpen(false);
      showToast('已成功从备份恢复');
    } catch {
      showToast('无法恢复：备份或附件不可读取');
    } finally {
      setBackupBusy(false);
    }
  };

  const dark = false;

  const openTabIds = useMemo(() => {
    const validSet = new Set(ws.notes.filter((n) => !n.trashed).map((n) => n.id));
    return (ws.prefs.openTabIds ?? []).filter((id) => validSet.has(id));
  }, [ws.notes, ws.prefs.openTabIds]);

  const activeNote = useMemo(() => {
    const id = ws.prefs.activeTabId;
    return id ? ws.notes.find((n) => n.id === id && !n.trashed) : undefined;
  }, [ws.notes, ws.prefs.activeTabId]);

  const splitNote = useMemo(() => {
    const id = ws.prefs.splitTabId;
    if (!id || !activeNote || id === activeNote.id) return undefined;
    return ws.notes.find((n) => n.id === id && !n.trashed);
  }, [ws.notes, ws.prefs.splitTabId, activeNote]);

  const isDualSplit = Boolean(activeNote && splitNote);
  const focusedNote = isDualSplit ? (focusedSplitSide === 'right' ? splitNote : activeNote) : activeNote;
  const fileSpaceNote = ws.notes.find((note) => note.id === fileSpaceNoteId);
  const demoHubNote = ws.notes.find((note) => note.id === demoHubNoteId);

  useEffect(() => {
    if (focusedNote?.kind === 'ink') {
      setBrushSettings((prev) => (prev.tool === 'hand' ? { ...prev, tool: prev.lastPen } : prev));
    }
  }, [focusedNote?.id, focusedNote?.kind]);

  const setAppearance = (_next: Appearance) => {
    document.documentElement.setAttribute('data-theme', 'light');
    commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, appearance: 'light' } }));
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

  const commitTabPrefs = (nextOpen: string[], nextActive: string | null, nextSplit: string | null) => {
    commitWs((prev) => ({
      ...prev,
      prefs: {
        ...prev.prefs,
        openTabIds: nextOpen,
        activeTabId: nextActive,
        splitTabId: nextSplit
      }
    }));
  };

  const openNoteInTab = (id: string) => {
    if (!ws.notes.some((n) => n.id === id && !n.trashed)) return;
    const nextOpen = openTabIds.includes(id) ? openTabIds : [...openTabIds, id];
    let nextSplit = ws.prefs.splitTabId ?? null;
    if (nextSplit === id) {
      nextSplit = ws.prefs.activeTabId && ws.prefs.activeTabId !== id ? ws.prefs.activeTabId : null;
    }
    setFocusedSplitSide('left');
    commitTabPrefs(nextOpen, id, nextSplit);
  };

  const closeTab = (id: string) => {
    const idx = openTabIds.indexOf(id);
    const nextOpen = openTabIds.filter((x) => x !== id);
    let nextActive = ws.prefs.activeTabId ?? null;
    let nextSplit = ws.prefs.splitTabId ?? null;
    if (nextSplit === id) {
      nextSplit = null;
    }
    if (nextActive === id) {
      if (nextSplit && nextOpen.includes(nextSplit)) {
        nextActive = nextSplit;
        nextSplit = null;
      } else if (nextOpen.length > 0) {
        nextActive = nextOpen[Math.min(Math.max(0, idx), nextOpen.length - 1)];
      } else {
        nextActive = null;
      }
    }
    setFocusedSplitSide('left');
    commitTabPrefs(nextOpen, nextActive, nextSplit);
  };

  const toggleSplitForNote = (id: string) => {
    if (!ws.notes.some((n) => n.id === id && !n.trashed)) return;
    const nextOpen = openTabIds.includes(id) ? openTabIds : [...openTabIds, id];
    const curActive = ws.prefs.activeTabId ?? null;
    const curSplit = ws.prefs.splitTabId ?? null;
    if (curActive === null) {
      const firstOther = nextOpen.find((x) => x !== id) ?? ws.notes.find((n) => !n.trashed && n.id !== id)?.id;
      if (!firstOther) {
        commitTabPrefs(nextOpen, id, null);
        return;
      }
      const ensured = nextOpen.includes(firstOther) ? nextOpen : [firstOther, ...nextOpen];
      setFocusedSplitSide('right');
      commitTabPrefs(ensured, firstOther, id);
      return;
    }
    if (curSplit === id) {
      setFocusedSplitSide('left');
      commitTabPrefs(nextOpen, curActive, null);
      return;
    }
    if (curActive === id) return;
    setFocusedSplitSide('right');
    commitTabPrefs(nextOpen, curActive, id);
  };

  const quickToggleSplit = () => {
    const curActive = ws.prefs.activeTabId ?? null;
    if (curActive === null) return;
    if (ws.prefs.splitTabId) {
      setFocusedSplitSide('left');
      commitTabPrefs(openTabIds, curActive, null);
      return;
    }
    const candidate =
      openTabIds.find((id) => id !== curActive && ws.notes.some((n) => n.id === id && !n.trashed)) ??
      ws.notes.find((n) => !n.trashed && n.id !== curActive)?.id;
    if (!candidate) {
      showToast('至少需要两篇笔记才能开启分屏同看');
      return;
    }
    const nextOpen = openTabIds.includes(candidate) ? openTabIds : [...openTabIds, candidate];
    setFocusedSplitSide('right');
    commitTabPrefs(nextOpen, curActive, candidate);
  };

  const startDualSplitDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const host = splitHostRef.current;
    if (!host) return;
    const onMove = (ev: MouseEvent) => {
      const r = host.getBoundingClientRect();
      const ratio = Math.min(0.72, Math.max(0.28, (ev.clientX - r.left) / Math.max(1, r.width)));
      setSplitRatio(ratio);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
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
                { id: uid('blk'), type: 'paragraph', text: '输入正文；键入 `/` 或点上方「插入」可加入公式、图片、视频、网页、图形或双栏对比…' }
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
    setFocusedSplitSide('left');
    commitWs((prev) => {
      const prevOpen = prev.prefs.openTabIds ?? [];
      return {
        ...prev,
        notes: [note, ...prev.notes],
        prefs: {
          ...prev.prefs,
          openTabIds: [...prevOpen, id],
          activeTabId: id
        }
      };
    });
  };

  const openOrCreateWikiNote = (targetTitle: string) => {
    const clean = targetTitle.trim().toLowerCase();
    const found = ws.notes.find(
      (n) => !n.trashed && (n.title.trim().toLowerCase() === clean || n.title.toLowerCase().includes(clean))
    );
    if (found) {
      openNoteInTab(found.id);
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
    setFocusedSplitSide('left');
    commitWs((prev) => {
      const prevOpen = prev.prefs.openTabIds ?? [];
      return {
        ...prev,
        notes: [note, ...prev.notes],
        prefs: {
          ...prev.prefs,
          openTabIds: [...prevOpen, id],
          activeTabId: id
        }
      };
    });
    showToast(`已新建双链笔记「${targetTitle.trim()}」`);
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

  const renderNoteEditor = (targetNote: NoteItem, opts?: { hidePenDock?: boolean; compact?: boolean }) => {
    const editorKey = `${targetNote.id}:${fileRelinkVersions[targetNote.id] ?? 0}`;
    const htmlInsertRef = (handler: HtmlCardInsertHandler | null) => {
      if (handler) htmlInsertHandlers.current.set(targetNote.id, handler);
      else htmlInsertHandlers.current.delete(targetNote.id);
    };
    const goBackToDesk = () => {
      setFocusedSplitSide('left');
      commitTabPrefs(openTabIds, null, null);
    };

    if (targetNote.kind === 'doc') {
      return (
        <NoteBlockEditor
          key={editorKey}
          htmlInsertRef={htmlInsertRef}
          note={targetNote}
          allNotes={ws.notes}
          appearance={ws.prefs.appearance}
          papers={papers}
          shapesCatalog={shapesCatalog}
          brush={brushSettings}
          onChangeBrush={setBrushSettings}
          hidePenDock={opts?.hidePenDock}
          compact={opts?.compact}
          initialPenPopoverOpen={initialPenOpen}
          aiVision={aiVision}
          onUpdateNote={(updater) =>
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === targetNote.id ? updater(n) : n))
            }))
          }
          onBack={goBackToDesk}
          onToggleAppearance={() => setAppearance(dark ? 'light' : 'dark')}

          onOpenMediaModal={openMediaModal}
          onOpenDemoHub={() => setDemoHubNoteId(targetNote.id)}
          onOpenOrCreateWikiNote={openOrCreateWikiNote}
          onExportMarkdown={(fn, txt) => {
            downloadText(fn, txt, 'text/markdown;charset=utf-8');
            showToast(`已导出 ${fn}`);
          }}
        />
      );
    }

    if (targetNote.kind === 'study') {
      return (
        <Suspense fallback={<p role="status">正在加载 PDF 学习集…</p>}>
          <StudySetWorkspace
            key={editorKey}
            note={targetNote}
            themes={themes}
            shapesCatalog={shapesCatalog}
            appearance={ws.prefs.appearance}
            brush={brushSettings}
            onChangeBrush={setBrushSettings}
            hidePenDock={opts?.hidePenDock}
            compact={opts?.compact}
            suspendShortcuts={!!fileSpaceNote || !!demoHubNote || targetNote.id !== focusedNote?.id}
            aiVision={aiVision}
            onUpdateNote={(patch) =>
              commitWs((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === targetNote.id ? { ...n, ...patch } : n))
              }))
            }
            onBack={goBackToDesk}
            onToggleAppearance={() => setAppearance(dark ? 'light' : 'dark')}
            onOpenMediaModal={openMediaModal}
            onOpenDemoHub={() => setDemoHubNoteId(targetNote.id)}
            htmlInsertRef={htmlInsertRef}
          />
        </Suspense>
      );
    }

    if (targetNote.kind === 'ink') {
      return (
        <InkNoteEditor
          key={editorKey}
          htmlInsertRef={htmlInsertRef}
          note={targetNote}
          papers={papers}
          shapesCatalog={shapesCatalog}
          dark={dark}
          brush={brushSettings}
          onChangeBrush={setBrushSettings}
          hidePenDock={opts?.hidePenDock}
          compact={opts?.compact}
          aiVision={aiVision}
          initialPenPopoverOpen={initialPenOpen}

          onOpenMediaModal={openMediaModal}
          onOpenDemoHub={() => setDemoHubNoteId(targetNote.id)}
          onBack={goBackToDesk}
          onUpdateNote={(patch) =>
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === targetNote.id ? { ...n, ...patch } : n))
            }))
          }
        />
      );
    }

    return (
      <MindMapEditor
        key={editorKey}
        htmlInsertRef={htmlInsertRef}
        suspendShortcuts={!!fileSpaceNote || !!demoHubNote || targetNote.id !== focusedNote?.id}
        note={targetNote}
        themes={themes}
        shapesCatalog={shapesCatalog}
        dark={dark}
        brush={brushSettings}
        onChangeBrush={setBrushSettings}
        hidePenDock={opts?.hidePenDock}
        compact={opts?.compact}
        aiVision={aiVision}
        initialPenPopoverOpen={initialPenOpen}
        onBack={goBackToDesk}

        onOpenMediaModal={openMediaModal}
        onOpenDemoHub={() => setDemoHubNoteId(targetNote.id)}
        onUpdateNote={(patch) =>
          commitWs((prev) => ({
            ...prev,
            notes: prev.notes.map((n) => (n.id === targetNote.id ? { ...n, ...patch } : n))
          }))
        }
      />
    );
  };

  const renderWorkspaceContent = () => {
    if (activeNote && splitNote && activeNote.id !== splitNote.id) {
      const leftPct = Math.round(splitRatio * 100);
      return (
        <>
          <div
            className={`motu-split-pane ${focusedSplitSide === 'left' ? 'focused' : ''}`}
            style={{ width: `calc(${leftPct}% - 3px)` }}
            onPointerDownCapture={() => setFocusedSplitSide('left')}
            onFocusCapture={() => setFocusedSplitSide('left')}
          >
            {renderNoteEditor(activeNote, {
              hidePenDock: focusedSplitSide !== 'left',
              compact: true
            })}
          </div>
          <div className="study-splitter" onMouseDown={startDualSplitDrag} title="拖拽调节左右分屏比例" />
          <div
            className={`motu-split-pane ${focusedSplitSide === 'right' ? 'focused' : ''}`}
            style={{ width: `calc(${100 - leftPct}% - 3px)` }}
            onPointerDownCapture={() => setFocusedSplitSide('right')}
            onFocusCapture={() => setFocusedSplitSide('right')}
          >
            {renderNoteEditor(splitNote, {
              hidePenDock: focusedSplitSide !== 'right',
              compact: true
            })}
          </div>
        </>
      );
    }

    if (activeNote) {
      return renderNoteEditor(activeNote, { hidePenDock: false, compact: false });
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
          dark={dark}
          currentUser={currentUser}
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
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLanding={onOpenLanding}
          onLogout={handleLogout}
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
                className="desk-create-btn"
                onClick={() => setCreateMenuOpen((o) => !o)}
              >
                <Plus size={15} weight="bold" />
                <span>新建</span>
              </button>

              {!ws.prefs.sidebarOpen && (
                <button
                  type="button"
                  className="icon-round-btn"
                  onClick={() => setSettingsOpen(true)}
                  title="公式识别模型与数据备份"
                >
                  <GearSix size={17} />
                </button>
              )}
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
              sidebarOpen={ws.prefs.sidebarOpen}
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
              onOpenNote={(id) => openNoteInTab(id)}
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
                commitWs((prev) => {
                  const nextOpen = (prev.prefs.openTabIds ?? []).filter((x) => !ids.includes(x));
                  const nextActive = ids.includes(prev.prefs.activeTabId ?? '') ? null : prev.prefs.activeTabId ?? null;
                  const nextSplit = ids.includes(prev.prefs.splitTabId ?? '') ? null : prev.prefs.splitTabId ?? null;
                  return {
                    ...prev,
                    notes: prev.notes.map((n) => (ids.includes(n.id) ? { ...n, trashed: true } : n)),
                    prefs: { ...prev.prefs, openTabIds: nextOpen, activeTabId: nextActive, splitTabId: nextSplit }
                  };
                });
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
                commitWs((prev) => {
                  const nextOpen = (prev.prefs.openTabIds ?? []).filter((x) => !ids.includes(x));
                  const nextActive = ids.includes(prev.prefs.activeTabId ?? '') ? null : prev.prefs.activeTabId ?? null;
                  const nextSplit = ids.includes(prev.prefs.splitTabId ?? '') ? null : prev.prefs.splitTabId ?? null;
                  return {
                    ...prev,
                    notes: prev.notes.filter((n) => !ids.includes(n.id)),
                    prefs: { ...prev.prefs, openTabIds: nextOpen, activeTabId: nextActive, splitTabId: nextSplit }
                  };
                });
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
            aiVision={aiVision}
            demoHubUrl={ws.prefs.demoHubUrl}
            backupBusy={backupBusy}
            currentUser={currentUser}
            onChangeAiVision={({ apiKey, ...aiVision }) => {
              if (apiKey !== visionKey) {
                writeVisionApiKey(apiKey, currentUser.email);
                setVisionKey(apiKey);
              }
              commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, aiVision } }));
            }}
            onChangeDemoHubUrl={(raw) => {
              try {
                const normalized = normalizeDemoHubUrl(raw);
                commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, demoHubUrl: normalized } }));
                showToast('已更新演示动画库地址');
              } catch (err) {
                showToast(err instanceof Error ? err.message : '演示库地址无效');
              }
            }}
            onChangePassword={async (curPwd, nextPwd) => {
              await changeAccountPassword(currentUser.email, curPwd, nextPwd);
              showToast('登录密码已更新');
            }}
            onLogout={handleLogout}
            onExportBackup={() => void exportBackup()}
            onImportBackup={(file) => void importBackup(file)}
            onResetDemo={() => void exportBackup(true)}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    );
  };

  return (
    <div className="motu-app-frame">
      {openTabIds.length > 0 && (
        <WorkspaceTabBar
          notes={ws.notes}
          openTabIds={openTabIds}
          activeTabId={activeNote?.id ?? null}
          splitTabId={splitNote?.id ?? null}
          onSelectDesk={() => {
            setFocusedSplitSide('left');
            commitTabPrefs(openTabIds, null, null);
          }}
          onActivateTab={openNoteInTab}
          onCloseTab={closeTab}
          onOpenNote={openNoteInTab}
          onToggleSplitForNote={toggleSplitForNote}
          onQuickToggleSplit={quickToggleSplit}
          onCreateBlankNote={(kind) => createBlankNote(kind)}
          onOpenNoteFiles={focusedNote ? () => setFileSpaceNoteId(focusedNote.id) : undefined}
          onRenameNote={(noteId, nextTitle) =>
            commitWs((prev) => ({
              ...prev,
              notes: prev.notes.map((n) => (n.id === noteId ? { ...n, title: nextTitle, updatedAt: Date.now() } : n))
            }))
          }
        />
      )}

      <div className="motu-workspace-stage" ref={splitHostRef}>
        {renderWorkspaceContent()}
      </div>
      {fileSpaceNote && (
        <NoteFilesDialog
          key={fileSpaceNote.id}
          note={fileSpaceNote}
          onClose={() => setFileSpaceNoteId(null)}
          onOpenDemoHub={() => {
            const id = fileSpaceNote.id;
            setFileSpaceNoteId(null);
            setDemoHubNoteId(id);
          }}
          onInsert={htmlInsertHandlers.current.has(fileSpaceNote.id) ? (file) => {
            const insert = htmlInsertHandlers.current.get(fileSpaceNote.id);
            if (!insert) return;
            insert(file);
            setFileSpaceNoteId(null);
          } : undefined}
          onUpdate={(update, relink, obsoleteMedia) => {
            const id = fileSpaceNote.id;
            commitWs((current) => ({ ...current, notes: current.notes.map((note) => note.id === id ? update(note) : note) }), obsoleteMedia);
            if (relink) setFileRelinkVersions((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
          }}
        />
      )}

      {demoHubNote && (
        <DemoHubModal
          key={demoHubNote.id}
          note={demoHubNote}
          hubUrl={ws.prefs.demoHubUrl}
          onChangeHubUrl={(normalized) => {
            commitWs((prev) => ({ ...prev, prefs: { ...prev.prefs, demoHubUrl: normalized } }));
          }}
          onUpdateNote={(update) => {
            const id = demoHubNote.id;
            commitWs((current) => ({ ...current, notes: current.notes.map((note) => note.id === id ? update(note) : note) }));
          }}
          onInsert={htmlInsertHandlers.current.has(demoHubNote.id) ? (file) => {
            const insert = htmlInsertHandlers.current.get(demoHubNote.id);
            if (!insert) return;
            insert(file);
          } : undefined}
          onToast={showToast}
          onClose={() => setDemoHubNoteId(null)}
        />
      )}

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
    </div>
  );
};

export const App: React.FC = () => {
  useViewportScrollLock();
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => loadCurrentSession());
  const [landingPreviewOpen, setLandingPreviewOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('view') === 'landing'
  );
  const authOnlyMode = new URLSearchParams(window.location.search).get('view') === 'auth';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  if (!authUser) {
    if (authOnlyMode) {
      return (
        <AuthView
          onAuthenticated={(user) => {
            setAuthUser(user);
            setLandingPreviewOpen(false);
          }}
        />
      );
    }
    return (
      <LandingPage
        onAuthenticated={(user) => {
          setAuthUser(user);
          setLandingPreviewOpen(false);
        }}
      />
    );
  }

  if (landingPreviewOpen) {
    return (
      <LandingPage
        currentUser={authUser}
        onAuthenticated={setAuthUser}
        onEnterWorkspace={() => setLandingPreviewOpen(false)}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={authUser.email.toLowerCase()}
      currentUser={authUser}
      onOpenLanding={() => setLandingPreviewOpen(true)}
      onLogout={() => {
        logoutSession();
        setAuthUser(null);
        setLandingPreviewOpen(false);
      }}
    />
  );
};
