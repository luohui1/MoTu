/*
 * 选区气泡 ContextBubble（组件规范 4：选区上方，L3；最多 6 个主操作 + 更多；箭头指向选区）。
 * 对照 style-guide .bubble：内边距 6、项 36×36、分隔线 1×20、底部 12px 旋转方块做箭头。
 * 真实使用时由引擎给出选区矩形（getStateJson.selectionRect），外壳把气泡定位在其上方。
 */
import { GlassPanel } from './GlassPanel';
import { IconButton } from './Buttons';
import { Colors, GlassLevel, Motion, Radius } from './Tokens';

export class BubbleAction {
  id: string;
  icon: string;
  label: string;

  constructor(id: string, icon: string, label: string) {
    this.id = id;
    this.icon = icon;
    this.label = label;
  }
}

@Component
export struct ContextBubble {
  /** 高亮色（#RRGGBB），点击即高亮 */
  @Prop highlightColors: string[] = ['#EAC54F', '#3B82F6', '#F0586A'];
  @Prop actions: BubbleAction[] = [];
  @Prop activeId: string = '';
  @Prop touch: boolean = true;
  onHighlight: (color: string) => void = (color: string) => {
  };
  onAction: (id: string) => void = (id: string) => {
  };

  build() {
    Column() {
      GlassPanel({ level: GlassLevel.L3, radius: Radius.md }) {
        Row({ space: 2 }) {
          ForEach(this.highlightColors, (c: string) => {
            Stack() {
              Circle().width(14).height(14).fill(c)
            }
            .width(36)
            .height(36)
            .onClick(() => this.onHighlight(c))
          }, (c: string) => c)
          Column()
            .width(1)
            .height(20)
            .backgroundColor(Colors.lineSubtle)
            .margin({ left: 4, right: 4 })
          ForEach(this.actions.slice(0, 6), (a: BubbleAction) => {
            IconButton({
              icon: a.icon,
              selected: a.id === this.activeId,
              visualSize: 36,
              touch: this.touch,
              onTap: () => this.onAction(a.id)
            })
          }, (a: BubbleAction) => a.id)
          IconButton({ icon: 'ellipsis', visualSize: 36, touch: this.touch, onTap: () => this.onAction('more') })
        }
        .padding(6)
      }
      // 箭头：旋转 45° 的小方块，叠在面板底边下方
      Column()
        .width(12)
        .height(12)
        .backgroundColor(Colors.glassFillStrong)
        .rotate({ angle: 45 })
        .margin({ top: -6 })
        .zIndex(-1)
    }
    .alignItems(HorizontalAlign.Center)
    .transition(TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
      .animation({ duration: Motion.baseMs, curve: Motion.base() }))
  }
}
