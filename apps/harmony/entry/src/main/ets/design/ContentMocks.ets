/*
 * 内容区组件的 ArkUI 样式样张（只用于 GalleryPage 对照 style-guide 第 4 节）。
 * 真正的导图节点、大纲行、卡片、公式块、手写块由 Rust 引擎在 Surface 上绘制；
 * 这里的实现是"外壳侧的样式参考"，同时可复用到外壳里的列表 / 托盘等非引擎区域（如待整理托盘的卡片）。
 */
import { Chip, ChipSize } from '@kit.ArkUI';
import { Colors, Radius, Semantic, SemanticColors } from './Tokens';

/** 导图节点样张（组件规范 MapNode：白底 + 1px 描边 + 左侧 3px 分支色条；选中 accent 2px + 外发光） */
@Component
export struct MapNodeMock {
  @Prop title: string = '';
  @Prop branch: Semantic = Semantic.Sky;
  @Prop root: boolean = false;
  @Prop selected: boolean = false;
  /** 角标：∑ 公式 / ✎ 手写 / ▣ 图片 */
  @Prop badges: string[] = [];

  build() {
    if (this.root) {
      Text(this.title)
        .fontSize(16)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.onAccent)
        .padding({ left: 20, right: 20, top: 12, bottom: 12 })
        .borderRadius(Radius.lg)
        .linearGradient({ angle: 135, colors: [[Colors.accent, 0], [Colors.accent2, 1]] })
        .shadow({ radius: 12, color: Colors.accentGlow, offsetX: 0, offsetY: 8 })
    } else {
      Row({ space: 8 }) {
        Column()
          .width(3)
          .height(20)
          .borderRadius(2)
          .backgroundColor(SemanticColors.main(this.branch))
          .margin({ left: -12 })
        Text(this.title)
          .fontSize(14)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
        if (this.badges.length > 0) {
          Row({ space: 3 }) {
            ForEach(this.badges, (b: string) => {
              Text(b)
                .fontSize(10)
                .fontColor(Colors.accent)
                .width(16)
                .height(16)
                .textAlign(TextAlign.Center)
                .borderRadius(5)
                .backgroundColor(Colors.accentSoft)
            }, (b: string) => b)
          }
        }
      }
      .constraintSize({ minHeight: 36 })
      .padding({ left: 12, right: 14, top: 8, bottom: 8 })
      .borderRadius(Radius.md)
      .backgroundColor(Colors.nodeBg)
      .border({ width: this.selected ? 2 : 1, color: this.selected ? Colors.accent : Colors.lineSubtle, radius: Radius.md })
      .outline({ width: this.selected ? 4 : 0, color: Colors.accentSoft, radius: Radius.md + 2 })
      .shadow({ radius: 4, color: Colors.shadowGlass, offsetX: 0, offsetY: 2 })
    }
  }
}

/** 大纲行样张（组件规范 OutlineRow：折叠三角 + 圆点（分支色）+ 文本） */
@Component
export struct OutlineRowMock {
  @Prop title: string = '';
  @Prop depth: number = 0;
  /** '▼' 展开 / '▶' 折叠 / '·' 叶子 */
  @Prop marker: string = '·';
  @Prop branch: Semantic = Semantic.Sky;
  @Prop tag: string = '';

  build() {
    Row({ space: 8 }) {
      Text(this.marker).fontSize(10).fontColor(Colors.textTertiary).width(12)
      Circle().width(8).height(8).fill(SemanticColors.main(this.branch))
      Text(this.title).fontSize(14).fontColor(Colors.textPrimary)
      if (this.tag.length > 0) {
        // 高级组件 Chip（本机 @ohos.arkui.advanced.Chip.d.ets）：柔和底 + 语义色字
        Chip({
          label: { text: this.tag, fontColor: SemanticColors.main(Semantic.Rose), fontSize: 11 },
          backgroundColor: SemanticColors.soft(Semantic.Rose),
          size: ChipSize.SMALL
        })
      }
    }
    .height(36)
    .padding({ left: 8 + this.depth * 20, right: 8 })
    .borderRadius(8)
    .width('100%')
  }
}

/** 摘录卡片样张（组件规范 Card：白底、圆角 md、顶部 3px 高亮色条、摘录正文 + 来源行） */
@Component
export struct ExcerptCardMock {
  @Prop title: string = '';
  @Prop excerpt: string = '';
  @Prop source: string = '';
  @Prop color: Semantic = Semantic.Lemon;

  build() {
    Column() {
      Column().width('100%').height(3).backgroundColor(SemanticColors.main(this.color))
      Column({ space: 4 }) {
        if (this.title.length > 0) {
          Text(this.title).fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
        }
        Text(this.excerpt).fontSize(13).fontColor(Colors.textSecondary).lineHeight(20)
        Row() {
          Text(this.source).fontSize(12).fontColor(Colors.textTertiary)
          Blank()
          Text('定位原文 →').fontSize(12).fontColor(Colors.accent)
        }
        .width('100%')
        .margin({ top: 4 })
      }
      .alignItems(HorizontalAlign.Start)
      .padding({ left: 14, right: 14, top: 12, bottom: 12 })
    }
    .width('100%')
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.nodeBg)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .shadow({ radius: 5, color: Colors.shadowGlass, offsetX: 0, offsetY: 2 })
  }
}
