/*
 * Want 参数键 与 窗口级 LocalStorage 键。
 * 每个 UIAbility 实例（窗口）有自己的 LocalStorage，避免鸿蒙电脑多窗口之间串状态
 * （AppStorage 是进程级共享的，不适合放窗口状态）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-localstorage
 */
export class WantKeys {
  /** 打开指定笔记 / 学习集（AbilityStage.onAcceptWant 据此分配窗口） */
  static readonly NOTE_ID: string = 'motu.noteId';
  /** 跨设备接续时携带的视图状态 JSON */
  static readonly CONTINUE_STATE: string = 'motu.continueState';
  /** 调试：启动后直接打开某页，供 hdc 截图核对：aa start ... --ps motu.debugPage gallery | ink-test（手写自测笔记）| map-test（导图自测笔记）| map-test-ink（同上，并打开手指书写）| rich-test（富文本自测笔记）| perf-test（性能基线导图：1000 卡片 + 1500 线） */
  static readonly DEBUG_PAGE: string = 'motu.debugPage';
}

export class StoreKeys {
  /** 窗口宽度（vp） */
  static readonly WIN_WIDTH: string = 'winWidthVp';
  /** 窗口高度（vp） */
  static readonly WIN_HEIGHT: string = 'winHeightVp';
  /** 顶部系统栏避让（vp） */
  static readonly SAFE_TOP: string = 'safeTopVp';
  /** 底部导航条避让（vp） */
  static readonly SAFE_BOTTOM: string = 'safeBottomVp';
  /** 启动 / onNewWant 要求打开的笔记 id */
  static readonly PENDING_NOTE: string = 'pendingNoteId';
  /** 外部"用墨图打开"的 PDF uri */
  static readonly PENDING_PDF: string = 'pendingPdfUri';
  /** 跨设备接续恢复的视图状态 JSON */
  static readonly RESTORE_STATE: string = 'restoreState';
  /** 当前打开的笔记 id（onContinue 读取） */
  static readonly CURRENT_NOTE: string = 'currentNoteId';
  /** 当前视图状态 JSON（onContinue 读取） */
  static readonly CURRENT_VIEW: string = 'currentViewState';
  /** 调试页（见 WantKeys.DEBUG_PAGE） */
  static readonly PENDING_PAGE: string = 'pendingPage';
}
