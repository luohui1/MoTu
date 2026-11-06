/*
 * 外壳动作接口：布局组件只调用这些方法，不直接碰文件系统 / 引擎 / 系统 API。
 * 实现见 model/AppController.ets。
 */
import { NoteKind } from '../workspace/NoteMeta';
import { HomeSection, NameDialogKind, ViewMode } from './AppModel';
import { EngineSink } from '../engine/EngineSink';
import { BrushKind } from '../design/PenDock';

export interface AppActions {
  /** 打开"新建"五选一菜单 */
  startNew(): void;
  /** 在菜单里选了类型（思维导图笔记 → 进入输入标题；学习集 → 先选 PDF） */
  chooseKind(kind: NoteKind): void;
  /** 标题对话框确认 */
  confirmTitle(title: string): void;
  cancelNew(): void;

  openNote(id: string): void;
  /** 鸿蒙电脑：在新窗口打开（specified 多实例） */
  openInNewWindow(id: string): void;
  closeNote(): void;
  /** 顶栏标签：关掉一个打开着的笔记（关的是当前笔记时切到相邻标签，没有了就回首页） */
  closeTab(id: string): void;
  renameNote(id: string, title: string): void;
  deleteNote(id: string): void;
  reloadNotes(): void;

  /** 给当前笔记挂一份 PDF（没有打开笔记时等同于新建学习集） */
  importPdf(): void;

  setView(mode: ViewMode): void;
  setSplit(ratio: number): void;
  undo(): void;
  redo(): void;

  openGallery(): void;
  showToast(msg: string): void;

  /** 新建菜单里"思维导图笔记 → 从模板创建" */
  chooseTemplate(templateId: string): void;
  /** 沙盒素材目录（motu_engine_new 的 assets_root） */
  assetsRoot(): string;
  /** 笔记数据文件路径（motu_engine_open_map_note 的 path） */
  notePath(noteId: string): string;
  /** EngineView 打开引擎后调用：新建的笔记按类型 / 模板初始化内容，再同步主题与笔刷 */
  initNewNote(noteId: string, handle: number): void;
  /** 笔刷盘选择 */
  selectTool(tool: number): void;
  selectColor(color: string): void;
  setSlotWidth(slot: number, width: number): void;
  setSlotPressure(slot: number, on: boolean): void;
  /** 橡皮模式（point / lasso / stroke）与擦头大小（vp），同时拿起橡皮 */
  setEraser(mode: string, size: number): void;
  /** 橡皮只擦荧光笔（同时拿起橡皮） */
  setEraserHlOnly(on: boolean): void;
  /** 荧光笔置底（画在其余笔迹下面） */
  setHlBelow(on: boolean): void;
  /** 压感灵敏度 0–100（钢笔 / 铅笔 / 毛笔等有压感的笔） */
  setPressureSens(v: number): void;
  /** 荧光笔直线绘制 */
  setHlStraight(on: boolean): void;
  /** 套索形状 free / rect（同时拿起套索） */
  setLassoMode(mode: string): void;
  /** 套索选中后的操作：copy / delete / color（color）/ width、scale（factor）/ attach；返回引擎结果 JSON */
  lassoOp(op: string, color: string, factor: number): string;
  /** 笔参数面板：不透明度 0.1–1 */
  setSlotOpacity(slot: number, opacity: number): void;
  /** 笔参数面板：切换同组笔身（圆珠笔 / 钢笔、马克笔 / 荧光笔） */
  setSlotKind(slot: number, kind: BrushKind): void;
  /** 主题 / 纸张面板 */
  openPicker(kind: number): void;
  closePicker(): void;
  setTheme(themeId: string): void;
  setPaper(paperId: string): void;

  /** EngineView 挂载 / 卸载时登记，外壳的撤销重做等命令经它转发给引擎 */
  registerEngine(noteId: string, sink: EngineSink | undefined): void;
  /** 登记“立即保存”回调（Pen Kit 手写页等）；fn 为 undefined 时注销 */
  registerFlush(key: string, fn: (() => void) | undefined): void;
  /** 立即保存所有打开中的内容（切换 / 关闭笔记、页面隐藏时调用） */
  flushAll(): void;
  /** 手指也能书写 */
  setFingerInk(on: boolean): void;

  // —— 组织（文档/04 1.1、2.1–2.2）——
  /** 侧栏：首页 / 最近 / 收藏 / 回收站（会关闭正在编辑的笔记） */
  openSection(section: HomeSection): void;
  /** 进入笔记本（folderId 空 = 根） */
  openNotebook(notebookId: string, folderId: string): void;
  /** 新建笔记会存到哪（"笔记本 › 文件夹"），新建对话框里显示 */
  newNoteLocation(): string;
  /** 打开名称对话框：新建 / 重命名笔记本、文件夹、笔记 */
  askName(kind: NameDialogKind, targetId: string): void;
  confirmName(value: string, color: string): void;
  cancelName(): void;
  deleteNotebook(id: string): void;
  deleteFolder(id: string): void;
  toggleStar(noteId: string): void;
  togglePin(noteId: string): void;
  /** 打开"移动到…"面板 */
  startMove(noteId: string): void;
  moveNoteTo(notebookId: string, folderId: string): void;
  cancelMove(): void;
  restoreNote(id: string): void;
  purgeNote(id: string): void;
  emptyTrash(): void;

  // —— 第二轮 C 组：搜索 / 标签 / 多选 / 导出 / 设置 / 模板中心（文档/06 第 1 节 C 表）——
  /** 进搜索页（侧栏搜索框、顶栏放大镜、手机页搜索按钮都来这里） */
  openSearch(): void;
  /** 执行搜索（页面已做 300 ms 防抖）；结果写进 model.searchHits */
  search(query: string): void;
  /** 从结果打开笔记：同时记一条搜索历史 */
  openSearchHit(noteId: string, query: string): void;
  clearSearchHistory(): void;
  /** 标签页；tagId 空 = 全部标签 */
  openTag(tagId: string): void;
  /** 新建标签（名称对话框带颜色） */
  addTag(name: string, color: string): void;
  deleteTag(tagId: string): void;
  /** 打开"加标签"面板（一篇或多篇） */
  startTagging(noteIds: string[]): void;
  /** 面板里勾 / 取消一个标签（单篇：整体替换；多篇：只加不减） */
  toggleNoteTag(noteId: string, tagId: string): void;
  closeTagging(): void;
  /** 多选批量 */
  deleteNotes(ids: string[]): void;
  restoreNotes(ids: string[]): void;
  purgeNotes(ids: string[]): void;
  starNotes(ids: string[], on: boolean): void;
  startMoveMany(ids: string[]): void;
  setSortMode(mode: string): void;
  /** 导出 / 分享当前打开的笔记：弹系统操作菜单选格式（导图：PNG / OPML / PDF；手写 / 富文本：图片 / PDF） */
  exportNote(noteId: string): void;
  /** 设置页 */
  openSettings(): void;
  setPenDoubleTap(mode: string): void;
  setStylusOnly(on: boolean): void;
  setAppearance(mode: string): void;
  /** 设置 → 关于 → 连点版本号 7 次：打开开发者选项（记住） */
  unlockDevMode(): void;
  /** 模板中心；"手写纸张 → 使用" = 新建手写笔记并把纸张 id 存进 NoteMeta.paper */
  openTemplates(): void;
  newInkWithPaper(paperId: string): void;
  /** 改某篇手写笔记的纸张（pen-strokes 手写页“页面设置”调；空串 = 用全局纸张） */
  setNotePaper(noteId: string, paperId: string): void;
}
