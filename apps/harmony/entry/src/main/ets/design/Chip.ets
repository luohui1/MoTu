/*
 * 标签 Chip（组件规范 4：柔和底 + 语义色文字，圆角 pill，高 24）。
 * 对照 style-guide .chip：高 24、左右 10、字号 12、字重 500。
 */
import { Radius, Semantic, SemanticColors } from './Tokens';

@Component
export struct Chip {
  @Prop label: string = '';
  @Prop semantic: Semantic = Semantic.Accent;
  /** 紧凑版（大纲行、列表里用，高 20、字号 11） */
  @Prop compact: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Text(this.label)
      .fontSize(this.compact ? 11 : 12)
      .fontWeight(FontWeight.Medium)
      .fontColor(SemanticColors.main(this.semantic))
      .height(this.compact ? 20 : 24)
      .padding({ left: this.compact ? 8 : 10, right: this.compact ? 8 : 10 })
      .backgroundColor(SemanticColors.soft(this.semantic))
      .borderRadius(Radius.pill)
      .maxLines(1)
      .onClick(() => this.onTap())
  }
}
