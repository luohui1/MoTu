/*
 * EngineView（占位版，第 5 项替换为 XComponent + NAPI 实现）。
 */
import { AppActions } from '../model/AppActions';
import { Colors } from '../design/Tokens';
import { NoteKind } from '../workspace/NoteMeta';

@Component
export struct EngineView {
  @Prop noteId: string = '';
  @Prop kind: NoteKind = NoteKind.Map;
  @Prop title: string = '';
  actions?: AppActions;

  build() {
    Stack() {
      Text(`引擎视图：${this.title}`)
        .fontSize(14)
        .fontColor(Colors.textTertiary)
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgMap)
    .backgroundImage($r('app.media.map_dot_tile'), ImageRepeat.XY)
    .backgroundImageSize({ width: 24, height: 24 })
  }
}
