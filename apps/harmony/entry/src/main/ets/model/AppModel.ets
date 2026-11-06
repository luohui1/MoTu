/*
 * 窗口级应用状态（每个窗口 / UIAbility 实例一份，由 Index 页 @Provide('app') 提供，子组件 @Consume）。
 * 依据：@Provide / @Consume https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-provide-and-consume
 *   —— 第一层属性赋值可被观察；数组请整体替换（this.notes = [...]）而不是原地 push。
 *
 * 外壳只管"摆放 + 转发"：笔记内容、撤销重做等都在引擎里，这里只保存打开了哪篇、视图模式、面板开合等。
 */
import { FolderInfo, NotebookInfo, NoteKind, NoteMeta } from '../workspace/NoteMeta';
import { LayoutMode, LayoutOverride } from '../layout/Breakpoint';
import { defaultPenSlots, PenSlot } from '../design/PenDock';
import { PaperInfo, TemplateGroup, ThemeInfo } from '../engine/AssetCatalog';
import { SearchHit, TagInfo } from '../workspace/NoteStore';

/** 笔记本内页的排序方式（文档/04 2.2；存 preferences） */
export enum SortMode {
  Updated = 'updated',
  Created = 'created',
  Title = 'title'
}

/** 内容区视图（平板顶部 / PC 工具条的分段控件：文档 | 导图 | 大纲 | 卡片墙；PC 多一个"复习"） */
export enum ViewMode {
  Doc = 0,
  Map = 1,
  Outline = 2,
  Cards = 3,
  Review = 4
}

export const VIEW_LABELS: string[] = ['文档', '导图', '大纲', '卡片墙', '复习'];

/** 分段控件下标 → ViewMode（不用 as 强转数字到枚举） */
export function viewModeOf(index: number): ViewMode {
  switch (index) {
    case 0:
      return ViewMode.Doc;
    case 2:
      return ViewMode.Outline;
    case 3:
      return ViewMode.Cards;
    case 4:
      return ViewMode.Review;
    default:
      return ViewMode.Map;
  }
}

/** 分隔条吸附点（设计规范 3.1：0 / 30 / 50 / 70 / 100%） */
export const SPLIT_SNAPS: number[] = [0, 0.3, 0.5, 0.7, 1];

/** 手机底部 Tab（设计规范 3.3：文档 / 导图 / 复习 / 我的） */
export enum PhoneTab {
  Docs = 0,
  Maps = 1,
  Review = 2,
  Me = 3
}

/** 新建流程所处阶段 */
export enum NewFlowStage {
  Closed = 0,
  Menu = 1,
  Title = 2,
  /** 思维导图笔记 → 从模板创建 */
  Template = 3
}

/** 素材选择面板（L3） */
export enum PickerKind {
  None = 0,
  Theme = 1,
  Paper = 2
}

/** 首页侧栏 / 内容区当前看的是哪一块（文档/04 2.1–2.2、1.1 全局视图） */
export enum HomeSection {
  /** 首页：笔记本封面网格 + 最近 */
  Home = 0,
  Recent = 1,
  Starred = 2,
  /** 某个笔记本（notebookId / folderId） */
  Notebook = 3,
  Trash = 4,
  /** 搜索页（文档/04 2.8） */
  Search = 5,
  /** 标签页（tagFilter 为空 = 全部标签；否则列该标签下的笔记） */
  Tags = 6,
  /** 设置页（文档/04 2.9） */
  Settings = 7,
  /** 模板中心 */
  Templates = 8
}

/** 名称对话框用途（新建 / 重命名笔记本、文件夹、笔记、标签） */
export enum NameDialogKind {
  None = 0,
  NewNotebook = 1,
  RenameNotebook = 2,
  NewFolder = 3,
  RenameFolder = 4,
  RenameNote = 5,
  NewTag = 6,
  RenameTag = 7
}

/**
 * 平板侧栏嵌入 / 浮层的分界宽度（vp）：与 TabletLayout 的 SideBarContainer(AUTO) 一致，
 * = minSideBarWidth 260 + minContentWidth 560；窄于它（平板竖屏约 736vp）侧栏浮在内容上。
 */
export const SIDEBAR_EMBED_MIN: number = 820;
/** 顶栏最多留几个打开的笔记标签 */
export const OPEN_TABS_MAX: number = 8;

@Observed
export class AppModel {
  // —— 布局 ——
  widthVp: number = 0;
  heightVp: number = 0;
  layout: LayoutMode = LayoutMode.Tablet;
  layoutOverride: LayoutOverride = LayoutOverride.Auto;
  safeTop: number = 0;
  safeBottom: number = 0;

  // —— 工作空间 ——
  notes: NoteMeta[] = [];
  loading: boolean = false;
  // —— 组织（文档/04 1.1）——
  notebooks: NotebookInfo[] = [];
  folders: FolderInfo[] = [];
  /** 回收站（进入回收站时才查） */
  trash: NoteMeta[] = [];
  section: HomeSection = HomeSection.Home;
  /** section = Notebook 时：当前笔记本与文件夹（文件夹空 = 笔记本根） */
  notebookId: string = '';
  folderId: string = '';
  // —— 名称对话框 / 移动到 ——
  nameDialog: NameDialogKind = NameDialogKind.None;
  /** 被改名 / 改色的对象 id */
  nameTarget: string = '';
  nameValue: string = '';
  nameColor: string = 'sky';
  /** 正在"移动到…"的笔记 id（空 = 没打开移动面板） */
  movingNoteId: string = '';
  /** 多选批量移动：这些笔记一起移（非空时 moveNoteTo 作用于全部） */
  movingBatch: string[] = [];
  // —— 标签（文档/04 1.1、2.9；C2）——
  tags: TagInfo[] = [];
  /** 笔记 id → 标签 id 列表（reloadNotes 时整体替换） */
  noteTagIds: Record<string, string[]> = {};
  /** 标签页当前筛选的标签 id（空 = 列全部标签） */
  tagFilter: string = '';
  /** 正在给哪篇笔记挑标签（空 = 标签面板没开）；多选时为第一篇，tagBatch 为全部 */
  tagSheetNote: string = '';
  tagBatch: string[] = [];
  // —— 搜索（文档/04 2.8；C1）——
  searchQuery: string = '';
  searchHits: SearchHit[] = [];
  searchHistory: string[] = [];
  // —— 排序（C4）——
  sortMode: SortMode = SortMode.Updated;
  // —— 设置（文档/04 2.9；C5；由 preferences 读出，pen-strokes 读同一份）——
  /** 手写笔双击：eraser 切橡皮 / prev 回上一支笔 / none 不响应 */
  penDoubleTap: string = 'eraser';
  /** 仅手写笔模式：手指只平移 / 点选，不书写 */
  stylusOnly: boolean = false;
  /** 外观：system / light / dark */
  appearance: string = 'system';
  /** 搜索用的是 FTS 还是 LIKE（关于页显示） */
  searchBackend: string = '';
  /** 当前打开的笔记 id（空 = 未打开） */
  openedId: string = '';
  /** 当前打开的导图能否撤销 / 重做（EngineView 读引擎状态写进来，编辑页顶栏 ↶ ↷ 用；07 R1） */
  canUndo: boolean = false;
  canRedo: boolean = false;
  /** 顶栏标签：打开过的笔记（按打开顺序，最多 OPEN_TABS_MAX 个），点标签快速切换 */
  openTabs: string[] = [];
  /** 列表里高亮的笔记 id（PC 单击选中、双击打开） */
  selectedId: string = '';

  // —— 内容区 ——
  viewMode: ViewMode = ViewMode.Map;
  /** 文档区占比（0–1），吸附 SPLIT_SNAPS */
  splitRatio: number = 0.5;

  // —— 面板 ——
  /**
   * 平板左侧栏：宽屏首页默认展开（笔记本列表），打开笔记时收起，返回时再展开；
   * 窄屏（竖屏）侧栏是浮层，默认收起，选完条目就收起（见 sidebarFloats）。
   */
  sidebarOpen: boolean = true;
  /** PC 列表栏 */
  listColumnOpen: boolean = true;
  phoneTab: PhoneTab = PhoneTab.Maps;
  /** 手机 Duo 模式（上原文下笔记） */
  phoneDuo: boolean = true;

  // —— 新建流程 ——
  newFlow: NewFlowStage = NewFlowStage.Closed;
  newKind: NoteKind = NoteKind.Map;
  /** 标题对话框的默认值（学习集取 PDF 文件名） */
  newTitle: string = '';
  /** 学习集：已选 PDF 的文件名（对话框里显示） */
  newDocName: string = '';
  /** 从模板创建：选中的模板 id（空 = 空白导图） */
  newTemplateId: string = '';

  // —— 素材（全部来自 素材/，经引擎接口或沙盒副本读取） ——
  assetsRoot: string = '';
  templates: TemplateGroup[] = [];
  themes: ThemeInfo[] = [];
  papers: PaperInfo[] = [];
  themeId: string = 'default-fresh';
  paperId: string = 'blank';
  picker: PickerKind = PickerKind.None;

  // —— 书写工具 ——
  penSlots: PenSlot[] = defaultPenSlots();
  penTool: number = 0;
  /** 橡皮：point 精准擦 / lasso 圈擦 / stroke 整笔擦（用户 2026-11-05） */
  eraserMode: string = 'point';
  /** 擦头边长（vp） */
  eraserSize: number = 24;
  /** 仅擦荧光笔（第二轮 A8） */
  eraserHlOnly: boolean = false;
  /** 荧光笔置底：荧光笔画在其余笔迹下面（第二轮 A8，默认开） */
  hlBelow: boolean = true;
  /** 套索形状：free 自由 / rect 矩形（第二轮 A5） */
  lassoMode: string = 'free';
  /** 压感灵敏度 0–100（50 = 原样，第二轮 A8） */
  pressureSens: number = 50;
  /** 荧光笔直线绘制（第二轮 A8） */
  hlStraight: boolean = false;
  penColor: string = '#2C2F36';
  /** 内容区左下角显示帧率 / 落笔延迟（设置 → 开发者，实测用） */
  showStats: boolean = false;
  /** 开发者选项已打开（设置 → 关于 → 连点版本号 7 次；07 R7：调试用的东西平时不出现） */
  devMode: boolean = false;
  /** 手指也能书写（默认关：手指平移 / 缩放 / 点选） */
  fingerInk: boolean = false;
  /** 手写笔记的书写后端：'penkit'（默认，系统 Pen Kit 手写套件）| 'engine'（自研 C 层 + GPU 路径，仅保留作备选，见 手写方案.md） */
  inkBackend: string = 'penkit';

  // —— 提示 ——
  toast: string = '';

  /** 当前打开的是导图 / 学习集（右侧导图，左侧可展开手写栏） */
  mapOpened(): boolean {
    const n: NoteMeta | undefined = this.openedNote();
    return n !== undefined && (n.kind === NoteKind.Map || n.kind === NoteKind.StudySet);
  }

  /** 当前打开的是 Pen Kit 手写笔记（自带工具栏，不显示我们的笔刷盘） */
  penKitInkOpened(): boolean {
    const n: NoteMeta | undefined = this.openedNote();
    return n !== undefined && n.kind === NoteKind.Ink && this.inkBackend === 'penkit';
  }

  openedNote(): NoteMeta | undefined {
    if (this.openedId.length === 0) {
      return undefined;
    }
    for (const n of this.notes) {
      if (n.id === this.openedId) {
        return n;
      }
    }
    return undefined;
  }

  /** 平板侧栏此时是否浮在内容上（窄屏 / 竖屏） */
  sidebarFloats(): boolean {
    return this.widthVp > 0 && this.widthVp < SIDEBAR_EMBED_MIN;
  }

  notebook(id: string): NotebookInfo | undefined {
    for (const nb of this.notebooks) {
      if (nb.id === id) {
        return nb;
      }
    }
    return undefined;
  }

  folder(id: string): FolderInfo | undefined {
    for (const f of this.folders) {
      if (f.id === id) {
        return f;
      }
    }
    return undefined;
  }

  /** 某笔记本某层下的子文件夹 */
  childFolders(notebookId: string, parentId: string): FolderInfo[] {
    const out: FolderInfo[] = [];
    for (const f of this.folders) {
      if (f.notebookId === notebookId && f.parentId === parentId) {
        out.push(f);
      }
    }
    return out;
  }

  /** 某笔记本某层下的笔记（不含子文件夹里的） */
  notesIn(notebookId: string, folderId: string): NoteMeta[] {
    const out: NoteMeta[] = [];
    for (const n of this.notes) {
      if (n.notebookId === notebookId && n.folderId === folderId) {
        out.push(n);
      }
    }
    return out;
  }

  tag(id: string): TagInfo | undefined {
    for (const t of this.tags) {
      if (t.id === id) {
        return t;
      }
    }
    return undefined;
  }

  /** 一篇笔记的标签（按名称序） */
  tagsOf(noteId: string): TagInfo[] {
    const ids: string[] | undefined = this.noteTagIds[noteId];
    const out: TagInfo[] = [];
    if (ids === undefined) {
      return out;
    }
    for (const id of ids) {
      const t: TagInfo | undefined = this.tag(id);
      if (t !== undefined) {
        out.push(t);
      }
    }
    return out;
  }

  /** 打了某个标签的笔记（按修改时间倒序） */
  notesWithTag(tagId: string): NoteMeta[] {
    const out: NoteMeta[] = [];
    for (const n of this.notes) {
      const ids: string[] | undefined = this.noteTagIds[n.id];
      if (ids !== undefined && ids.indexOf(tagId) >= 0) {
        out.push(n);
      }
    }
    out.sort((a: NoteMeta, b: NoteMeta) => b.updated - a.updated);
    return out;
  }

  /** 按当前排序方式排（置顶永远在前） */
  sorted(list: NoteMeta[]): NoteMeta[] {
    const out: NoteMeta[] = list.slice();
    const mode: SortMode = this.sortMode;
    out.sort((a: NoteMeta, b: NoteMeta) => {
      if (a.pinned !== b.pinned) {
        return a.pinned ? -1 : 1;
      }
      if (mode === SortMode.Title) {
        return a.title.localeCompare(b.title, 'zh-Hans-CN');
      }
      if (mode === SortMode.Created) {
        return b.created - a.created;
      }
      return b.updated - a.updated;
    });
    return out;
  }

  /** 当前文件夹的路径（根 → 当前），面包屑用 */
  folderPath(): FolderInfo[] {
    const out: FolderInfo[] = [];
    let id: string = this.folderId;
    let guard: number = 0;
    while (id.length > 0 && guard < 16) {
      const f: FolderInfo | undefined = this.folder(id);
      if (f === undefined) {
        break;
      }
      out.unshift(f);
      id = f.parentId;
      guard++;
    }
    return out;
  }

  /** 当前笔记是否挂了文档（决定内容区是否左右分栏） */
  hasDoc(): boolean {
    const n: NoteMeta | undefined = this.openedNote();
    return n !== undefined && n.docs.length > 0;
  }

  isPc(): boolean {
    return this.layout === LayoutMode.Desktop;
  }

  /** 触控热区：手机 / 平板 44，PC 28（设计规范 2.4） */
  touch(): boolean {
    return this.layout !== LayoutMode.Desktop;
  }

  snapSplit(ratio: number): number {
    let best: number = SPLIT_SNAPS[0];
    let dist: number = 2;
    for (const s of SPLIT_SNAPS) {
      const d: number = Math.abs(s - ratio);
      if (d < dist) {
        dist = d;
        best = s;
      }
    }
    return best;
  }
}
