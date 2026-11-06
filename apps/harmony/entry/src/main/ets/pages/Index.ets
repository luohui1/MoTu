/*
 * 首页：按窗口宽度与设备类型选择 手机 / 平板 / 鸿蒙电脑 布局（layout/Breakpoint.ets），
 * 顶层叠加新建流程（五选一菜单 → 标题对话框），并处理启动参数：
 *   - PENDING_NOTE：AbilityStage 分配的"新窗口打开某笔记"；
 *   - PENDING_PDF：文件管理器"用墨图打开"的 PDF → 直接建学习集；
 *   - RESTORE_STATE：跨设备接续带来的笔记 id 与视图状态。
 * 依据：
 *   LocalStorage 页面共享：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-localstorage
 *     EntryAbility 用 windowStage.loadContent('pages/Index', storage) 传入窗口级 LocalStorage，
 *     页面 @Entry({ useSharedStorage: true })（API 12）绑定它，代码里用 UIContext.getSharedLocalStorage()（API 12）取同一实例。
 *   @Provide/@Consume：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-provide-and-consume
 *   @Watch：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-watch
 *   @Preview：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-previewer-arkts
 */
import { common } from '@kit.AbilityKit';
import { AppModel } from '../model/AppModel';
import { AppController } from '../model/AppController';
import { Breakpoint, LayoutMode } from '../layout/Breakpoint';
import { PhoneLayout } from '../layout/PhoneLayout';
import { TabletLayout } from '../layout/TabletLayout';
import { DesktopLayout } from '../layout/DesktopLayout';
import { handleGlobalShortcut } from '../layout/Shortcuts';
import { NewFlowOverlay } from '../workspace/NewNoteFlow';
import { OrganizeOverlay } from '../workspace/OrganizeDialogs';
import { FormulaService, FormulaWebHost } from '../engine/FormulaService';
import { AssetPickerOverlay } from '../workspace/AssetPickers';
import { ContinuationState } from '../system/Continuation';
import { StoreKeys } from '../common/WantKeys';
import { Colors } from '../design/Tokens';
import {
  PEN_BAR_DEFAULT_DOCK, PEN_BAR_DOCK, PEN_BAR_FOLDED, PEN_BAR_PROPS, PEN_FAVS, PEN_FAVS_SHOWN
} from '../design/InkToolbar';

// 笔栏停靠位置 / 收起 / 属性展开状态 / 收藏笔跨启动保留：PersistentStorage 要在任何 @StorageLink 读到它们之前登记（官方用法：入口页顶层调用）
PersistentStorage.persistProps([
  { key: PEN_BAR_DOCK, defaultValue: PEN_BAR_DEFAULT_DOCK },
  { key: PEN_BAR_FOLDED, defaultValue: false },
  { key: PEN_BAR_PROPS, defaultValue: false },
  { key: PEN_FAVS, defaultValue: '[]' },
  { key: PEN_FAVS_SHOWN, defaultValue: true }
]);

@Entry({ useSharedStorage: true })
@Preview({ title: 'MatePad 横屏 · 平板主布局', deviceType: 'tablet' })
@Component
struct Index {
  @Provide('app') model: AppModel = new AppModel();
  @LocalStorageProp(StoreKeys.SAFE_TOP) @Watch('onSafeArea') safeTop: number = 0;
  @LocalStorageProp(StoreKeys.SAFE_BOTTOM) @Watch('onSafeArea') safeBottom: number = 0;
  @LocalStorageLink(StoreKeys.PENDING_NOTE) @Watch('onPending') pendingNote: string = '';
  @LocalStorageLink(StoreKeys.PENDING_PDF) @Watch('onPending') pendingPdf: string = '';
  @LocalStorageLink(StoreKeys.RESTORE_STATE) @Watch('onPending') restoreState: string = '';
  @LocalStorageLink(StoreKeys.PENDING_PAGE) @Watch('onPending') pendingPage: string = '';
  private controller?: AppController;

  aboutToAppear(): void {
    const ctx: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext;
    // Previewer 下没有 EntryAbility 传入的 LocalStorage，兜底新建一个
    const shared: LocalStorage | undefined = this.getUIContext().getSharedLocalStorage();
    const st: LocalStorage = shared !== undefined ? shared : new LocalStorage();
    this.controller = new AppController(this.model, this.getUIContext(), ctx, st);
    this.onSafeArea();
    this.controller.initAssets();
    FormulaService.init(ctx.cacheDir);
    // 笔记数据库异步打开（第一次会迁移旧版笔记），打开后再处理启动参数（它们要按 id 找笔记）
    this.controller.start().then(() => this.onPending());
  }

  aboutToDisappear(): void {
    this.controller?.flushAll();
    this.controller?.dispose();
  }

  onPageHide(): void {
    // 退到后台 / 切走：立即保存（Pen Kit 手写等）
    this.controller?.flushAll();
  }

  onSafeArea(): void {
    this.model.safeTop = this.safeTop;
    this.model.safeBottom = this.safeBottom;
  }

  /** 启动 / onNewWant 带来的待办：消费后清空 */
  onPending(): void {
    if (this.controller === undefined || !this.controller.ready()) {
      return;
    }
    if (this.restoreState.length > 0) {
      const st: ContinuationState | undefined = ContinuationState.parse(this.restoreState);
      this.restoreState = '';
      if (st !== undefined && st.noteId.length > 0) {
        this.controller.openNote(st.noteId);
      }
    }
    if (this.pendingNote.length > 0) {
      const id: string = this.pendingNote;
      this.pendingNote = '';
      this.controller.openNote(id);
    }
    if (this.pendingPage === 'gallery') {
      this.pendingPage = '';
      this.controller.openGallery();
    } else if (this.pendingPage === 'ink-test') {
      this.pendingPage = '';
      this.controller.openDebugInk();
    } else if (this.pendingPage === 'map-test' || this.pendingPage === 'map-test-ink') {
      const ink: boolean = this.pendingPage === 'map-test-ink';
      this.pendingPage = '';
      this.controller.openDebugMap(ink);
    } else if (this.pendingPage === 'perf-test') {
      this.pendingPage = '';
      this.controller.openDebugPerf();
    }
    if (this.pendingPdf.length > 0) {
      const uri: string = this.pendingPdf;
      this.pendingPdf = '';
      this.controller.openExternalPdf(uri);
    }
  }

  private relayout(widthVp: number, heightVp: number): void {
    const floated: boolean = this.model.sidebarFloats();
    this.model.widthVp = widthVp;
    this.model.heightVp = heightVp;
    this.model.layout = Breakpoint.mode(widthVp, this.model.layoutOverride);
    // 横竖屏切换跨过侧栏嵌入 / 浮层分界：竖屏收起浮层侧栏（不压住内容），回到横屏且在首页时再展开
    const floats: boolean = this.model.sidebarFloats();
    if (floats !== floated) {
      this.model.sidebarOpen = !floats && this.model.openedId.length === 0;
    }
  }

  build() {
    Stack() {
      if (this.model.layout === LayoutMode.Phone) {
        PhoneLayout({ actions: this.controller })
      } else if (this.model.layout === LayoutMode.Desktop) {
        DesktopLayout({ actions: this.controller })
      } else {
        TabletLayout({ actions: this.controller })
      }
      // 新建流程叠加层（L3 菜单 / 对话框 / 模板列表）
      NewFlowOverlay({ actions: this.controller })
      // 笔记本 / 文件夹 / 笔记的名称对话框、"移动到…"
      OrganizeOverlay({ actions: this.controller })
      // 看不见的公式渲染 Web（第一次用到公式时才创建，见 engine/FormulaService.ets）
      FormulaWebHost()
      // 主题 / 纸张选择（L3）
      AssetPickerOverlay({ actions: this.controller })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
    .onAreaChange((oldArea: Area, newArea: Area) => {
      this.relayout(Number(newArea.width), Number(newArea.height));
    })
    .onKeyEvent((e: KeyEvent) => {
      if (this.controller !== undefined && handleGlobalShortcut(e, this.model, this.controller)) {
        e.stopPropagation();
      }
    })
    .focusable(true)
    .defaultFocus(true)
  }
}
