/*
 * 墨图主 UIAbility（每个实例 = 一个窗口）。
 * 依据：
 *   UIAbility 生命周期：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-app-ability-uiability
 *   跨设备接续 onContinue / LaunchReason.CONTINUATION / restoreWindowStage：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/app-continuation
 *   窗口尺寸监听 windowSizeChange、沉浸式 setWindowLayoutFullScreen、避让区 getWindowAvoidArea：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/arkts-apis-window-window
 *   文件"用墨图打开"（want.uri）：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/file-processing-apps-startup
 *
 * 窗口级状态放在本实例的 LocalStorage（键见 common/WantKeys.ets 的 StoreKeys），页面用 @LocalStorageProp 读取。
 */
import { AbilityConstant, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { display, window } from '@kit.ArkUI';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { StoreKeys, WantKeys } from '../common/WantKeys';
import { Log } from '../common/Log';
import { PenKitContext } from '../common/PenKitContext';
import { ContinuationState } from '../system/Continuation';

export default class EntryAbility extends UIAbility {
  private storage: LocalStorage = new LocalStorage();
  private mainWindow: window.Window | undefined = undefined;
  private debugLaunch: boolean = false;
  private sizeListener: (size: window.Size) => void = (size: window.Size) => {
    this.updateWindowSize(size.width, size.height);
  };

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    Log.i(`EntryAbility onCreate reason=${launchParam.launchReason}`);
    // Pen Kit 手写套件的笔刷引擎要求先设置全局上下文，否则 new HandwriteController() 抛 TypeError
    PenKitContext.set(this.context);
    // 跟随系统深浅色（设计规范 6：深浅色"跟随系统 + 手动"，手动切换在设置页里调用 setColorMode）
    try {
      this.context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET);
    } catch (e) {
      Log.w(`setColorMode 失败 ${(e as BusinessError).message}`);
    }
    this.initStorage();
    this.handleWant(want);
    if (launchParam.launchReason === AbilityConstant.LaunchReason.CONTINUATION) {
      this.restoreFromContinuation(want);
      // 触发页面栈恢复：必须在 onCreate 内同步调用
      this.restoreWindowStage();
    }
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    Log.i(`EntryAbility onNewWant reason=${launchParam.launchReason}`);
    this.handleWant(want);
    if (launchParam.launchReason === AbilityConstant.LaunchReason.CONTINUATION) {
      this.restoreFromContinuation(want);
      this.restoreWindowStage();
    }
  }

  private restoreWindowStage(): void {
    try {
      this.context.restoreWindowStage(this.storage);
    } catch (e) {
      Log.e(`restoreWindowStage 失败 ${(e as BusinessError).message}`);
    }
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    Log.i('EntryAbility onWindowStageCreate');
    windowStage.loadContent('pages/Index', this.storage, (err: BusinessError) => {
      if (err.code) {
        Log.e(`loadContent 失败 ${err.code} ${err.message}`);
        return;
      }
    });
    windowStage.getMainWindow().then((win: window.Window) => {
      this.mainWindow = win;
      this.setupWindow(win);
    }).catch((err: BusinessError) => {
      Log.e(`getMainWindow 失败 ${err.code} ${err.message}`);
    });
  }

  onWindowStageRestore(windowStage: window.WindowStage): void {
    // 接续场景：restoreWindowStage 之后系统走这里而不是 onWindowStageCreate
    Log.i('EntryAbility onWindowStageRestore');
    windowStage.getMainWindow().then((win: window.Window) => {
      this.mainWindow = win;
      this.setupWindow(win);
    }).catch((err: BusinessError) => {
      Log.e(`getMainWindow 失败 ${err.code} ${err.message}`);
    });
  }

  onWindowStageDestroy(): void {
    if (this.mainWindow !== undefined) {
      try {
        this.mainWindow.off('windowSizeChange', this.sizeListener);
      } catch (e) {
        Log.w(`off windowSizeChange 失败 ${(e as BusinessError).message}`);
      }
    }
    this.mainWindow = undefined;
  }

  onForeground(): void {
    Log.d('EntryAbility onForeground');
  }

  onBackground(): void {
    Log.d('EntryAbility onBackground');
  }

  onDestroy(): void {
    Log.i('EntryAbility onDestroy');
  }

  /**
   * 跨设备接续（源端）：把当前笔记 id 与视图状态放进 wantParam。
   * 大数据不走 wantParam（上限约 100KB，未核实具体值），笔记内容走同步层（WebDAV / 分布式文件），这里只带定位信息。
   */
  onContinue(wantParam: Record<string, Object>): AbilityConstant.OnContinueResult {
    const noteId: string = this.storage.get<string>(StoreKeys.CURRENT_NOTE) ?? '';
    const view: string = this.storage.get<string>(StoreKeys.CURRENT_VIEW) ?? '';
    if (noteId.length === 0) {
      // 没有打开任何笔记时也允许接续，目标端停在首页
      Log.i('onContinue：无打开的笔记');
    }
    const state: ContinuationState = new ContinuationState(noteId, view);
    wantParam[WantKeys.CONTINUE_STATE] = state.toJson();
    return AbilityConstant.OnContinueResult.AGREE;
  }

  // ---------------- 内部 ----------------

  private initStorage(): void {
    this.storage.setOrCreate<number>(StoreKeys.WIN_WIDTH, 0);
    this.storage.setOrCreate<number>(StoreKeys.WIN_HEIGHT, 0);
    this.storage.setOrCreate<number>(StoreKeys.SAFE_TOP, 0);
    this.storage.setOrCreate<number>(StoreKeys.SAFE_BOTTOM, 0);
    this.storage.setOrCreate<string>(StoreKeys.PENDING_NOTE, '');
    this.storage.setOrCreate<string>(StoreKeys.PENDING_PDF, '');
    this.storage.setOrCreate<string>(StoreKeys.RESTORE_STATE, '');
    this.storage.setOrCreate<string>(StoreKeys.CURRENT_NOTE, '');
    this.storage.setOrCreate<string>(StoreKeys.CURRENT_VIEW, '');
    this.storage.setOrCreate<string>(StoreKeys.PENDING_PAGE, '');
  }

  private handleWant(want: Want): void {
    const params: Record<string, Object> | undefined = want.parameters;
    if (params !== undefined) {
      const raw: Object | undefined = params[WantKeys.NOTE_ID];
      if (raw !== undefined) {
        this.storage.set<string>(StoreKeys.PENDING_NOTE, raw.toString());
      }
      const page: Object | undefined = params[WantKeys.DEBUG_PAGE];
      if (page !== undefined) {
        this.debugLaunch = true;
        this.mainWindow?.setWindowKeepScreenOn(true).catch((err: BusinessError) => {
          Log.w(`setWindowKeepScreenOn 失败 ${err.code}`);
        });
        this.storage.set<string>(StoreKeys.PENDING_PAGE, page.toString());
      }
    }
    // 文件管理器"用墨图打开"：want.uri 是 file:// 形式的 PDF（已由系统临时授权）
    const uri: string = want.uri ?? '';
    if (uri.length > 0 && uri.toLowerCase().endsWith('.pdf')) {
      this.storage.set<string>(StoreKeys.PENDING_PDF, uri);
    }
  }

  private restoreFromContinuation(want: Want): void {
    const params: Record<string, Object> | undefined = want.parameters;
    if (params === undefined) {
      return;
    }
    const raw: Object | undefined = params[WantKeys.CONTINUE_STATE];
    if (raw !== undefined) {
      this.storage.set<string>(StoreKeys.RESTORE_STATE, raw.toString());
    }
  }

  private setupWindow(win: window.Window): void {
    if (this.debugLaunch) {
      // 调试启动（hdc 自测，带 motu.debugPage）：保持亮屏，避免自测中途灭屏锁屏
      win.setWindowKeepScreenOn(true).catch((err: BusinessError) => {
        Log.w(`setWindowKeepScreenOn 失败 ${err.code}`);
      });
    }
    const isPc: boolean = deviceInfo.deviceType === '2in1';
    if (!isPc) {
      // 手机 / 平板：沉浸式，内容延伸到状态栏下（设计规范 6：标题栏沉浸式）
      win.setWindowLayoutFullScreen(true).catch((err: BusinessError) => {
        Log.w(`setWindowLayoutFullScreen 失败 ${err.code}`);
      });
      this.updateAvoidArea(win);
      win.on('avoidAreaChange', () => {
        this.updateAvoidArea(win);
      });
    }
    try {
      const props: window.WindowProperties = win.getWindowProperties();
      this.updateWindowSize(props.windowRect.width, props.windowRect.height);
      win.on('windowSizeChange', this.sizeListener);
    } catch (e) {
      Log.e(`窗口属性读取失败 ${(e as BusinessError).message}`);
    }
  }

  private updateWindowSize(widthPx: number, heightPx: number): void {
    const density: number = this.densityPixels();
    this.storage.set<number>(StoreKeys.WIN_WIDTH, widthPx / density);
    this.storage.set<number>(StoreKeys.WIN_HEIGHT, heightPx / density);
  }

  private updateAvoidArea(win: window.Window): void {
    const density: number = this.densityPixels();
    try {
      const sys: window.AvoidArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const nav: window.AvoidArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      this.storage.set<number>(StoreKeys.SAFE_TOP, sys.topRect.height / density);
      this.storage.set<number>(StoreKeys.SAFE_BOTTOM, nav.bottomRect.height / density);
    } catch (e) {
      Log.w(`避让区读取失败 ${(e as BusinessError).message}`);
    }
  }

  private densityPixels(): number {
    try {
      const d: number = display.getDefaultDisplaySync().densityPixels;
      return d > 0 ? d : 1;
    } catch (e) {
      return 1;
    }
  }
}
