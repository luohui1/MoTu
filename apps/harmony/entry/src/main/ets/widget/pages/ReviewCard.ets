/*
 * 服务卡片 UI："今日复习"（2×2 / 2×4，占位）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-ui-widget-page-overview
 * 卡片里不能用玻璃模糊（卡片渲染在桌面进程，且模糊开销大），用柔和底色 + 强调色数字。
 * 颜色写成资源引用，深色模式自动切换。
 */
let storageCard: LocalStorage = new LocalStorage();

@Entry(storageCard)
@Component
struct ReviewCard {
  @LocalStorageProp('due') due: number = 0;
  @LocalStorageProp('total') total: number = 0;
  @LocalStorageProp('studySet') studySet: string = '';

  build() {
    Column({ space: 6 }) {
      Text($r('app.string.review_card_title'))
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_secondary'))
      if (this.due > 0) {
        Text(this.due.toString())
          .fontSize(36)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.accent'))
        Text(`共 ${this.total} 张 · ${this.studySet}`)
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      } else {
        Text($r('app.string.review_card_empty'))
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .textAlign(TextAlign.Center)
      }
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .padding(12)
    .backgroundColor($r('app.color.bg_canvas'))
    .onClick(() => {
      // 点击拉起应用首页（API 10+ 写法）
      postCardAction(this, {
        action: 'router',
        abilityName: 'EntryAbility',
        params: {
          from: 'reviewCard'
        }
      });
    })
  }
}
