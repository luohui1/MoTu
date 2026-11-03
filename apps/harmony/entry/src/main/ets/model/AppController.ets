/*
 * AppActions 的实现：布局组件 → 这里 → 模型 / 工作空间 / 引擎 / 系统 API。
 * 第 3 项（一多布局）先实现与布局相关的动作；新建流程与工作空间读写在第 4 项补全。
 */
import { common } from '@kit.AbilityKit';
import { AppActions } from './AppActions';
import { AppModel, NewFlowStage, ViewMode } from './AppModel';
import { NoteKind } from '../workspace/NoteMeta';
import { Motion } from '../design/Tokens';
import { Log } from '../common/Log';

export class AppController implements AppActions {
  private model: AppModel;
  private uiContext: UIContext;
  private context: common.UIAbilityContext;

  constructor(model: AppModel, uiContext: UIContext, context: common.UIAbilityContext) {
    this.model = model;
    this.uiContext = uiContext;
    this.context = context;
  }

  startNew(): void {
    this.uiContext.animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.model.newFlow = NewFlowStage.Menu;
    });
  }

  chooseKind(kind: NoteKind): void {
    this.model.newKind = kind;
    this.model.newFlow = NewFlowStage.Title;
  }

  confirmTitle(title: string): void {
    Log.i(`confirmTitle ${title}`);
    this.model.newFlow = NewFlowStage.Closed;
  }

  cancelNew(): void {
    this.uiContext.animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.model.newFlow = NewFlowStage.Closed;
    });
  }

  openNote(id: string): void {
    this.model.openedId = id;
    this.model.selectedId = id;
    this.model.sidebarOpen = false;
  }

  openInNewWindow(id: string): void {
    Log.i(`openInNewWindow ${id}`);
  }

  closeNote(): void {
    this.model.openedId = '';
  }

  renameNote(id: string, title: string): void {
    Log.i(`renameNote ${id} ${title}`);
  }

  deleteNote(id: string): void {
    Log.i(`deleteNote ${id}`);
  }

  reloadNotes(): void {
  }

  importPdf(): void {
    Log.i('importPdf');
  }

  setView(mode: ViewMode): void {
    if (mode === ViewMode.Doc && !this.model.hasDoc()) {
      this.showToast('这篇笔记还没有挂文档');
      return;
    }
    this.model.viewMode = mode;
  }

  setSplit(ratio: number): void {
    this.model.splitRatio = this.model.snapSplit(ratio);
  }

  undo(): void {
  }

  redo(): void {
  }

  openGallery(): void {
    this.uiContext.getRouter().pushUrl({ url: 'pages/GalleryPage' }).catch((e: Error) => {
      Log.e(`打开 GalleryPage 失败 ${e.message}`);
    });
  }

  showToast(msg: string): void {
    this.uiContext.getPromptAction().showToast({ message: msg, duration: 2500 });
  }
}
