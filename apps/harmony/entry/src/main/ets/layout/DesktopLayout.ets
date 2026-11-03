/*
 * 鸿蒙电脑（2in1）布局（设计规范 3.2 + style-guide 第 7 节）：
 *   ┌───┬──────────────┬──────────────────────────────────────┐
 *   │栏 │ 列表 280     │ 文档 | 导图（同平板的分栏）              │
 *   │64 │              │                                        │
 *   └───┴──────────────┴──────────────────────────────────────┘
 *   - 顶部固定玻璃工具条（无圆角、密度高，高 44）：笔记名 · 搜索 / 撤销 / 重做 · 视图切换（含"复习"）· 新建 · ⋯
 *   - 最左 64vp 图标栏（学习集 / 复习 / 搜索 / 设置），L1；点"学习集"收起 / 展开列表栏
 *   - 列表行右键菜单（打开 / 在新窗口打开 / 重命名 / 删除），快捷键见 Shortcuts.ets
 *   - 窗口宽度 < 840vp 时自动收起列表栏
 *   - 窗口装饰（最小化 / 最大化 / 关闭）由系统标题栏提供
 */
import { AppActions } from '../model/AppActions';
import { AppModel, ViewMode, viewModeOf, VIEW_LABELS } from '../model/AppModel';
import { IconButton } from '../design/Buttons';
import { GlassInput } from '../design/GlassInput';
import { PenDock } from '../design/PenDock';
import { SegmentedControl } from '../design/SegmentedControl';
import { Colors, Dims, Motion } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { NoteList } from './NoteList';
import { moreMenu } from './MoreMenu';
import { NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 44;

@Component
export struct DesktopLayout {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private title(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? '墨图' : (n.title.length > 0 ? n.title : '未命名');
  }

  private listVisible(): boolean {
    return this.model.listColumnOpen && this.model.widthVp >= 840;
  }

  private toggleList(): void {
    this.getUIContext().animateTo({ duration: Motion.baseMs, curve: Motion.base() }, () => {
      this.model.listColumnOpen = !this.model.listColumnOpen;
    });
  }

  @Builder
  toolbarBuilder() {
    Row({ space: 2 }) {
      Text(this.title())
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .constraintSize({ maxWidth: 260 })
        .margin({ left: Dims.rail - 8, right: 8 })
      IconButton({ icon: 'search', touch: false, visualSize: 28, iconSize: 18,
        onTap: () => this.actions?.showToast('搜索：下一版接入（FTS5 在引擎）') })
      IconButton({ icon: 'undo-2', touch: false, visualSize: 28, iconSize: 18,
        isEnabled: this.model.openedId.length > 0, onTap: () => this.actions?.undo() })
      IconButton({ icon: 'redo-2', touch: false, visualSize: 28, iconSize: 18,
        isEnabled: this.model.openedId.length > 0, onTap: () => this.actions?.redo() })
      Blank()
      if (this.model.openedId.length > 0) {
        SegmentedControl({
          items: VIEW_LABELS,
          selected: this.model.viewMode,
          compact: true,
          onChange: (i: number) => this.actions?.setView(viewModeOf(i))
        })
      }
      Blank()
      IconButton({ icon: 'plus', touch: false, visualSize: 28, iconSize: 18, onTap: () => this.actions?.startNew() })
      IconButton({ icon: 'ellipsis', touch: false, visualSize: 28, iconSize: 18 })
        .bindMenu(moreMenu(this.model, this.actions))
    }
    .width('100%')
    .height(TOOLBAR_HEIGHT)
    .padding({ right: 12 })
    .alignItems(VerticalAlign.Center)
    .backgroundColor(Colors.glassFillStrong)
    .backgroundEffect({ radius: 12, saturation: 1.4 })
    .border({ width: { bottom: 1 }, color: Colors.lineSubtle })
  }

  @Builder
  rail() {
    Column({ space: 6 }) {
      IconButton({ icon: 'library', touch: false, selected: this.listVisible(), onTap: () => this.toggleList() })
      IconButton({ icon: 'rotate-ccw', touch: false, selected: this.model.viewMode === ViewMode.Review,
        onTap: () => this.actions?.setView(ViewMode.Review) })
      IconButton({ icon: 'search', touch: false,
        onTap: () => this.actions?.showToast('搜索：下一版接入') })
      IconButton({ icon: 'settings', touch: false, onTap: () => this.actions?.openGallery() })
      Blank()
      IconButton({ icon: 'plus', touch: false, glassy: true, onTap: () => this.actions?.startNew() })
    }
    .width(Dims.rail)
    .height('100%')
    .padding({ top: 12, bottom: 16 })
    .alignItems(HorizontalAlign.Center)
    .backgroundColor(Colors.glassFillStrong)
    .backgroundEffect({ radius: 12, saturation: 1.4 })
    .border({ width: { right: 1 }, color: Colors.lineSubtle })
  }

  @Builder
  listColumn() {
    Column({ space: 8 }) {
      Row() {
        Text('笔记')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textTertiary)
          .letterSpacing(0.6)
        Blank()
        Text(`${this.model.notes.length}`)
          .fontSize(11)
          .fontColor(Colors.textTertiary)
      }
      .width('100%')
      .padding({ left: 10, right: 10 })
      GlassInput({ placeholder: '搜索笔记', icon: 'search' })
      NoteList({ actions: this.actions })
        .layoutWeight(1)
    }
    .width(Dims.sidebar)
    .height('100%')
    .padding({ left: 10, right: 10, top: 12, bottom: 10 })
    .backgroundColor(Colors.glassFillStrong)
    .backgroundEffect({ radius: 12, saturation: 1.4 })
    .border({ width: { right: 1 }, color: Colors.lineSubtle })
    .transition(TransitionEffect.translate({ x: -Dims.sidebar }).combine(TransitionEffect.OPACITY))
  }

  build() {
    Column() {
      this.toolbarBuilder()
      Row() {
        this.rail()
        if (this.listVisible()) {
          this.listColumn()
        }
        Stack() {
          ContentArea({ actions: this.actions, portrait: false, topInset: 0 })
          if (this.model.openedId.length > 0 && this.model.viewMode !== ViewMode.Cards &&
            this.model.viewMode !== ViewMode.Review) {
            PenDock({
              slots: this.model.penSlots,
              selectedTool: this.model.penTool,
              selectedColor: this.model.penColor,
              writing: this.model.writing,
              isPc: true,
              onSelectTool: (t: number) => this.actions?.selectTool(t),
              onSelectColor: (c: string) => this.actions?.selectColor(c),
              onWidthChange: (slot: number, w: number) => this.actions?.setSlotWidth(slot, w),
              onPressureChange: (slot: number, on: boolean) => this.actions?.setSlotPressure(slot, on)
            })
              .position({ x: '50%', y: '100%' })
              .markAnchor({ x: '50%', y: '100%' })
              .offset({ x: 0, y: -14 })
          }
        }
        .layoutWeight(1)
        .height('100%')
      }
      .width('100%')
      .layoutWeight(1)
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
  }
}
