/*
 * 外壳动作接口：布局组件只调用这些方法，不直接碰文件系统 / 引擎 / 系统 API。
 * 实现见 model/AppController.ets。
 */
import { NoteKind } from '../workspace/NoteMeta';
import { ViewMode } from './AppModel';
import { EngineSink } from '../engine/EngineSink';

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

  /** EngineView 挂载 / 卸载时登记，外壳的撤销重做等命令经它转发给引擎 */
  registerEngine(noteId: string, sink: EngineSink | undefined): void;
  /** 笔尖落下 / 抬起（工具栏淡出到 0.35） */
  setWriting(writing: boolean): void;
}
