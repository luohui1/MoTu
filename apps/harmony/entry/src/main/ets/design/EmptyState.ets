/*
 * 空状态（首页空笔记本 / 空文件夹 / 回收站空 / 收藏空 / 搜索无结果）：插画 + 一句话 + 可选提示。
 * 插画来自 素材/图片/空状态/（AI 生成、原创，深浅各一版，由 tools/sync-assets.cjs 同步为 media/il_empty_*），
 * 见 design/Illustrations.ets。没有对应插画时退回 SymbolGlyph。
 * 书写区不用它；只出现在列表为空的内容区中央，没有动画。
 */
import { emptyArt } from './Illustrations';
import { Colors, Space, TypeScale } from './Tokens';

function fallbackSymbol(kind: string): Resource {
  switch (kind) {
    case 'folder':
      return $r('sys.symbol.folder');
    case 'trash':
      return $r('sys.symbol.trash');
    case 'starred':
      return $r('sys.symbol.star');
    case 'search':
      return $r('sys.symbol.magnifyingglass');
    default:
      return $r('sys.symbol.doc_text');
  }
}

@Component
export struct EmptyState {
  /** 'notes' | 'folder' | 'trash' | 'starred' | 'search' */
  @Prop kind: string = 'notes';
  @Prop text: string = '';
  @Prop hint: string = '';
  /** 紧凑（侧栏 / 样稿里）：插画 120，外边距减半 */
  @Prop compact: boolean = false;

  private artSize(): number {
    return this.compact ? 120 : 180;
  }

  build() {
    Column({ space: Space.s8 }) {
      if (emptyArt(this.kind) !== undefined) {
        Image(emptyArt(this.kind))
          .width(this.artSize())
          .height(this.artSize())
          .objectFit(ImageFit.Contain)
          .draggable(false)
      } else {
        SymbolGlyph(fallbackSymbol(this.kind))
          .fontSize(this.compact ? 36 : 48)
          .fontColor([Colors.textTertiary])
          .margin({ bottom: Space.s4 })
      }
      Text(this.text)
        .fontSize(TypeScale.uiBody)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textSecondary)
        .textAlign(TextAlign.Center)
      if (this.hint.length > 0) {
        Text(this.hint)
          .fontSize(TypeScale.uiCaption)
          .fontColor(Colors.textTertiary)
          .textAlign(TextAlign.Center)
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .padding({ top: this.compact ? Space.s16 : Space.s48, bottom: this.compact ? Space.s16 : Space.s48 })
  }
}
