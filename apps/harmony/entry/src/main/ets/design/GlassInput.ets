/*
 * 输入框（组件规范 4：玻璃填充，聚焦 accent 2px 外发光）。
 * 对照 style-guide .input：高 36、左右 12、圆角 10。
 * 依据：TextInput https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-textinput
 */
import { Colors, Radius } from './Tokens';
import { LucideIcon } from './LucideIcon';

@Component
export struct GlassInput {
  @Prop placeholder: string = '';
  @Prop text: string = '';
  /** 可选前置图标（例如 search） */
  @Prop icon: string = '';
  @Prop autoFocus: boolean = false;
  @State private focused: boolean = false;
  onChange: (value: string) => void = (value: string) => {
  };
  onSubmit: (value: string) => void = (value: string) => {
  };

  private outlineOpts(): OutlineOptions {
    if (this.focused) {
      const on: OutlineOptions = { width: 2, color: Colors.accent, radius: Radius.sm };
      return on;
    }
    const off: OutlineOptions = { width: 0.5, color: Colors.glassStrokeOut, radius: Radius.sm };
    return off;
  }

  build() {
    Row({ space: 6 }) {
      if (this.icon.length > 0) {
        LucideIcon({ name: this.icon, size: 18, color: Colors.textTertiary })
      }
      TextInput({ placeholder: this.placeholder, text: this.text })
        .layoutWeight(1)
        .height(36)
        .padding(0)
        .fontSize(14)
        .fontColor(Colors.textPrimary)
        .placeholderColor(Colors.textTertiary)
        .caretColor(Colors.accent)
        .backgroundColor(Color.Transparent)
        .borderRadius(0)
        .defaultFocus(this.autoFocus)
        .onFocus(() => {
          this.focused = true;
        })
        .onBlur(() => {
          this.focused = false;
        })
        .onChange((value: string) => {
          this.onChange(value);
        })
        .onSubmit((enterKey: EnterKeyType, event: SubmitEvent) => {
          this.onSubmit(event.text);
        })
    }
    .width('100%')
    .height(36)
    .padding({ left: 12, right: 12 })
    .borderRadius(Radius.sm)
    .backgroundColor(Colors.glassFillStrong)
    .border({ width: 1, color: Colors.glassStrokeIn, radius: Radius.sm })
    .outline(this.outlineOpts())
    .animation({ duration: 120, curve: Curve.EaseOut })
  }
}
