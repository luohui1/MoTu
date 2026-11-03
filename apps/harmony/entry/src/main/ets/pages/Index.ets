/*
 * 首页（骨架版，第 3 项替换为一多布局）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-localstorage
 *   EntryAbility 用 windowStage.loadContent('pages/Index', storage) 传入窗口级 LocalStorage，
 *   页面用 LocalStorage.getShared() 取到同一实例（API 18 起推荐 UIContext.getSharedLocalStorage，API 12 仍用 getShared）。
 */
const storage: LocalStorage = LocalStorage.getShared();

@Entry(storage)
@Component
struct Index {
  build() {
    Column() {
      Text('墨图')
        .fontSize(30)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor($r('app.color.bg_canvas'))
  }
}
