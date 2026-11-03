/*
 * AppActions 的实现：布局组件 → 这里 → 模型 / 工作空间 / 引擎 / 系统 API。
 * 依据：
 *   多实例启动 startAbility + want.parameters：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-inner-application-uiabilitycontext
 *   promptAction（Toast / 对话框）：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-uicontext-promptaction
 *   router：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-uicontext-router
 */
import { common, Want } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { promptAction } from '@kit.ArkUI';
import { AppActions } from './AppActions';
import { AppModel, NewFlowStage, ViewMode } from './AppModel';
import { DocRef, NoteKind, NoteMeta } from '../workspace/NoteMeta';
import { Workspace } from '../workspace/Workspace';
import { PdfImport } from '../workspace/PdfImport';
import { EngineSink } from '../engine/EngineSink';
import { EngineCommands } from '../engine/EngineCommands';
import { Motion } from '../design/Tokens';
import { Log } from '../common/Log';
import { StoreKeys, WantKeys } from '../common/WantKeys';

export class AppController implements AppActions {
  private model: AppModel;
  private uiContext: UIContext;
  private context: common.UIAbilityContext;
  private storage: LocalStorage;
  private workspace: Workspace;
  private pdf: PdfImport;
  /** 学习集新建流程里已选好的 PDF uri */
  private pendingPdfUri: string = '';
  private engines: Map<string, EngineSink> = new Map<string, EngineSink>();

  constructor(model: AppModel, uiContext: UIContext, context: common.UIAbilityContext, storage: LocalStorage) {
    this.model = model;
    this.uiContext = uiContext;
    this.context = context;
    this.storage = storage;
    this.workspace = new Workspace(context.filesDir);
    this.pdf = new PdfImport(context, this.workspace);
  }

  // ---------------- 新建流程（PRD 3.1） ----------------

  startNew(): void {
    this.model.newTitle = '';
    this.model.newDocName = '';
    this.pendingPdfUri = '';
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
    this.model.newFlow = NewFlowStage.Title;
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
    this.pendingPdfUri = '';
    this.model.newFlow = NewFlowStage.Closed;
    this.createNote(kind, title, uri);
  }

  cancelNew(): void {
    this.pendingPdfUri = '';
    this.uiContext.animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.model.newFlow = NewFlowStage.Closed;
    });
  }

  private async createNote(kind: NoteKind, title: string, pdfUri: string): Promise<void> {
    try {
      const meta: NoteMeta = this.workspace.create(kind, title, []);
      if (pdfUri.length > 0) {
        const doc: DocRef = await this.pdf.adopt(pdfUri, meta.id);
        meta.docs = [doc];
        this.workspace.write(meta);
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

  closeNote(): void {
    this.model.openedId = '';
    this.storage.set<string>(StoreKeys.CURRENT_NOTE, '');
  }

  renameNote(id: string, title: string): void {
    const note: NoteMeta | undefined = this.workspace.read(id);
    if (note === undefined) {
      return;
    }
    note.title = title;
    this.workspace.touch(note);
    // 导图笔记的根节点标题 = 笔记标题（交给引擎；根节点 id 约定为 "$root"）
    this.engines.get(id)?.send(EngineCommands.setTitle('$root', title));
    this.reloadNotes();
  }

  deleteNote(id: string): void {
    const note: NoteMeta | undefined = this.find(id);
    const name: string = note === undefined ? '这篇笔记' : `"${note.title}"`;
    const opts: promptAction.ShowDialogOptions = {
      title: '删除笔记',
      message: `删除 ${name}？笔记内容会一起删除，引用的外部 PDF 不受影响。`,
      buttons: [
        { text: '取消', color: '#475569' },
        { text: '删除', color: '#F0586A' }
      ]
    };
    this.uiContext.getPromptAction().showDialog(opts).then((r: promptAction.ShowDialogSuccessResponse) => {
      if (r.index !== 1) {
        return;
      }
      if (this.model.openedId === id) {
        this.closeNote();
      }
      this.workspace.remove(id);
      this.reloadNotes();
    }).catch((e: BusinessError) => {
      Log.w(`删除对话框取消 ${e.code}`);
    });
  }

  reloadNotes(): void {
    this.model.loading = true;
    try {
      this.model.notes = this.workspace.list();
    } catch (e) {
      Log.e(`读取工作空间失败 ${JSON.stringify(e)}`);
      this.model.notes = [];
    }
    this.model.loading = false;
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
    const meta: NoteMeta | undefined = this.workspace.read(noteId);
    if (meta === undefined) {
      return;
    }
    const doc: DocRef = await this.pdf.adopt(uri, noteId);
    meta.docs = meta.docs.concat([doc]);
    this.workspace.touch(meta);
    this.reloadNotes();
    this.model.viewMode = ViewMode.Map;
    this.model.splitRatio = 0.5;
    this.showToast(`已挂接"${doc.name}"`);
  }

  /** 文件管理器"用墨图打开"的 PDF：直接建学习集 */
  async openExternalPdf(uri: string): Promise<void> {
    const name: string = PdfImport.displayName(uri);
    await this.createNote(NoteKind.StudySet, PdfImport.titleFromName(name), uri);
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

  registerEngine(noteId: string, sink: EngineSink | undefined): void {
    if (sink === undefined) {
      this.engines.delete(noteId);
    } else {
      this.engines.set(noteId, sink);
    }
  }

  setWriting(writing: boolean): void {
    if (this.model.writing !== writing) {
      this.model.writing = writing;
    }
  }

  // ---------------- 其他 ----------------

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
