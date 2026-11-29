/*
 * 手机布局（设计规范 3.3、文档/04 2.1"手机"）：
 *   - 没打开笔记：顶栏（分区名 · 搜索 · 新建 · ⋯）+ 内容（与平板同一个 HomeContent：书架 / 最近 / 收藏 / 回收站）
 *     + 系统 Tabs 底栏四项：首页 / 最近 / 收藏 / 我的（图标用 SymbolGlyph，底栏 backgroundBlurStyle）；
 *     侧栏的内容收进"我的"Tab（回收站、导图主题、手写纸张、控件陈列）。
 *   - 打开笔记：顶栏（返回 · 笔记名 · ⋯）+ 内容区竖屏（ContentArea portrait），导图工具栏 / Pen Kit 工具栏
 *     由各自页面提供，放不下时左右滑（design/CardToolbar.ets）。书写区不加任何动画。
 * 依据（本机 SDK ets/component/tabs.d.ts、tab_content.d.ts）：Tabs({ barPosition: BarPosition.End, index })、
 *   TabContent.tabBar(BottomTabBarStyle.of(TabBarSymbol, text))、Tabs.barBackgroundBlurStyle。
 */
import { SymbolGlyphModifier } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, PickerKind } from '../model/AppModel';
import { Colors, Dims, Radius, Space, TypeScale } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { HomeContent } from './HomeContent';
import { moreMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

const TOP_BAR_HEIGHT: number = 52;

/** 底栏前三项 → 首页分区（"我的"没有独立分区，index 3） */
const TAB_SECTIONS: HomeSection[] = [HomeSection.Home, HomeSection.Recent, HomeSection.Starred];

@Component
export struct PhoneLayout {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private tab: number = 0;

  private title(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    if (n !== undefined) {
      return n.title.length > 0 ? n.title : '未命名';
    }
    switch (this.model.section) {
      case HomeSection.Recent:
        return '最近';
      case HomeSection.Starred:
        return '收藏';
      case HomeSection.Trash:
        return '回收站';
      case HomeSection.Search:
        return '搜索';
      case HomeSection.Tags:
        return this.model.tagFilter.length > 0 ? `#${this.model.tagFilter}` : '标签管理';
      case HomeSection.Templates:
        return '模板中心';
      case HomeSection.Settings:
        return '设置';
      case HomeSection.Notebook:
        return this.model.notebook(this.model.notebookId)?.name ?? '墨图';
      default:
        return '墨图';
    }
  }

  /** 是否处于非底栏主分区的二级页面（笔记本内页 / 搜索 / 标签 / 模板 / 回收站 / 设置） */
  private inSubPage(): boolean {
    const s: HomeSection = this.model.section;
    return s === HomeSection.Notebook
      || s === HomeSection.Search
      || s === HomeSection.Tags
      || s === HomeSection.Templates
      || s === HomeSection.Trash
      || s === HomeSection.Settings;
  }

  private isOpenedInk(): boolean {
    return this.model.openedNote()?.kind === NoteKind.Ink;
  }

  private exportOpened(): void {
    const id: string = this.model.openedNote()?.id ?? '';
    if (id.length > 0) {
      this.actions?.exportNote(id);
    }
  }

  private backFromSubPage(): void {
    const target: HomeSection = this.tab < TAB_SECTIONS.length ? TAB_SECTIONS[this.tab] : HomeSection.Home;
    this.actions?.openSection(target);
  }

  private tabSymbol(normal: Resource, selected: Resource): TabBarSymbol {
    const s: TabBarSymbol = {
      normal: new SymbolGlyphModifier(normal).fontColor([Colors.textSecondary]),
      selected: new SymbolGlyphModifier(selected).fontColor([Colors.accent])
    };
    return s;
  }

  @Builder
  circleButton(icon: Resource, label: string, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([Colors.textPrimary])
    }
    .width(Dims.hitTouch)
    .height(Dims.hitTouch)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(onTap)
  }

  @Builder
  compactButton(icon: Resource, label: string, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(20)
        .fontColor([Colors.textPrimary])
    }
    .width(38)
    .height(38)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(onTap)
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

  // ---------- 顶栏 ----------
  @Builder
  homeBar() {
    Row({ space: Space.s4 }) {
      Text(this.title())
        .fontSize(TypeScale.uiTitle)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
        .margin({ left: Space.s12 })
      this.circleButton($r('sys.symbol.magnifyingglass'), '搜索', () => this.actions?.openSearch())
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.plus'))
          .fontSize(22)
          .fontColor([Colors.textPrimary])
      }
      .width(Dims.hitTouch)
      .height(Dims.hitTouch)
      .backgroundColor(Color.Transparent)
      .accessibilityText('新建')
      .bindMenu(this.newNoteMenu())
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.more'))
          .fontSize(22)
          .fontColor([Colors.textPrimary])
      }
      .width(Dims.hitTouch)
      .height(Dims.hitTouch)
      .backgroundColor(Color.Transparent)
      .accessibilityText('更多')
      .bindMenu(moreMenu(this.model, this.actions))
    }
    .width('100%')
    .height(TOP_BAR_HEIGHT)
    .padding({ left: Space.s8, right: Space.s8 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  subPageBar() {
    Row({ space: Space.s4 }) {
      this.circleButton($r('sys.symbol.chevron_left'), '返回', () => this.backFromSubPage())
      Text(this.title())
        .fontSize(TypeScale.uiTitle)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      if (this.model.section === HomeSection.Notebook) {
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.plus'))
            .fontSize(22)
            .fontColor([Colors.textPrimary])
        }
        .width(Dims.hitTouch)
        .height(Dims.hitTouch)
        .backgroundColor(Color.Transparent)
        .accessibilityText('新建')
        .bindMenu(this.newNoteMenu())
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.more'))
            .fontSize(22)
            .fontColor([Colors.textPrimary])
        }
        .width(Dims.hitTouch)
        .height(Dims.hitTouch)
        .backgroundColor(Color.Transparent)
        .accessibilityText('更多')
        .bindMenu(moreMenu(this.model, this.actions))
      }
    }
    .width('100%')
    .height(TOP_BAR_HEIGHT)
    .padding({ left: Space.s8, right: Space.s8 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  editorBar() {
    Row({ space: 2 }) {
      this.compactButton($r('sys.symbol.chevron_left'), '返回', () => this.actions?.closeNote())
      Text(this.title())
        .fontSize(TypeScale.uiBody)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      if (!this.isOpenedInk()) {
        this.compactButton($r('sys.symbol.undo'), '撤销', () => this.actions?.undo())
        this.compactButton($r('sys.symbol.redo'), '重做', () => this.actions?.redo())
      }
      this.compactButton($r('sys.symbol.share'), '导出与分享', () => this.exportOpened())
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.more'))
          .fontSize(20)
          .fontColor([Colors.textPrimary])
      }
      .width(38)
      .height(38)
      .backgroundColor(Color.Transparent)
      .accessibilityText('更多')
      .bindMenu(moreMenu(this.model, this.actions))
    }
    .width('100%')
    .height(TOP_BAR_HEIGHT)
    .padding({ left: Space.s8, right: Space.s8 })
    .alignItems(VerticalAlign.Center)
  }

  // ---------- "我的"Tab：侧栏里的东西 ----------
  @Builder
  meRow(icon: Resource, label: string, onTap: () => void) {
    Row({ space: Space.s12 }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([Colors.textSecondary])
      Text(label)
        .fontSize(TypeScale.uiBody)
        .fontColor(Colors.textPrimary)
        .layoutWeight(1)
      SymbolGlyph($r('sys.symbol.chevron_right'))
        .fontSize(16)
        .fontColor([Colors.textTertiary])
    }
    .width('100%')
    .height(56)
    .padding({ left: Space.s16, right: Space.s16 })
    .stateStyles({
      pressed: {
        .backgroundColor(Colors.accentSoft)
      },
      normal: {
        .backgroundColor(Color.Transparent)
      }
    })
    .onClick(onTap)
  }

  @Builder
  meTab() {
    Scroll() {
      Column({ space: Space.s12 }) {
        Column() {
          this.meRow($r('sys.symbol.bookmark'), '标签管理', () => this.actions?.openTag(''))
          Divider().color(Colors.lineSubtle).margin({ left: Space.s16 })
          this.meRow($r('sys.symbol.doc_plaintext_and_pencil'), '模板中心', () => this.actions?.openTemplates())
          Divider().color(Colors.lineSubtle).margin({ left: Space.s16 })
          this.meRow($r('sys.symbol.trash'), '回收站', () => {
            this.actions?.openSection(HomeSection.Trash);
          })
        }
        .width('100%')
        .borderRadius(Radius.md)
        .backgroundColor(Colors.bgContent)
        .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
        .clip(true)

        Column() {
          this.meRow($r('sys.symbol.paintpalette'), '导图主题', () => this.actions?.openPicker(PickerKind.Theme))
          Divider().color(Colors.lineSubtle).margin({ left: Space.s16 })
          this.meRow($r('sys.symbol.doc_plaintext'), '手写纸张', () => this.actions?.openPicker(PickerKind.Paper))
          Divider().color(Colors.lineSubtle).margin({ left: Space.s16 })
          this.meRow($r('sys.symbol.gearshape'), '设置', () => this.actions?.openSettings())
        }
        .width('100%')
        .borderRadius(Radius.md)
        .backgroundColor(Colors.bgContent)
        .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
        .clip(true)

        if (this.model.devMode) {
          Column() {
            this.meRow($r('sys.symbol.square_grid_2x2'), '控件陈列（设计样稿）', () => this.actions?.openGallery())
            Divider().color(Colors.lineSubtle).margin({ left: Space.s16 })
            this.meRow($r('sys.symbol.arrow_clockwise'), '重新读取笔记', () => this.actions?.reloadNotes())
          }
          .width('100%')
          .borderRadius(Radius.md)
          .backgroundColor(Colors.bgContent)
          .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
          .clip(true)
        }

        Text('墨图 · 随身便携视图')
          .fontSize(TypeScale.uiCaption)
          .fontColor(Colors.textTertiary)
          .width('100%')
          .textAlign(TextAlign.Center)
          .padding({ top: Space.s8 })
      }
      .width('100%')
      .padding({ left: Space.s16, right: Space.s16, top: Space.s8, bottom: Space.s24 })
    }
    .width('100%')
    .height('100%')
    .align(Alignment.Top)
    .scrollBar(BarState.Off)
  }

  /** 首页 / 最近 / 收藏内容区（HomeContent 按 section 切换） */
  @Builder
  homeTab() {
    HomeContent({ actions: this.actions })
  }

  private onTabChange(index: number): void {
    this.tab = index;
    if (index < TAB_SECTIONS.length) {
      this.actions?.openSection(TAB_SECTIONS[index]);
    }
  }

  build() {
    Column() {
      if (this.model.openedNote() !== undefined) {
        this.editorBar()
        ContentArea({ actions: this.actions, portrait: true, topInset: 0 })
          .layoutWeight(1)
      } else if (this.inSubPage()) {
        this.subPageBar()
        HomeContent({ actions: this.actions })
          .layoutWeight(1)
      } else {
        if (this.tab < TAB_SECTIONS.length) {
          this.homeBar()
        } else {
          Row() {
            Text('我的')
              .fontSize(TypeScale.uiTitle)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textPrimary)
              .margin({ left: Space.s20 })
          }
          .width('100%')
          .height(TOP_BAR_HEIGHT)
          .alignItems(VerticalAlign.Center)
        }
        Tabs({ barPosition: BarPosition.End, index: this.tab }) {
          TabContent() {
            this.homeTab()
          }
          .tabBar(BottomTabBarStyle.of(this.tabSymbol($r('sys.symbol.house'), $r('sys.symbol.house_fill')), '首页'))
          TabContent() {
            this.homeTab()
          }
          .tabBar(BottomTabBarStyle.of(this.tabSymbol($r('sys.symbol.clock'), $r('sys.symbol.clock_fill')), '最近'))
          TabContent() {
            this.homeTab()
          }
          .tabBar(BottomTabBarStyle.of(this.tabSymbol($r('sys.symbol.star'), $r('sys.symbol.star_fill')), '收藏'))
          TabContent() {
            this.meTab()
          }
          .tabBar(BottomTabBarStyle.of(this.tabSymbol($r('sys.symbol.person'), $r('sys.symbol.person_fill')), '我的'))
        }
        .layoutWeight(1)
        .scrollable(false)
        .animationDuration(0)
        .barBackgroundBlurStyle(BlurStyle.COMPONENT_THICK)
        .barHeight(56 + this.model.safeBottom)
        .onChange((index: number) => this.onTabChange(index))
      }
    }
    .width('100%')
    .height('100%')
    .padding({ top: this.model.safeTop })
    .backgroundColor(Colors.bgCanvas)
  }
}
