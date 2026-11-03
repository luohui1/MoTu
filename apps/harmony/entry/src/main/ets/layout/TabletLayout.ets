/*
 * 平板布局（MatePad 横屏主场景，设计规范 3.1 + style-guide 第 5 节）：
 *   - 顶部玻璃胶囊条（L2）：☰ · 笔记名 · 视图切换（文档 | 导图 | 大纲 | 卡片墙）· 搜索 · 撤销 · 重做 · 新建 · ⋯
 *   - 内容：左文档右导图，分隔条拖动吸附 0/30/50/70/100%；竖屏改上下分栏
 *   - 左侧栏（L1 玻璃）默认隐藏，从左缘滑出或点 ☰，覆盖在文档区上
 *   - 底部浮动笔刷盘（L2），书写时淡出
 * 依据：
 *   一多布局 https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/multi-device-app-dev-overview
 *   组件内转场 transition https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-transition-animation-component
 */
import { AppActions } from '../model/AppActions';
import { AppModel, ViewMode, viewModeOf, VIEW_LABELS } from '../model/AppModel';
import { GlassPanel } from '../design/GlassPanel';
import { IconButton } from '../design/Buttons';
import { GlassInput } from '../design/GlassInput';
import { PenDock } from '../design/PenDock';
import { SegmentedControl } from '../design/SegmentedControl';
import { Colors, Dims, GlassLevel, Motion, Radius } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { NoteList } from './NoteList';
import { moreMenu } from './MoreMenu';
import { NoteMeta } from '../workspace/NoteMeta';
import { curves } from '@kit.ArkUI';

const TOP_BAR_HEIGHT: number = 44;

@Component
export struct TabletLayout {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private title(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? '墨图' : (n.title.length > 0 ? n.title : '未命名');
  }

  private portrait(): boolean {
    return this.model.heightVp > this.model.widthVp;
  }

  private setSidebar(open: boolean): void {
    this.getUIContext().animateTo({ curve: curves.springMotion(0.38, 0.86) }, () => {
      this.model.sidebarOpen = open;
    });
  }

  @Builder
  topBar() {
    GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, fillParent: true }) {
      Row({ space: 4 }) {
        IconButton({ icon: 'menu', onTap: () => this.setSidebar(!this.model.sidebarOpen) })
        Text(this.title())
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .constraintSize({ maxWidth: 240 })
          .margin({ left: 6 })
        Blank()
        if (this.model.openedId.length > 0) {
          SegmentedControl({
            items: VIEW_LABELS.slice(0, 4),
            selected: Math.min(this.model.viewMode, ViewMode.Cards),
            onChange: (i: number) => this.actions?.setView(viewModeOf(i))
          })
        }
        Blank()
        IconButton({ icon: 'search', onTap: () => this.actions?.showToast('搜索：下一版接入（FTS5 在引擎）') })
        if (this.model.openedId.length > 0) {
          IconButton({ icon: 'undo-2', onTap: () => this.actions?.undo() })
          IconButton({ icon: 'redo-2', onTap: () => this.actions?.redo() })
        }
        IconButton({ icon: 'plus', onTap: () => this.actions?.startNew() })
        IconButton({ icon: 'ellipsis' })
          .bindMenu(moreMenu(this.model, this.actions))
      }
      .width('100%')
      .height('100%')
      .padding({ left: 8, right: 8 })
      .alignItems(VerticalAlign.Center)
    }
  }

  @Builder
  sidebar() {
    GlassPanel({ level: GlassLevel.L1, radius: Radius.lg, fillParent: true, contentAlign: Alignment.TopStart }) {
      Column({ space: 10 }) {
        Row({ space: 4 }) {
          Text('墨图')
            .fontSize(20)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.textPrimary)
          Blank()
          IconButton({ icon: 'plus', onTap: () => this.actions?.startNew() })
          IconButton({ icon: 'x', onTap: () => this.setSidebar(false) })
        }
        .width('100%')
        GlassInput({ placeholder: '搜索笔记', icon: 'search' })
        Text('笔记')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textTertiary)
          .letterSpacing(0.5)
          .margin({ top: 6 })
        NoteList({ actions: this.actions })
          .layoutWeight(1)
        Row({ space: 4 }) {
          IconButton({ icon: 'settings', onTap: () => this.actions?.openGallery() })
          Text('设置与控件陈列')
            .fontSize(13)
            .fontColor(Colors.textSecondary)
            .onClick(() => this.actions?.openGallery())
        }
      }
      .width('100%')
      .height('100%')
      .padding(14)
      .alignItems(HorizontalAlign.Start)
    }
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // L0 内容
      ContentArea({
        actions: this.actions,
        portrait: this.portrait(),
        topInset: this.model.safeTop + 12 + TOP_BAR_HEIGHT
      })

      // 顶部玻璃胶囊条
      Column() {
        this.topBar()
      }
      .height(TOP_BAR_HEIGHT)
      .width('100%')
      .padding({ left: 12, right: 12 })
      .position({ x: 0, y: this.model.safeTop + 12 })
      .opacity(this.model.writing ? 0.35 : 1)
      .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })

      // 底部笔刷盘（打开笔记后显示）
      if (this.model.openedId.length > 0 && this.model.viewMode !== ViewMode.Cards) {
        PenDock({
          slots: this.model.penSlots,
          selectedTool: this.model.penTool,
          selectedColor: this.model.penColor,
          writing: this.model.writing,
          onSelectTool: (t: number) => this.actions?.selectTool(t),
          onSelectColor: (c: string) => this.actions?.selectColor(c),
          onWidthChange: (slot: number, w: number) => this.actions?.setSlotWidth(slot, w),
          onPressureChange: (slot: number, on: boolean) => this.actions?.setSlotPressure(slot, on)
        })
          .position({ x: '50%', y: '100%' })
          .markAnchor({ x: '50%', y: '100%' })
          .offset({ x: 0, y: -(14 + this.model.safeBottom) })
      }

      // 左缘滑出热区（只认手指，笔从左缘起笔不触发）
      Column()
        .width(20)
        .height('100%')
        .position({ x: 0, y: 0 })
        .hitTestBehavior(HitTestMode.Transparent)
        .gesture(
          PanGesture({ direction: PanDirection.Right, distance: 12 })
            .onActionEnd((event: GestureEvent) => {
              if (event.sourceTool !== SourceTool.Pen && event.offsetX > 40) {
                this.setSidebar(true);
              }
            })
        )

      // 侧栏遮罩 + 侧栏
      if (this.model.sidebarOpen) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor(Colors.scrim)
          .transition(TransitionEffect.OPACITY.animation({ duration: Motion.baseMs, curve: Curve.EaseOut }))
          .onClick(() => this.setSidebar(false))
      }
      Column() {
        this.sidebar()
      }
      .width(Dims.sidebar)
      .height('100%')
      .padding({ top: this.model.safeTop + 12, bottom: 12 + this.model.safeBottom })
      .margin({ left: 12 })
      .translate({ x: this.model.sidebarOpen ? 0 : -(Dims.sidebar + 24) })
      .gesture(
        PanGesture({ direction: PanDirection.Left, distance: 12 })
          .onActionEnd((event: GestureEvent) => {
            if (event.offsetX < -40) {
              this.setSidebar(false);
            }
          })
      )
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
  }
}
