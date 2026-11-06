/*
 * 鸿蒙电脑（2in1）布局（设计规范 3.2 + style-guide 第 7 节）：
 *   ┌───┬──────────────┬──────────────────────────────────────┐
 *   │栏 │ 列表 280     │ 文档 | 导图（同平板的分栏）              │
 *   │64 │              │                                        │
 *   └───┴──────────────┴──────────────────────────────────────┘
 *   - 顶部固定工具条（无圆角、密度高，高 44，系统 backgroundBlurStyle）：笔记名 · 搜索 / 撤销 / 重做 · 视图切换
 *     （高级组件 SegmentButton，含"复习"）· 新建 · ⋯
 *   - 最左 64vp 图标栏（学习集 / 复习 / 搜索 / 设置）；点"学习集"收起 / 展开列表栏
 *   - 列表栏顶部是系统 Search；列表行右键菜单（打开 / 在新窗口打开 / 重命名 / 删除），快捷键见 Shortcuts.ets
 *   - 窗口宽度 < 840vp 时自动收起列表栏
 *   - 笔刷盘 PenDock 已下线：导图 / 画布页的笔栏由 EngineView 里的 InkToolbar 提供，手写页用 Pen Kit 自带工具栏
 *   - 窗口装饰（最小化 / 最大化 / 关闭）由系统标题栏提供
 * 依据（本机 SDK）：@ohos.arkui.advanced.SegmentButton.d.ets（options @ObjectLink + selectedIndexes @Link）；
 *   ets/component/search.d.ts（Search）。
 */
import { SegmentButton, SegmentButtonOptions } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, ViewMode, viewModeOf } from '../model/AppModel';
import { IconButton } from '../design/Buttons';
import { Colors, Dims, Motion } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { NoteList } from './NoteList';
import { moreMenu } from './MoreMenu';
import { NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 44;

@Component
export struct DesktopLayout {
  @Consume('app') @Watch('syncView') model: AppModel;
  actions?: AppActions;
  /** 视图切换（文档 / 导图 / 大纲 / 卡片墙 / 复习）：SegmentButton 最多 5 项，正好 */
  @State @Watch('onViewIdx') private viewIdx: number[] = [ViewMode.Map];
  @State private viewOptions: SegmentButtonOptions = SegmentButtonOptions.capsule({
    buttons: [{ text: '文档' }, { text: '导图' }, { text: '大纲' }, { text: '卡片墙' }, { text: '复习' }],
    multiply: false,
    fontSize: 12,
    selectedFontSize: 12,
    selectedFontWeight: FontWeight.Medium,
    selectedFontColor: Colors.textPrimary,
    selectedBackgroundColor: Colors.bgContent,
    backgroundColor: Colors.bgCanvas
  });

  aboutToAppear(): void {
    this.viewIdx = [this.model.viewMode];
  }

  /** 别处（侧栏"复习"、快捷键）改了视图时，分段控件跟着走 */
  syncView(): void {
    if (this.viewIdx.length === 0 || this.viewIdx[0] !== this.model.viewMode) {
      this.viewIdx = [this.model.viewMode];
    }
  }

  onViewIdx(): void {
    if (this.viewIdx.length > 0 && this.viewIdx[0] !== this.model.viewMode) {
      this.actions?.setView(viewModeOf(this.viewIdx[0]));
    }
  }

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
        Column() {
          SegmentButton({ options: this.viewOptions, selectedIndexes: $viewIdx })
        }
        .width(360)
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
    .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, { colorMode: ThemeColorMode.SYSTEM, adaptiveColor: AdaptiveColor.DEFAULT })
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
    .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, { colorMode: ThemeColorMode.SYSTEM, adaptiveColor: AdaptiveColor.DEFAULT })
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
      Search({ placeholder: '搜索笔记' })
        .width('100%')
        .height(36)
        .placeholderColor(Colors.textTertiary)
        .onSubmit(() => this.actions?.showToast('搜索：下一版接入'))
      NoteList({ actions: this.actions })
        .layoutWeight(1)
    }
    .width(Dims.sidebar)
    .height('100%')
    .padding({ left: 10, right: 10, top: 12, bottom: 10 })
    .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, { colorMode: ThemeColorMode.SYSTEM, adaptiveColor: AdaptiveColor.DEFAULT })
    .border({ width: { right: 1 }, color: Colors.lineSubtle })
    .transition(TransitionEffect.translate({ x: -Dims.sidebar }).combine(TransitionEffect.OPACITY)
      .animation({ duration: Motion.baseMs, curve: Motion.base() }))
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
