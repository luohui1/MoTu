/*
 * AppActions 的实现：布局组件 → 这里 → 模型 / 工作空间 / 引擎 / 系统 API。
 * 依据：
 *   多实例启动 startAbility + want.parameters：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-inner-application-uiabilitycontext
 *   promptAction（Toast / 对话框）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-uicontext-promptaction
 *   router：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-uicontext-router
 */
import { common, ConfigurationConstant, Want } from '@kit.AbilityKit';
import nativeEngine from 'libmotu_native.so';
import { BusinessError } from '@kit.BasicServicesKit';
import { promptAction } from '@kit.ArkUI';
import { AppActions } from './AppActions';
import { AppModel, HomeSection, NameDialogKind, NewFlowStage, OPEN_TABS_MAX, PickerKind, SortMode, ViewMode } from './AppModel';
import { DocRef, FolderInfo, NotebookInfo, NoteKind, NoteMeta } from '../workspace/NoteMeta';
import { Workspace } from '../workspace/Workspace';
import { DEFAULT_NOTEBOOK, NoteStore, TagInfo } from '../workspace/NoteStore';
import {
  KEY_APPEARANCE, KEY_DEV_MODE, KEY_PEN_DOUBLE_TAP, KEY_SORT_MODE, KEY_STYLUS_ONLY, SettingsStore
} from '../organize/SettingsStore';
import { ExportResult, ExportService } from '../organize/ExportService';
import { PdfImport } from '../workspace/PdfImport';
import { EngineSink } from '../engine/EngineSink';
import { EngineCommands } from '../engine/EngineCommands';
import { AssetCatalog, PaperInfo } from '../engine/AssetCatalog';
import { AssetsInstaller } from '../engine/AssetsInstaller';
import {
  BrushKind, cloneSlot, PenSlot, TOOL_ERASER, TOOL_HAND, TOOL_LASER, TOOL_LASSO, TOOL_SELECT
} from '../design/PenDock';
import { inkColor, penSpec } from '../design/PenCatalog';
import { Motion } from '../design/Tokens';
import { Log } from '../common/Log';
import { StoreKeys, WantKeys } from '../common/WantKeys';

/** 性能基线自测笔记的标题（tools/perf-baseline.ps1） */
const PERF_NOTE_TITLE: string = '性能基线';

/** 新建笔记的初始化说明：EngineView 打开引擎后按它生成内容 */
class NewNoteSpec {
  kind: NoteKind = NoteKind.Map;
  title: string = '';
  templateId: string = '';
}

export class AppController implements AppActions {
  private model: AppModel;
  private uiContext: UIContext;
  private context: common.UIAbilityContext;
  private storage: LocalStorage;
  private workspace: Workspace;
  /** 笔记组织数据（relationalStore），start() 打开后才有 */
  private store?: NoteStore;
  private pdf: PdfImport;
  /** 学习集新建流程里已选好的 PDF uri */
  private pendingPdfUri: string = '';
  /** 模板中心“手写纸张 → 使用”选好的纸张 id，createNote 时写进 NoteMeta.paper */
  private pendingPaper: string = '';
  private engines: Map<string, EngineSink> = new Map<string, EngineSink>();
  private flushers: Map<string, () => void> = new Map<string, () => void>();
  private pendingSpecs: Map<string, NewNoteSpec> = new Map<string, NewNoteSpec>();
  /** 只用来列模板 / 主题的引擎实例（不绑定 Surface） */
  private catalogHandle: number = 0;
  /** 设置（preferences）与导出（C3 / C5） */
  private settings: SettingsStore;
  private exporter: ExportService;
  /** 正在弹导出菜单 / 生成文件（防连点） */
  private exporting: boolean = false;

  constructor(model: AppModel, uiContext: UIContext, context: common.UIAbilityContext, storage: LocalStorage) {
    this.model = model;
    this.uiContext = uiContext;
    this.context = context;
    this.storage = storage;
    this.workspace = new Workspace(context.filesDir);
    this.pdf = new PdfImport(context, this.workspace);
    this.settings = new SettingsStore(context);
    this.exporter = new ExportService(context, uiContext);
    this.loadSettings();
  }

  /** 启动时读设置（外观立即生效） */
  private loadSettings(): void {
    this.model.penDoubleTap = this.settings.getString(KEY_PEN_DOUBLE_TAP, 'eraser');
    this.model.stylusOnly = this.settings.getBool(KEY_STYLUS_ONLY, false);
    this.model.appearance = this.settings.getString(KEY_APPEARANCE, 'system');
    this.model.sortMode = AppController.sortModeOf(this.settings.getString(KEY_SORT_MODE, SortMode.Updated));
    this.model.searchHistory = this.settings.searchHistory();
    this.model.devMode = this.settings.getBool(KEY_DEV_MODE, false);
    this.applyAppearance(this.model.appearance);
  }

  private static sortModeOf(s: string): SortMode {
    switch (s) {
      case SortMode.Created:
        return SortMode.Created;
      case SortMode.Title:
        return SortMode.Title;
      default:
        return SortMode.Updated;
    }
  }

  // ---------------- 素材（素材/README.md：外壳不自带模板 / 主题 / 纸张 / 图标） ----------------

  /** 启动时调用：rawfile → 沙盒，再经引擎接口读取模板与主题列表 */
  initAssets(): void {
    this.model.assetsRoot = AssetsInstaller.install(this.context);
    this.model.papers = AssetCatalog.listPapers(this.model.assetsRoot);
    if (nativeEngine === undefined || nativeEngine.engineNew === undefined) {
      return;  // Previewer
    }
    this.catalogHandle = nativeEngine.engineNew(this.model.assetsRoot);
    if (this.catalogHandle !== 0) {
      this.model.templates = AssetCatalog.parseTemplates(nativeEngine.listTemplates(this.catalogHandle));
      this.model.themes = AssetCatalog.parseThemes(nativeEngine.listThemes(this.catalogHandle));
    }
    Log.i(`素材：模板 ${this.model.templates.length} 组，主题 ${this.model.themes.length} 套，纸张 ${this.model.papers.length} 种`);
  }

  /** 启动：打开笔记数据库（第一次会迁移旧版笔记），清理过期的回收站，再读列表 */
  async start(): Promise<void> {
    this.model.loading = true;
    this.store = await NoteStore.open(this.context, this.workspace);
    if (this.store === undefined) {
      this.showToast('笔记数据库打开失败');
    } else {
      for (const id of this.store.expired()) {
        this.workspace.remove(id);
        this.store.purge(id);
      }
      // 搜索索引：把落后于修改时间的笔记补上（第一次启动是全部）
      const n: number = this.store.reindexStale(this.workspace);
      if (n > 0) {
        Log.i(`搜索索引：重建 ${n} 篇`);
      }
      this.model.searchBackend = this.store.searchBackend();
    }
    this.reloadNotes();
    this.retireLegacyNotes();
  }

  /**
   * 07 打磨清单 2.1：产品只留手写和导图（2026-11-06 用户决定富文本彻底不做），
   * 旧的富文本 / 画布笔记启动时移进回收站（30 天内可恢复）并提示一次；移走后列表里不再出现，下次启动不会再提示。
   */
  private retireLegacyNotes(): void {
    const ids: string[] = this.model.notes
      .filter((n: NoteMeta) => n.kind === NoteKind.Rich || n.kind === NoteKind.Canvas)
      .map((n: NoteMeta) => n.id);
    if (ids.length === 0 || this.store === undefined) {
      return;
    }
    this.model.openTabs = this.model.openTabs.filter((t: string) => ids.indexOf(t) < 0);
    this.store.softDeleteMany(ids);
    this.reloadNotes();
    Log.i(`旧富文本 / 画布笔记移进回收站 ${ids.length} 篇`);
    this.showToast(`${ids.length} 篇旧的富文本 / 画布笔记已移到回收站，30 天内可恢复`);
  }

  ready(): boolean {
    return this.store !== undefined;
  }

  dispose(): void {
    if (this.catalogHandle !== 0) {
      nativeEngine.engineFree(this.catalogHandle);
      this.catalogHandle = 0;
    }
  }

  assetsRoot(): string {
    return this.model.assetsRoot;
  }

  notePath(noteId: string): string {
    return this.workspace.noteDbPath(noteId);
  }

  initNewNote(noteId: string, handle: number): void {
    const spec: NewNoteSpec | undefined = this.pendingSpecs.get(noteId);
    if (spec !== undefined) {
      this.pendingSpecs.delete(noteId);
      if (spec.templateId.length > 0) {
        if (nativeEngine.newMapFromTemplate(handle, spec.templateId, spec.title) !== 0) {
          this.showToast(`模板创建失败：${nativeEngine.lastError(handle)}`);
          nativeEngine.newMapNote(handle, spec.title);
        }
      } else if (spec.kind === NoteKind.Map && spec.title === PERF_NOTE_TITLE) {
        // 调试：性能基线笔记（文档/06 D6）建好就铺 1000 张卡片 + 1500 条线
        nativeEngine.newMapNote(handle, spec.title);
        nativeEngine.applyCommand(handle, EngineCommands.debugFill(1000, 1500));
      } else if (spec.kind === NoteKind.Map || spec.kind === NoteKind.StudySet) {
        const initTitle: string = (spec.title === '未命名' || spec.title === '未命名导图') ? '' : spec.title;
        nativeEngine.newMapNote(handle, initTitle);
      } else {
        // 富文本 / 手写 / 画布：命令协议提议的 new_note（引擎不支持时返回 unknown cmd，内容先空着）
        nativeEngine.applyCommand(handle, EngineCommands.newNote(spec.kind, spec.title));
      }
    }
    nativeEngine.setTheme(handle, this.model.themeId, this.isDark());
    nativeEngine.applyCommand(handle, EngineCommands.setPaper(this.model.paperId));
    this.pushTool(handle);
  }

  private isDark(): boolean {
    try {
      return this.context.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    } catch (e) {
      return false;
    }
  }

  // ---------------- 笔刷 ----------------

  selectTool(tool: number): void {
    this.model.penTool = tool;
    const h: number = this.activeHandle();
    if (h !== 0) {
      this.pushTool(h);
    }
  }

  selectColor(color: string): void {
    this.model.penColor = color;
    if (this.model.penTool < this.model.penSlots.length) {
      // 颜色点改当前笔刷槽的颜色，其余参数（压感、不透明度）保留；换下来的颜色进“最近色”
      const slots: PenSlot[] = this.model.penSlots.slice();
      const old: PenSlot = slots[this.model.penTool];
      const next: PenSlot = cloneSlot(old);
      next.color = color;
      if (old.color !== color) {
        const recent: string[] = [old.color];
        for (const c of old.recent) {
          if (c !== color && c !== old.color && recent.length < 5) {
            recent.push(c);
          }
        }
        next.recent = recent;
      }
      slots[this.model.penTool] = next;
      this.model.penSlots = slots;
    }
    const h: number = this.activeHandle();
    if (h !== 0) {
      this.pushTool(h);
    }
  }

  setSlotWidth(slot: number, width: number): void {
    this.updateSlot(slot, (old: PenSlot) => {
      const next: PenSlot = cloneSlot(old);
      next.width = width;
      return next;
    });
  }

  setEraser(mode: string, size: number): void {
    this.model.eraserMode = mode;
    this.model.eraserSize = Math.round(Math.min(80, Math.max(8, size)));
    this.selectTool(TOOL_ERASER);
  }

  setEraserHlOnly(on: boolean): void {
    this.model.eraserHlOnly = on;
    this.selectTool(TOOL_ERASER);
  }

  setLassoMode(mode: string): void {
    this.model.lassoMode = mode === 'rect' ? 'rect' : 'free';
    this.selectTool(TOOL_LASSO);
  }

  lassoOp(op: string, color: string, factor: number): string {
    const h: number = this.activeHandle();
    return h === 0 ? '' : nativeEngine.applyCommand(h, EngineCommands.lassoOp(op, color, factor));
  }

  setHlBelow(on: boolean): void {
    this.model.hlBelow = on;
    this.pushInkOptions();
  }

  setPressureSens(v: number): void {
    this.model.pressureSens = Math.round(Math.min(100, Math.max(0, v)));
    this.pushInkOptions();
  }

  setHlStraight(on: boolean): void {
    this.model.hlStraight = on;
    this.pushInkOptions();
  }

  private pushInkOptions(): void {
    const h: number = this.activeHandle();
    if (h !== 0) {
      nativeEngine.applyCommand(h,
        EngineCommands.setInkOptions(this.model.hlBelow, this.model.pressureSens, this.model.hlStraight));
    }
  }

  setSlotPressure(slot: number, on: boolean): void {
    this.updateSlot(slot, (old: PenSlot) => {
      const next: PenSlot = cloneSlot(old);
      next.pressure = on;
      return next;
    });
  }

  setSlotOpacity(slot: number, opacity: number): void {
    this.updateSlot(slot, (old: PenSlot) => {
      const next: PenSlot = cloneSlot(old);
      next.opacity = Math.min(1, Math.max(0.1, opacity));
      return next;
    });
  }

  /** 面板里切换同组笔身（圆珠笔 ⇄ 钢笔、马克笔 ⇄ 荧光笔）：粗细保持，不透明度 / 压感取新笔的默认 */
  setSlotKind(slot: number, kind: BrushKind): void {
    this.updateSlot(slot, (old: PenSlot) => {
      const next: PenSlot = cloneSlot(old);
      next.kind = kind;
      next.pressure = penSpec(kind).pressure;
      next.opacity = penSpec(kind).opacity;
      return next;
    });
  }

  private updateSlot(slot: number, fn: (old: PenSlot) => PenSlot): void {
    if (slot < 0 || slot >= this.model.penSlots.length) {
      return;
    }
    const slots: PenSlot[] = this.model.penSlots.slice();
    slots[slot] = fn(slots[slot]);
    this.model.penSlots = slots;
    const h: number = this.activeHandle();
    if (h !== 0 && this.model.penTool === slot) {
      this.pushTool(h);
    }
  }

  private pushTool(handle: number): void {
    // 笔迹选项随工具一起下发：原生层（书写中的那一笔）和引擎（落盘）都要拿到同一组灵敏度 / 直线 / 置底
    nativeEngine.applyCommand(handle,
      EngineCommands.setInkOptions(this.model.hlBelow, this.model.pressureSens, this.model.hlStraight));
    const t: number = this.model.penTool;
    if (t === TOOL_HAND) {
      nativeEngine.applyCommand(handle, EngineCommands.setTool('hand'));
    } else if (t === TOOL_SELECT) {
      nativeEngine.applyCommand(handle, EngineCommands.setTool('select'));
    } else if (t === TOOL_ERASER) {
      nativeEngine.applyCommand(handle, EngineCommands.setTool('eraser'));
      nativeEngine.applyCommand(handle,
        EngineCommands.setEraser(this.model.eraserMode, this.model.eraserSize, this.model.eraserHlOnly));
    } else if (t === TOOL_LASER) {
      nativeEngine.applyCommand(handle, EngineCommands.setTool('laser'));
    } else if (t === TOOL_LASSO) {
      nativeEngine.applyCommand(handle, EngineCommands.setTool('lasso'));
      nativeEngine.applyCommand(handle, EngineCommands.setLasso(this.model.lassoMode));
    } else if (t < this.model.penSlots.length) {
      const slot: PenSlot = this.model.penSlots[t];
      nativeEngine.applyCommand(handle, EngineCommands.setTool('pen'));
      // 关掉压感的钢笔 / 铅笔按圆珠笔（恒定宽度）下发；马克笔等宽，半透明在颜色里；
      // 针管笔 / 毛笔 / 书法笔原样下发（引擎 stub/brush.h 按笔型算宽度）
      let brush: string = slot.kind.toString();
      if ((slot.kind === BrushKind.Fountain || slot.kind === BrushKind.Pencil) && !slot.pressure) {
        brush = 'ballpoint';
      }
      nativeEngine.applyCommand(handle, EngineCommands.setBrush(brush, inkColor(slot.color, slot.opacity), slot.width));
    }
  }

  private activeHandle(): number {
    const sink: EngineSink | undefined = this.engines.get(this.model.openedId);
    return sink === undefined ? 0 : sink.handleId();
  }

  // ---------------- 主题 / 纸张 ----------------

  openPicker(kind: number): void {
    if (kind === PickerKind.Theme) {
      this.model.picker = PickerKind.Theme;
    } else if (kind === PickerKind.Paper) {
      this.model.picker = PickerKind.Paper;
    } else {
      this.model.picker = PickerKind.None;
    }
  }

  closePicker(): void {
    this.model.picker = PickerKind.None;
  }

  setTheme(themeId: string): void {
    this.model.themeId = themeId;
    const h: number = this.activeHandle();
    if (h !== 0 && nativeEngine.setTheme(h, themeId, this.isDark()) !== 0) {
      this.showToast(`主题加载失败：${nativeEngine.lastError(h)}`);
    }
  }

  setPaper(paperId: string): void {
    this.model.paperId = paperId;
    const h: number = this.activeHandle();
    if (h !== 0) {
      nativeEngine.applyCommand(h, EngineCommands.setPaper(paperId));
    }
  }

  // ---------------- 新建流程（PRD 3.1） ----------------

  startNew(): void {
    this.model.newTitle = '';
    this.model.newDocName = '';
    this.pendingPdfUri = '';
    this.model.newTemplateId = '';
    this.uiContext.animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.model.newFlow = NewFlowStage.Menu;
    });
  }

  chooseKind(kind: NoteKind): void {
    this.model.newKind = kind;
    if (kind === NoteKind.StudySet) {
      // 学习集：先选 PDF，再用文件名作默认标题
      this.model.newFlow = NewFlowStage.Closed;
      this.pickPdfForNew();
      return;
    }
    this.model.newTitle = '';
    this.model.newDocName = '';
    this.model.newTemplateId = '';
    if (kind === NoteKind.Ink || kind === NoteKind.Map) {
      // 一步直建，免弹标题确认框；进入后在顶栏或根卡片原地改名
      this.confirmTitle(kind === NoteKind.Map ? '未命名导图' : '未命名');
      return;
    }
    this.model.newFlow = NewFlowStage.Title;
  }

  chooseTemplate(templateId: string): void {
    this.model.newKind = NoteKind.Map;
    if (templateId.length === 0) {
      // 打开模板列表
      this.model.newFlow = NewFlowStage.Template;
      return;
    }
    let name: string = '';
    for (const g of this.model.templates) {
      for (const t of g.items) {
        if (t.id === templateId) {
          name = t.name;
        }
      }
    }
    this.model.newFlow = NewFlowStage.Closed;
    this.pendingPdfUri = '';
    this.model.newTemplateId = '';
    this.createNote(NoteKind.Map, name.length > 0 ? name : '思维导图', '', templateId);
  }

  private async pickPdfForNew(): Promise<void> {
    const uri: string | undefined = await this.pdf.pick();
    if (uri === undefined) {
      return;
    }
    this.pendingPdfUri = uri;
    const name: string = PdfImport.displayName(uri);
    this.model.newDocName = name;
    this.model.newTitle = PdfImport.titleFromName(name);
    this.model.newKind = NoteKind.StudySet;
    this.model.newFlow = NewFlowStage.Title;
  }

  confirmTitle(title: string): void {
    const kind: NoteKind = this.model.newKind;
    const uri: string = this.pendingPdfUri;
    const templateId: string = this.model.newTemplateId;
    this.pendingPdfUri = '';
    this.model.newTemplateId = '';
    this.model.newFlow = NewFlowStage.Closed;
    this.createNote(kind, title, uri, templateId);
  }

  cancelNew(): void {
    this.pendingPdfUri = '';
    this.pendingPaper = '';
    this.uiContext.animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.model.newFlow = NewFlowStage.Closed;
    });
  }

  /** 新建落在哪：在某个笔记本里就放进它（当前文件夹），否则放"我的笔记"根下（文档/04 2.3） */
  newNoteLocation(): string {
    if (this.model.section === HomeSection.Notebook && this.model.notebook(this.model.notebookId) !== undefined) {
      const nb: NotebookInfo | undefined = this.model.notebook(this.model.notebookId);
      const path: string[] = [nb === undefined ? '' : nb.name];
      for (const f of this.model.folderPath()) {
        path.push(f.name);
      }
      return path.join(' › ');
    }
    const def: NotebookInfo | undefined = this.model.notebook(DEFAULT_NOTEBOOK);
    return def === undefined ? '我的笔记' : def.name;
  }

  private async createNote(kind: NoteKind, title: string, pdfUri: string, templateId: string): Promise<void> {
    try {
      const meta: NoteMeta = this.workspace.create(kind, title, []);
      if (this.model.section === HomeSection.Notebook && this.model.notebook(this.model.notebookId) !== undefined) {
        meta.notebookId = this.model.notebookId;
        meta.folderId = this.model.folderId;
      } else {
        meta.notebookId = DEFAULT_NOTEBOOK;
      }
      // 模板中心“手写纸张”选的纸张：只对手写笔记有意义
      if (kind === NoteKind.Ink && this.pendingPaper.length > 0) {
        meta.paper = this.pendingPaper;
      }
      this.pendingPaper = '';
      this.store?.insertNote(meta);
      const spec: NewNoteSpec = new NewNoteSpec();
      spec.kind = kind;
      spec.title = title;
      spec.templateId = templateId;
      this.pendingSpecs.set(meta.id, spec);
      if (pdfUri.length > 0) {
        const doc: DocRef = await this.pdf.adopt(pdfUri, meta.id);
        meta.docs = [doc];
        this.store?.updateNote(meta, false);
        if (!doc.persisted && doc.localCopy.length === 0) {
          this.showToast('PDF 未能保存访问权限，下次打开可能需要重新选择');
        }
      }
      this.reloadNotes();
      this.openNote(meta.id);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`新建笔记失败 ${err.code} ${err.message}`);
      this.showToast('新建失败，请重试');
    }
  }

  // ---------------- 打开 / 关闭 ----------------

  openNote(id: string): void {
    this.flushAll();
    const note: NoteMeta | undefined = this.find(id);
    if (note === undefined) {
      this.showToast('找不到这篇笔记');
      return;
    }
    this.model.selectedId = id;
    this.model.sidebarOpen = false;
    this.model.viewMode = ViewMode.Map;
    this.model.splitRatio = note.docs.length > 0 ? 0.5 : this.model.splitRatio;
    this.model.openedId = id;
    this.addTab(id);
    this.storage.set<string>(StoreKeys.CURRENT_NOTE, id);
    if (note.docs.length > 0) {
      this.activateDocs(note);
    }
  }

  private async activateDocs(note: NoteMeta): Promise<void> {
    for (const d of note.docs) {
      const ok: boolean = await this.pdf.activate(d);
      if (!ok) {
        this.showToast(`无法访问"${d.name}"，请重新导入`);
      }
    }
  }

  /** 鸿蒙电脑多窗口：带 motu.noteId 启动 EntryAbility，AbilityStage.onAcceptWant 按 id 分配 / 复用窗口 */
  openInNewWindow(id: string): void {
    const params: Record<string, Object> = {};
    params[WantKeys.NOTE_ID] = id;
    const want: Want = {
      bundleName: this.context.abilityInfo.bundleName,
      abilityName: 'EntryAbility',
      parameters: params
    };
    this.context.startAbility(want).catch((e: BusinessError) => {
      Log.e(`新窗口打开失败 ${e.code} ${e.message}`);
      this.showToast('无法在新窗口打开');
    });
  }

  /** 记进顶栏标签：已在就不动；超出上限时去掉最早打开、且不是当前的那个 */
  private addTab(id: string): void {
    if (this.model.openTabs.indexOf(id) >= 0) {
      return;
    }
    const tabs: string[] = this.model.openTabs.slice();
    tabs.push(id);
    while (tabs.length > OPEN_TABS_MAX) {
      const drop: number = tabs[0] === id ? 1 : 0;
      tabs.splice(drop, 1);
    }
    this.model.openTabs = tabs;
  }

  closeTab(id: string): void {
    const i: number = this.model.openTabs.indexOf(id);
    if (i < 0) {
      return;
    }
    const tabs: string[] = this.model.openTabs.slice();
    tabs.splice(i, 1);
    this.model.openTabs = tabs;
    if (this.model.openedId !== id) {
      return;
    }
    if (tabs.length > 0) {
      this.openNote(tabs[Math.min(i, tabs.length - 1)]);
    } else {
      this.closeNote();
    }
  }

  closeNote(): void {
    this.flushAll();
    // 回到笔记所在的位置：改动过的笔记排到"最近"前面；顺手重建这篇的搜索索引（卡片文字从存盘文件读）
    if (this.model.openedId.length > 0) {
      this.store?.touch(this.model.openedId);
      const closed: NoteMeta | undefined = this.store?.get(this.model.openedId);
      if (closed !== undefined) {
        this.store?.reindex(this.workspace, closed);
      }
    }
    this.model.openedId = '';
    this.model.sidebarOpen = !this.model.sidebarFloats();
    this.storage.set<string>(StoreKeys.CURRENT_NOTE, '');
    this.reloadNotes();
  }

  renameNote(id: string, title: string): void {
    const note: NoteMeta | undefined = this.store?.get(id);
    if (note === undefined) {
      return;
    }
    note.title = title;
    this.store?.updateNote(note, true);
    this.store?.reindex(this.workspace, note);
    // 导图笔记的根节点标题 = 笔记标题（交给引擎；根节点 id 约定为 "$root"）
    this.engines.get(id)?.send(EngineCommands.setTitle('$root', title));
    this.reloadNotes();
  }

  /** 删除 = 移进回收站（30 天内可恢复），不弹确认 */
  deleteNote(id: string): void {
    if (this.model.openedId === id) {
      this.closeNote();
    }
    if (this.model.openTabs.indexOf(id) >= 0) {
      this.model.openTabs = this.model.openTabs.filter((t: string) => t !== id);
    }
    this.store?.softDelete(id);
    this.reloadNotes();
    this.showToast('已移到回收站，30 天内可恢复');
  }

  reloadNotes(): void {
    this.model.loading = true;
    try {
      if (this.store !== undefined) {
        this.model.notes = this.store.notes();
        this.model.notebooks = this.store.notebooks();
        this.model.folders = this.store.folders();
        this.model.trash = this.model.section === HomeSection.Trash ? this.store.trash() : [];
        this.model.tags = this.store.tags();
        this.model.noteTagIds = this.store.noteTags();
      }
    } catch (e) {
      Log.e(`读取笔记列表失败 ${JSON.stringify(e)}`);
      this.model.notes = [];
    }
    this.model.loading = false;
  }

  // ---------------- 组织：分区 / 笔记本 / 文件夹 / 回收站（文档/04 1.1、2.1–2.2） ----------------

  openSection(section: HomeSection): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = section;
    this.model.notebookId = '';
    this.model.folderId = '';
    if (section === HomeSection.Trash) {
      this.reloadNotes();
    }
    this.closeFloatingSidebar();
  }

  /** 竖屏侧栏是浮层：在里面选完分区 / 笔记本就收起，露出内容 */
  private closeFloatingSidebar(): void {
    if (this.model.sidebarFloats()) {
      this.model.sidebarOpen = false;
    }
  }

  openNotebook(notebookId: string, folderId: string): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = HomeSection.Notebook;
    this.model.notebookId = notebookId;
    this.model.folderId = folderId;
    this.closeFloatingSidebar();
  }

  askName(kind: NameDialogKind, targetId: string): void {
    this.model.nameTarget = targetId;
    this.model.nameColor = 'sky';
    this.model.nameValue = '';
    if (kind === NameDialogKind.RenameNotebook) {
      const nb: NotebookInfo | undefined = this.model.notebook(targetId);
      this.model.nameValue = nb === undefined ? '' : nb.name;
      this.model.nameColor = nb === undefined ? 'sky' : nb.cover;
    } else if (kind === NameDialogKind.RenameFolder) {
      const f: FolderInfo | undefined = this.model.folder(targetId);
      this.model.nameValue = f === undefined ? '' : f.name;
    } else if (kind === NameDialogKind.RenameNote) {
      const n: NoteMeta | undefined = this.find(targetId);
      this.model.nameValue = n === undefined ? '' : n.title;
    } else if (kind === NameDialogKind.NewNotebook) {
      const colors: string[] = ['sky', 'rose', 'amber', 'mint', 'violet', 'teal', 'lemon', 'pink'];
      this.model.nameColor = colors[this.model.notebooks.length % colors.length];
    } else if (kind === NameDialogKind.NewTag) {
      const colors: string[] = ['sky', 'rose', 'amber', 'mint', 'violet', 'teal', 'lemon', 'pink'];
      this.model.nameColor = colors[this.model.tags.length % colors.length];
    } else if (kind === NameDialogKind.RenameTag) {
      const t: TagInfo | undefined = this.model.tag(targetId);
      this.model.nameValue = t === undefined ? '' : t.name;
      this.model.nameColor = t === undefined ? 'sky' : t.color;
    }
    this.uiContext.animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.model.nameDialog = kind;
    });
  }

  confirmName(value: string, color: string): void {
    const name: string = value.trim();
    const kind: NameDialogKind = this.model.nameDialog;
    const target: string = this.model.nameTarget;
    this.model.nameDialog = NameDialogKind.None;
    if (name.length === 0 || this.store === undefined) {
      return;
    }
    if (kind === NameDialogKind.NewNotebook) {
      const nb: NotebookInfo = this.store.addNotebook(name, color);
      this.reloadNotes();
      this.openNotebook(nb.id, '');
    } else if (kind === NameDialogKind.RenameNotebook) {
      this.store.updateNotebook(target, name, color);
      this.reloadNotes();
    } else if (kind === NameDialogKind.NewFolder) {
      // 建在当前笔记本的当前文件夹下
      const f: FolderInfo = this.store.addFolder(this.model.notebookId, this.model.folderId, name);
      this.reloadNotes();
      this.openNotebook(f.notebookId, f.id);
    } else if (kind === NameDialogKind.RenameFolder) {
      this.store.renameFolder(target, name);
      this.reloadNotes();
    } else if (kind === NameDialogKind.RenameNote) {
      this.renameNote(target, name);
    } else if (kind === NameDialogKind.NewTag) {
      this.addTag(name, color);
    } else if (kind === NameDialogKind.RenameTag) {
      this.store.updateTag(target, name, color);
      this.reloadNotes();
    }
  }

  cancelName(): void {
    this.uiContext.animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.model.nameDialog = NameDialogKind.None;
    });
  }

  deleteNotebook(id: string): void {
    if (this.store === undefined) {
      return;
    }
    if (!this.store.deleteNotebook(id)) {
      this.showToast('"我的笔记"是默认笔记本，不能删除');
      return;
    }
    if (this.model.notebookId === id) {
      this.openSection(HomeSection.Home);
    }
    this.reloadNotes();
    this.showToast('笔记本及其中的笔记已移到回收站');
  }

  deleteFolder(id: string): void {
    const f: FolderInfo | undefined = this.model.folder(id);
    this.store?.deleteFolder(id);
    if (f !== undefined && this.model.folderId === id) {
      this.model.folderId = f.parentId;
    }
    this.reloadNotes();
    this.showToast('文件夹及其中的笔记已移到回收站');
  }

  toggleStar(noteId: string): void {
    const n: NoteMeta | undefined = this.store?.get(noteId);
    if (n !== undefined) {
      n.starred = !n.starred;
      this.store?.updateNote(n, false);
      this.reloadNotes();
    }
  }

  togglePin(noteId: string): void {
    const n: NoteMeta | undefined = this.store?.get(noteId);
    if (n !== undefined) {
      n.pinned = !n.pinned;
      this.store?.updateNote(n, false);
      this.reloadNotes();
    }
  }

  startMove(noteId: string): void {
    this.uiContext.animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.model.movingNoteId = noteId;
    });
  }

  moveNoteTo(notebookId: string, folderId: string): void {
    const batch: string[] = this.model.movingBatch;
    const single: string = this.model.movingNoteId;
    this.model.movingNoteId = '';
    this.model.movingBatch = [];
    const nb: NotebookInfo | undefined = this.model.notebook(notebookId);
    const f: FolderInfo | undefined = folderId.length > 0 ? this.model.folder(folderId) : undefined;
    const place: string = f !== undefined ? f.name : (nb === undefined ? '' : nb.name);
    if (batch.length > 0) {
      this.store?.moveMany(batch, notebookId, folderId);
      this.reloadNotes();
      this.showToast(`已把 ${batch.length} 篇移到"${place}"`);
      return;
    }
    const n: NoteMeta | undefined = this.store?.get(single);
    if (n === undefined) {
      return;
    }
    n.notebookId = notebookId;
    n.folderId = folderId;
    this.store?.updateNote(n, false);
    this.reloadNotes();
    this.showToast(`已移到"${place}"`);
  }

  cancelMove(): void {
    this.uiContext.animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.model.movingNoteId = '';
      this.model.movingBatch = [];
    });
  }

  restoreNote(id: string): void {
    this.store?.restore(id);
    this.reloadNotes();
    this.showToast('已恢复');
  }

  /** 彻底删除：确认后删记录和正文目录 */
  purgeNote(id: string): void {
    this.confirm('彻底删除', '彻底删除后无法恢复。引用的外部 PDF 不受影响。', () => {
      this.workspace.remove(id);
      this.store?.purge(id);
      this.reloadNotes();
    });
  }

  emptyTrash(): void {
    if (this.model.trash.length === 0) {
      return;
    }
    this.confirm('清空回收站', `彻底删除回收站里的 ${this.model.trash.length} 篇笔记？删除后无法恢复。`, () => {
      for (const n of this.model.trash) {
        this.workspace.remove(n.id);
        this.store?.purge(n.id);
      }
      this.reloadNotes();
    });
  }

  private confirm(title: string, message: string, onOk: () => void): void {
    const opts: promptAction.ShowDialogOptions = {
      title: title,
      message: message,
      buttons: [
        { text: '取消', color: '#475569' },
        { text: '删除', color: '#F0586A' }
      ]
    };
    this.uiContext.getPromptAction().showDialog(opts).then((r: promptAction.ShowDialogSuccessResponse) => {
      if (r.index === 1) {
        onOk();
      }
    }).catch((e: BusinessError) => {
      Log.w(`对话框取消 ${e.code}`);
    });
  }

  // ---------------- 文档 ----------------

  importPdf(): void {
    const note: NoteMeta | undefined = this.model.openedNote();
    if (note === undefined) {
      this.model.newKind = NoteKind.StudySet;
      this.pickPdfForNew();
      return;
    }
    this.attachPdf(note.id);
  }

  private async attachPdf(noteId: string): Promise<void> {
    const uri: string | undefined = await this.pdf.pick();
    if (uri === undefined) {
      return;
    }
    const meta: NoteMeta | undefined = this.store?.get(noteId);
    if (meta === undefined) {
      return;
    }
    const doc: DocRef = await this.pdf.adopt(uri, noteId);
    meta.docs = meta.docs.concat([doc]);
    this.store?.updateNote(meta, true);
    this.reloadNotes();
    this.model.viewMode = ViewMode.Map;
    this.model.splitRatio = 0.5;
    this.showToast(`已挂接"${doc.name}"`);
  }

  /** 文件管理器"用墨图打开"的 PDF：直接建学习集 */
  async openExternalPdf(uri: string): Promise<void> {
    const name: string = PdfImport.displayName(uri);
    await this.createNote(NoteKind.StudySet, PdfImport.titleFromName(name), uri, '');
  }

  // ---------------- 视图与编辑 ----------------

  setView(mode: ViewMode): void {
    if (mode === ViewMode.Doc && !this.model.hasDoc()) {
      this.showToast('这篇笔记还没有挂文档');
      return;
    }
    this.model.viewMode = mode;
    const sink: EngineSink | undefined = this.engines.get(this.model.openedId);
    if (sink !== undefined) {
      if (mode === ViewMode.Outline) {
        sink.send(EngineCommands.setViewMode('outline'));
      } else if (mode === ViewMode.Cards) {
        sink.send(EngineCommands.setViewMode('cards'));
      } else if (mode === ViewMode.Map) {
        sink.send(EngineCommands.setViewMode('map'));
      }
    }
    this.storage.set<string>(StoreKeys.CURRENT_VIEW, this.viewStateJson());
  }

  setSplit(ratio: number): void {
    this.model.splitRatio = this.model.snapSplit(ratio);
    this.storage.set<string>(StoreKeys.CURRENT_VIEW, this.viewStateJson());
  }

  private viewStateJson(): string {
    return `{"mode":${this.model.viewMode},"split":${this.model.splitRatio}}`;
  }

  undo(): void {
    this.engines.get(this.model.openedId)?.send(EngineCommands.undo());
  }

  redo(): void {
    this.engines.get(this.model.openedId)?.send(EngineCommands.redo());
  }

  registerFlush(key: string, fn: (() => void) | undefined): void {
    if (fn === undefined) {
      this.flushers.delete(key);
    } else {
      this.flushers.set(key, fn);
    }
  }

  flushAll(): void {
    this.flushers.forEach((fn: () => void) => fn());
  }

  setFingerInk(on: boolean): void {
    this.model.fingerInk = on;
    this.engines.get(this.model.openedId)?.send(EngineCommands.setFingerInk(on));
  }

  registerEngine(noteId: string, sink: EngineSink | undefined): void {
    if (sink === undefined) {
      this.engines.delete(noteId);
    } else {
      this.engines.set(noteId, sink);
    }
  }

  // ---------------- 搜索（文档/04 2.8；C1） ----------------

  openSearch(): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = HomeSection.Search;
    this.model.notebookId = '';
    this.model.folderId = '';
    this.closeFloatingSidebar();
  }

  search(query: string): void {
    this.model.searchQuery = query;
    if (this.store === undefined || query.trim().length === 0) {
      this.model.searchHits = [];
      return;
    }
    this.model.searchHits = this.store.search(query);
  }

  openSearchHit(noteId: string, query: string): void {
    if (query.trim().length > 0) {
      this.model.searchHistory = this.settings.pushSearchHistory(query);
    }
    this.openNote(noteId);
  }

  clearSearchHistory(): void {
    this.settings.clearSearchHistory();
    this.model.searchHistory = [];
  }

  // ---------------- 标签（文档/04 1.1、2.9；C2） ----------------

  openTag(tagId: string): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = HomeSection.Tags;
    this.model.tagFilter = tagId;
    this.model.notebookId = '';
    this.model.folderId = '';
    this.closeFloatingSidebar();
  }

  addTag(name: string, color: string): void {
    const n: string = name.trim();
    if (n.length === 0 || this.store === undefined) {
      return;
    }
    const t: TagInfo = this.store.addTag(n, color);
    // 正在给笔记挑标签时新建的，直接打上
    if (this.model.tagSheetNote.length > 0) {
      const ids: string[] = this.model.tagBatch.length > 0 ? this.model.tagBatch : [this.model.tagSheetNote];
      this.store.addTagToNotes(ids, t.id);
    }
    this.reloadNotes();
  }

  deleteTag(tagId: string): void {
    const t: TagInfo | undefined = this.model.tag(tagId);
    if (t === undefined) {
      return;
    }
    this.confirm('删除标签', `删除标签“${t.name}”？笔记本身不会被删。`, () => {
      this.store?.deleteTag(tagId);
      if (this.model.tagFilter === tagId) {
        this.model.tagFilter = '';
      }
      this.reloadNotes();
    });
  }

  startTagging(noteIds: string[]): void {
    if (noteIds.length === 0) {
      return;
    }
    this.model.tagBatch = noteIds.length > 1 ? noteIds.slice() : [];
    this.model.tagSheetNote = noteIds[0];
  }

  toggleNoteTag(noteId: string, tagId: string): void {
    if (this.store === undefined) {
      return;
    }
    if (this.model.tagBatch.length > 0) {
      // 多篇：这个标签只要有一篇没有就都加上，全都有了就都去掉
      let allHave: boolean = true;
      for (const id of this.model.tagBatch) {
        const ids: string[] | undefined = this.model.noteTagIds[id];
        if (ids === undefined || ids.indexOf(tagId) < 0) {
          allHave = false;
          break;
        }
      }
      for (const id of this.model.tagBatch) {
        const cur: string[] = (this.model.noteTagIds[id] ?? []).filter((t: string) => t !== tagId);
        if (!allHave) {
          cur.push(tagId);
        }
        this.store.setNoteTags(id, cur);
      }
    } else {
      const cur: string[] = (this.model.noteTagIds[noteId] ?? []).slice();
      const i: number = cur.indexOf(tagId);
      if (i >= 0) {
        cur.splice(i, 1);
      } else {
        cur.push(tagId);
      }
      this.store.setNoteTags(noteId, cur);
    }
    this.reloadNotes();
  }

  closeTagging(): void {
    this.model.tagSheetNote = '';
    this.model.tagBatch = [];
  }

  // ---------------- 多选批量（文档/04 2.2；C4） ----------------

  deleteNotes(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    if (ids.indexOf(this.model.openedId) >= 0) {
      this.closeNote();
    }
    this.model.openTabs = this.model.openTabs.filter((t: string) => ids.indexOf(t) < 0);
    this.store?.softDeleteMany(ids);
    this.reloadNotes();
    this.showToast(`已把 ${ids.length} 篇移到回收站，30 天内可恢复`);
  }

  restoreNotes(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    this.store?.restoreMany(ids);
    this.reloadNotes();
    this.showToast(`已恢复 ${ids.length} 篇`);
  }

  purgeNotes(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    this.confirm('彻底删除', `彻底删除这 ${ids.length} 篇笔记？删除后无法恢复。`, () => {
      for (const id of ids) {
        this.workspace.remove(id);
        this.store?.purge(id);
      }
      this.reloadNotes();
    });
  }

  starNotes(ids: string[], on: boolean): void {
    if (ids.length === 0) {
      return;
    }
    this.store?.setStarredMany(ids, on);
    this.reloadNotes();
  }

  startMoveMany(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    this.model.movingBatch = ids.slice();
    this.startMove(ids[0]);
  }

  setSortMode(mode: string): void {
    this.model.sortMode = AppController.sortModeOf(mode);
    this.settings.put(KEY_SORT_MODE, this.model.sortMode);
  }

  // ---------------- 导出 / 分享（C3） ----------------

  exportNote(noteId: string): void {
    const n: NoteMeta | undefined = this.find(noteId);
    if (n === undefined || this.exporting) {
      return;
    }
    const isMap: boolean = n.kind === NoteKind.Map || n.kind === NoteKind.StudySet || n.kind === NoteKind.Canvas;
    const labels: string[] = isMap ? ['OPML 大纲', 'PNG 图片', 'PDF'] : ['PNG 图片', 'PDF'];
    const title: string = `导出“${n.title.length > 0 ? n.title : '未命名'}”`;
    const opts: promptAction.ActionMenuOptions = isMap ? {
      title: title,
      buttons: [{ text: labels[0], color: '#0F172A' }, { text: labels[1], color: '#0F172A' }, { text: labels[2], color: '#0F172A' }]
    } : {
      title: title,
      buttons: [{ text: labels[0], color: '#0F172A' }, { text: labels[1], color: '#0F172A' }]
    };
    this.exporting = true;
    this.uiContext.getPromptAction().showActionMenu(opts).then((r: promptAction.ActionMenuSuccessResponse) => {
      const text: string = r.index >= 0 && r.index < labels.length ? labels[r.index] : '';
      if (text.length === 0) {
        this.exporting = false;
        return;
      }
      this.runExport(n, text).finally(() => {
        this.exporting = false;
      });
    }).catch((e: BusinessError) => {
      this.exporting = false;
      Log.w(`导出菜单取消 ${e.code}`);
    });
  }

  private async runExport(n: NoteMeta, choice: string): Promise<void> {
    this.flushAll();
    const title: string = n.title.length > 0 ? n.title : '未命名';
    const isMap: boolean = n.kind === NoteKind.Map || n.kind === NoteKind.StudySet || n.kind === NoteKind.Canvas;
    let r: ExportResult;
    if (choice.startsWith('OPML')) {
      r = this.exporter.exportOpml(title, this.notePath(n.id) + '.stub.json');
    } else {
      if (isMap) {
        const sink: EngineSink | undefined = this.engines.get(n.id);
        r = this.exporter.exportMapPng(title, sink === undefined ? 0 : sink.handleId());
      } else {
        // 手写页（Pen Kit）截 'motu-ink-pane'；引擎视图截 'motu-engine-pane'（富文本已砍，不再有 rich 分支）
        const paneId: string = this.model.penKitInkOpened() ? 'motu-ink-pane' : 'motu-engine-pane';
        r = await this.exporter.exportSnapshotPng(title, paneId);
      }
      if (r.path.length > 0 && choice === 'PDF') {
        r = await this.exporter.pngToPdf(title, r.path);
      }
    }
    if (r.path.length === 0) {
      this.showToast(r.message);
      return;
    }
    try {
      await this.exporter.share(r.path, title);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`分享面板失败 ${err.code} ${err.message}`);
      this.showToast(`已导出到应用目录 export/，分享面板打不开（${err.code}）`);
    }
  }

  // ---------------- 设置（文档/04 2.9；C5） ----------------

  openSettings(): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = HomeSection.Settings;
    this.model.notebookId = '';
    this.model.folderId = '';
    this.closeFloatingSidebar();
  }

  setPenDoubleTap(mode: string): void {
    this.model.penDoubleTap = mode;
    this.settings.put(KEY_PEN_DOUBLE_TAP, mode);
  }

  unlockDevMode(): void {
    if (this.model.devMode) {
      this.showToast('开发者选项已经打开');
      return;
    }
    this.model.devMode = true;
    this.settings.put(KEY_DEV_MODE, true);
    this.showToast('已打开开发者选项');
  }

  setStylusOnly(on: boolean): void {
    this.model.stylusOnly = on;
    this.settings.put(KEY_STYLUS_ONLY, on);
    // 仅手写笔模式 = 手指不书写（导图页实时生效）
    if (on && this.model.fingerInk) {
      this.setFingerInk(false);
    }
  }

  setAppearance(mode: string): void {
    this.model.appearance = mode;
    this.settings.put(KEY_APPEARANCE, mode);
    this.applyAppearance(mode);
  }

  /** 外观：ApplicationContext.setColorMode（API 11），颜色资源与导图主题随之切换 */
  private applyAppearance(mode: string): void {
    let cm: ConfigurationConstant.ColorMode = ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
    if (mode === 'light') {
      cm = ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT;
    } else if (mode === 'dark') {
      cm = ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    }
    try {
      this.context.getApplicationContext().setColorMode(cm);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.w(`设置外观失败 ${err.code} ${err.message}`);
    }
  }

  // ---------------- 模板中心（文档/04 2.9；C6） ----------------

  openTemplates(): void {
    if (this.model.openedId.length > 0) {
      this.closeNote();
    }
    this.model.section = HomeSection.Templates;
    this.model.notebookId = '';
    this.model.folderId = '';
    this.closeFloatingSidebar();
  }

  /** 笔记模板：走现有新建流程建手写笔记（标题取模板名）；模板内容以后作为纸张底图接入（富文本已取消） */
  /** 模板中心“手写纸张 → 使用”：一步直建手写笔记，纸张 id 写进 NoteMeta.paper */
  newInkWithPaper(paperId: string): void {
    const p: PaperInfo | undefined = this.model.papers.find((x: PaperInfo) => x.id === paperId);
    const title: string = p !== undefined && p.name.length > 0 ? p.name : '手写笔记';
    this.pendingPdfUri = '';
    this.pendingPaper = paperId;
    this.createNote(NoteKind.Ink, title, '', '');
  }

  setNotePaper(noteId: string, paperId: string): void {
    this.store?.setNotePaper(noteId, paperId);
    this.reloadNotes();
  }

  // ---------------- 其他 ----------------

  /** 调试：打开（没有就新建）标题为「手写自测」的手写笔记，供 hdc 自测复现（aa start ... --ps motu.debugPage ink-test） */
  openDebugInk(): void {
    for (const n of this.model.notes) {
      if (n.kind === NoteKind.Ink && n.title === '手写自测') {
        this.openNote(n.id);
        return;
      }
    }
    this.createNote(NoteKind.Ink, '手写自测', '', '');
  }

  /** 调试：打开（没有就新建）标题为「导图自测」的导图笔记（aa start ... --ps motu.debugPage map-test） */
  openDebugMap(fingerInk: boolean = false): void {
    this.model.fingerInk = fingerInk;
    for (const n of this.model.notes) {
      if (n.kind === NoteKind.Map && n.title === '导图自测') {
        this.openNote(n.id);
        return;
      }
    }
    this.createNote(NoteKind.Map, '导图自测', '', '');
  }

  /** 调试：打开（没有就新建）「性能基线」导图（1000 卡片 + 1500 线；aa start ... --ps motu.debugPage perf-test） */
  openDebugPerf(): void {
    for (const n of this.model.notes) {
      if (n.kind === NoteKind.Map && n.title === PERF_NOTE_TITLE) {
        this.openNote(n.id);
        return;
      }
    }
    this.createNote(NoteKind.Map, PERF_NOTE_TITLE, '', '');
  }

  openGallery(): void {
    this.uiContext.getRouter().pushUrl({ url: 'pages/GalleryPage' }).catch((e: BusinessError) => {
      Log.e(`打开 GalleryPage 失败 ${e.code} ${e.message}`);
    });
  }

  showToast(msg: string): void {
    try {
      this.uiContext.getPromptAction().showToast({ message: msg, duration: 2500 });
    } catch (e) {
      Log.w(`toast 失败 ${msg}`);
    }
  }

  private find(id: string): NoteMeta | undefined {
    for (const n of this.model.notes) {
      if (n.id === id) {
        return n;
      }
    }
    return undefined;
  }
}
