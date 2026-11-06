/*
 * 平板布局（对照华为笔记 / Goodnotes：左侧可收起的笔记列表 + 顶部一条工具栏 + 干净的内容区）：
 *   - SideBarContainer（AUTO：宽屏嵌入、窄屏覆盖）承载笔记列表，工具栏左端按钮收起 / 展开；
 *   - 顶栏两种（07 打磨清单 R1，2026-11-06 去掉标签页条）：首页“侧栏开关 · 当前位置 · 搜索 · ＋”；
 *     编辑页“‹ 返回 · 可改的标题 · ↶ ↷ · 分享 · ⋯”；
 *     图标全部用系统 SymbolGlyph（sys.symbol.*，名称取自 SDK ets-loader/sysResource.js）；
 *   - 手写笔记用 Pen Kit 自带工具栏；导图页底部是同样形式的一条浮动工具（见 EngineView.mapDock）。
 * 依据：
 *   SideBarContainer https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-sidebarcontainer
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 */
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, SIDEBAR_EMBED_MIN } from '../model/AppModel';
import { Colors, Dims, Motion } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { HomeSidebar } from './HomeSidebar';
import { noteMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 52;

/** 编辑页顶栏的标题：直接改（回车 / 失焦提交，空 = “未命名”）；换笔记时跟着换 */
@Component
struct TitleField {
  @Prop @Watch('onTitle') title: string = '';
  @Prop noteId: string = '';
  @State private draft: string = '';
  actions?: AppActions;

  aboutToAppear(): void {
    this.draft = this.title;
  }

  onTitle(): void {
    this.draft = this.title;
  }

  private commit(): void {
    const t: string = this.draft.trim();
    const next: string = t.length > 0 ? t : '未命名';
    if (next !== this.title) {
      this.actions?.renameNote(this.noteId, next);
    }
  }

  build() {
    TextInput({ text: this.draft, placeholder: '未命名' })
      .fontSize(17)
      .fontWeight(FontWeight.Medium)
      .fontColor(Colors.textPrimary)
      .placeholderColor(Colors.textTertiary)
      .backgroundColor(Color.Transparent)
      .height(40)
      .padding({ left: 8, right: 8 })
      .constraintSize({ maxWidth: 420 })
      .enterKeyType(EnterKeyType.Done)
      .accessibilityText('笔记标题')
      .onChange((v: string) => {
        this.draft = v;
      })
      .onSubmit(() => this.commit())
      .onBlur(() => this.commit())
  }
}

const SIDEBAR_WIDTH: number = 300;
/** 侧栏最小宽度；加上内容区最小宽度 = SIDEBAR_EMBED_MIN（AUTO 嵌入 / 浮层分界） */
const MIN_SIDEBAR_WIDTH: number = 260;

@Component
export struct TabletLayout {
  @Consume('app') model: AppModel;
  actions?: AppActions;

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
        return '标签';
      case HomeSection.Settings:
        return '设置';
      case HomeSection.Templates:
        return '模板中心';
      case HomeSection.Notebook:
        return this.model.notebook(this.model.notebookId)?.name ?? '墨图';
      default:
        return '墨图';
    }
  }

  private portrait(): boolean {
    return this.model.heightVp > this.model.widthVp;
  }

  private isInk(): boolean {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n !== undefined && n.kind === NoteKind.Ink;
  }

  @Builder
  toolButton(icon: Resource, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([Colors.textPrimary])
    }
    .width(Dims.hitTouch)
    .height(Dims.hitTouch)
    .backgroundColor(Color.Transparent)
    .onClick(onTap)
  }

  @Builder
  iconButton(icon: Resource, label: string, on: boolean, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([on ? Colors.textPrimary : Colors.textTertiary])
    }
    .width(Dims.hitTouch)
    .height(Dims.hitTouch)
    .backgroundColor(Color.Transparent)
    .enabled(on)
    .accessibilityText(label)
    .onClick(onTap)
  }

  /**
   * 顶栏只有两种（07 R1，去掉打开笔记的标签页条：同一时间只开一篇，返回就回列表，和华为笔记一样）：
   *   首页：侧栏开关 · 当前位置 · 搜索 · ＋；
   *   编辑页：‹ 返回 · 可改的标题 · ↶ ↷（导图；手写页用 Pen Kit 自带的）· 分享 · ⋯。不放搜索 / 新建 / 布局。
   */
  @Builder
  topToolbar() {
    if (this.model.openedId.length > 0) {
      Row({ space: 4 }) {
        this.toolButton($r('sys.symbol.chevron_left'), () => this.actions?.closeNote())
        TitleField({ title: this.model.openedNote()?.title ?? '', noteId: this.model.openedId, actions: this.actions })
          .layoutWeight(1)
        if (!this.isInk()) {
          this.iconButton($r('sys.symbol.undo'), '撤销', this.model.canUndo, () => this.actions?.undo())
          this.iconButton($r('sys.symbol.redo'), '重做', this.model.canRedo, () => this.actions?.redo())
        }
        this.iconButton($r('sys.symbol.share'), '分享', true, () => this.actions?.exportNote(this.model.openedId))
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.more'))
            .fontSize(22)
            .fontColor([Colors.textPrimary])
        }
        .width(Dims.hitTouch)
        .height(Dims.hitTouch)
        .backgroundColor(Color.Transparent)
        .accessibilityText('更多')
        .bindMenu(noteMenu(this.model, this.actions, this.isInk()))
      }
      .width('100%')
      .height(TOOLBAR_HEIGHT)
      .padding({ left: 4, right: 12 })
      .alignItems(VerticalAlign.Center)
    } else {
      Row({ space: 4 }) {
        this.toolButton(this.model.sidebarOpen ? $r('sys.symbol.close_sidebar') : $r('sys.symbol.open_sidebar'), () => {
          this.model.sidebarOpen = !this.model.sidebarOpen;
        })
        Text(this.title())
          .fontSize(17)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .constraintSize({ maxWidth: this.portrait() ? 200 : 360 })
          .margin({ left: 8 })
        Blank()
        this.toolButton($r('sys.symbol.magnifyingglass'), () => this.actions?.openSearch())
        this.toolButton($r('sys.symbol.plus'), () => this.actions?.startNew())
      }
      .width('100%')
      .height(TOOLBAR_HEIGHT)
      .padding({ left: 12, right: 12 })
      .alignItems(VerticalAlign.Center)
    }
  }

  /**
   * 竖屏侧栏浮在内容上时，内容区盖一层灰色蒙层（颜色同系统 SideBarContainerType.DISPLACE 的 #33000000），
   * 点蒙层收起侧栏；宽屏嵌入时没有蒙层。
   */
  @Builder
  scrim() {
    if (this.model.sidebarOpen && this.model.sidebarFloats()) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('#33000000')
        .transition(TransitionEffect.OPACITY.animation({ duration: Motion.baseMs, curve: Curve.EaseOut }))
        .onClick(() => {
          this.model.sidebarOpen = false;
        })
    }
  }

  build() {
    SideBarContainer(SideBarContainerType.AUTO) {
      HomeSidebar({ actions: this.actions })

      Stack() {
        Column() {
          Column() {
            this.topToolbar()
          }
          .width('100%')
          .padding({ top: this.model.safeTop })
          .backgroundColor(Colors.bgContent)
          .border({ width: { bottom: 0.5 }, color: Colors.lineSubtle })

          Stack({ alignContent: Alignment.Bottom }) {
            ContentArea({ actions: this.actions, portrait: this.portrait(), topInset: 0 })
          }
          .width('100%')
          .layoutWeight(1)
        }
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.bgContent)

        this.scrim()
      }
      .width('100%')
      .height('100%')
    }
    .showSideBar(this.model.sidebarOpen)
    .showControlButton(false)
    .sideBarWidth(SIDEBAR_WIDTH)
    .minSideBarWidth(MIN_SIDEBAR_WIDTH)
    .maxSideBarWidth(360)
    .minContentWidth(SIDEBAR_EMBED_MIN - MIN_SIDEBAR_WIDTH)
    .divider({ strokeWidth: 0.5, color: Colors.lineSubtle })
    .onChange((open: boolean) => {
      if (this.model.sidebarOpen !== open) {
        this.model.sidebarOpen = open;
      }
    })
    .width('100%')
    .height('100%')
  }
}
