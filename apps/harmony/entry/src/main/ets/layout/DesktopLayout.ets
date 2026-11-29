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
import { AppModel, HomeSection, ViewMode } from '../model/AppModel';
import { RoundIconBtn } from '../design/Buttons';
import { Colors, Dims, Motion, Radius, Space } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { NoteList } from './NoteList';
import { moreMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 46;

@Component
export struct DesktopLayout {
  @Consume('app') @Watch('syncView') model: AppModel;
  actions?: AppActions;
  /** 导图 / 大纲双视图切换（已精简掉已废弃的文档 / 卡片墙 / 复习模式） */
  @State @Watch('onViewIdx') private viewIdx: number[] = [0];
  @State private viewOptions: SegmentButtonOptions = SegmentButtonOptions.capsule({
    buttons: [{ text: '导图' }, { text: '大纲' }],
    multiply: false,
    fontSize: 12,
    selectedFontSize: 12,
    selectedFontWeight: FontWeight.Medium,
    selectedFontColor: Colors.textPrimary,
    selectedBackgroundColor: Colors.bgContent,
    backgroundColor: Colors.bgCanvas
  });

  private segmentOfView(mode: ViewMode): number {
    return mode === ViewMode.Outline ? 1 : 0;
  }

  aboutToAppear(): void {
    this.viewIdx = [this.segmentOfView(this.model.viewMode)];
  }

  /** 外部（快捷键等）改了视图时，分段控件跟着走 */
  syncView(): void {
    const target: number = this.segmentOfView(this.model.viewMode);
    if (this.viewIdx.length === 0 || this.viewIdx[0] !== target) {
      this.viewIdx = [target];
    }
  }

  onViewIdx(): void {
    if (this.viewIdx.length > 0) {
      const mode: ViewMode = this.viewIdx[0] === 1 ? ViewMode.Outline : ViewMode.Map;
      if (mode !== this.model.viewMode) {
        this.actions?.setView(mode);
      }
    }
  }

  private title(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? '墨图' : (n.title.length > 0 ? n.title : '未命名');
  }

  private isOpenedInk(): boolean {
    return this.model.openedNote()?.kind === NoteKind.Ink;
  }

  private inHomeSection(section: HomeSection): boolean {
    return this.model.openedId.length === 0 && this.model.section === section;
  }

  private exportOpened(): void {
    const id: string = this.model.openedNote()?.id ?? '';
    if (id.length > 0) {
      this.actions?.exportNote(id);
    }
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
  newNoteMenu() {
    Menu() {
      MenuItem({ content: '新建思维导图' })
        .onClick(() => this.actions?.chooseKind(NoteKind.Map))
      MenuItem({ content: '新建手写笔记' })
        .onClick(() => this.actions?.chooseKind(NoteKind.Ink))
      MenuItem({ content: '从模板创建…' })
        .onClick(() => this.actions?.openTemplates())
    }
  }

  @Builder
  toolbarBuilder() {
    Row({ space: Space.s4 }) {
      Text(this.title())
        .fontSize(15)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .constraintSize({ maxWidth: 240 })
        .margin({ left: 16, right: Space.s8 })
      if (this.model.openedId.length > 0) {
        if (!this.isOpenedInk()) {
          RoundIconBtn({ icon: $r('sys.symbol.undo'), label: '撤销', onTap: () => this.actions?.undo() })
          RoundIconBtn({ icon: $r('sys.symbol.redo'), label: '重做', onTap: () => this.actions?.redo() })
        }
        RoundIconBtn({ icon: $r('sys.symbol.share'), label: '导出与分享', onTap: () => this.exportOpened() })
      }
      Blank()
      if (this.model.openedId.length > 0 && !this.isOpenedInk()) {
        Column() {
          SegmentButton({ options: this.viewOptions, selectedIndexes: $viewIdx })
        }
        .width(156)
      }
      Blank()
      Row({ space: Space.s4 }) {
        SymbolGlyph($r('sys.symbol.plus'))
          .fontSize(13)
          .fontColor([Colors.accent])
        Text('导图')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.accent)
      }
      .height(30)
      .padding({ left: 10, right: 12 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.accentSoft)
      .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.96 })
      .onClick(() => this.actions?.chooseKind(NoteKind.Map))

      Row({ space: Space.s4 }) {
        SymbolGlyph($r('sys.symbol.plus'))
          .fontSize(13)
          .fontColor([Colors.textPrimary])
        Text('手写')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
      }
      .height(30)
      .padding({ left: 10, right: 12 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.bgCanvas)
      .border({ width: 1, color: Colors.lineSubtle })
      .clickEffect({ level: ClickEffectLevel.LIGHT, scale: 0.96 })
      .onClick(() => this.actions?.chooseKind(NoteKind.Ink))

      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.more'))
          .fontSize(18)
          .fontColor([Colors.textSecondary])
      }
      .width(34)
      .height(34)
      .backgroundColor(Color.Transparent)
      .accessibilityText('更多')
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
    Column({ space: 8 }) {
      RoundIconBtn({
        icon: $r('sys.symbol.open_sidebar'),
        label: '笔记列表',
        active: this.listVisible(),
        onTap: () => this.toggleList()
      })
      RoundIconBtn({
        icon: $r('sys.symbol.house'),
        label: '首页',
        active: this.inHomeSection(HomeSection.Home),
        onTap: () => this.actions?.openSection(HomeSection.Home)
      })
      RoundIconBtn({
        icon: $r('sys.symbol.doc_plaintext_and_pencil'),
        label: '模板中心',
        active: this.inHomeSection(HomeSection.Templates),
        onTap: () => this.actions?.openTemplates()
      })
      RoundIconBtn({
        icon: $r('sys.symbol.bookmark'),
        label: '标签管理',
        active: this.inHomeSection(HomeSection.Tags),
        onTap: () => this.actions?.openTag('')
      })
      RoundIconBtn({
        icon: $r('sys.symbol.magnifyingglass'),
        label: '搜索',
        active: this.inHomeSection(HomeSection.Search),
        onTap: () => this.actions?.openSearch()
      })
      Blank()
      RoundIconBtn({
        icon: $r('sys.symbol.gearshape'),
        label: '设置',
        active: this.inHomeSection(HomeSection.Settings),
        onTap: () => this.actions?.openSettings()
      })
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.plus'))
          .fontSize(18)
          .fontColor([Colors.onAccent])
      }
      .width(38)
      .height(38)
      .backgroundColor(Colors.accent)
      .accessibilityText('新建笔记')
      .bindMenu(this.newNoteMenu())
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
        .onSubmit((value: string) => {
          this.actions?.openSearch();
          this.actions?.search(value);
        })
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
