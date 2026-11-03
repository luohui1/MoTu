/*
 * 首页：按窗口宽度与设备类型选择 手机 / 平板 / 鸿蒙电脑 布局（layout/Breakpoint.ets）。
 * 依据：
 *   LocalStorage 页面共享：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-localstorage
 *     EntryAbility 用 windowStage.loadContent('pages/Index', storage) 传入窗口级 LocalStorage，
 *     这里用 LocalStorage.getShared() 取到同一实例（API 18 起推荐 UIContext.getSharedLocalStorage，API 12 仍用 getShared）。
 *   @Provide/@Consume：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-provide-and-consume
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
import { StoreKeys } from '../common/WantKeys';
import { Colors } from '../design/Tokens';

const storage: LocalStorage = LocalStorage.getShared();

@Entry(storage)
@Preview({ title: 'MatePad 横屏 · 平板主布局', deviceType: 'tablet' })
@Component
struct Index {
  @Provide('app') model: AppModel = new AppModel();
  @LocalStorageProp(StoreKeys.SAFE_TOP) @Watch('onSafeArea') safeTop: number = 0;
  @LocalStorageProp(StoreKeys.SAFE_BOTTOM) @Watch('onSafeArea') safeBottom: number = 0;
  private controller?: AppController;

  aboutToAppear(): void {
    const ctx: common.UIAbilityContext = getContext(this) as common.UIAbilityContext;
    this.controller = new AppController(this.model, this.getUIContext(), ctx);
    this.onSafeArea();
    this.controller.reloadNotes();
  }

  onSafeArea(): void {
    this.model.safeTop = this.safeTop;
    this.model.safeBottom = this.safeBottom;
  }

  private relayout(widthVp: number, heightVp: number): void {
    this.model.widthVp = widthVp;
    this.model.heightVp = heightVp;
    this.model.layout = Breakpoint.mode(widthVp, this.model.layoutOverride);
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
