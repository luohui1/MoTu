/*
 * 控件陈列页（骨架版，第 2 项替换为完整 Gallery）。
 */
@Entry
@Component
struct GalleryPage {
  build() {
    Column() {
      Text('控件陈列')
        .fontColor($r('app.color.text_primary'))
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_canvas'))
  }
}
