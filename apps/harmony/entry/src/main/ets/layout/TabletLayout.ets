/*
 * 平板布局（对照华为笔记 / Goodnotes：左侧可收起的笔记列表 + 顶部一条工具栏 + 干净的内容区）：
 *   - SideBarContainer（AUTO：宽屏嵌入、窄屏覆盖）承载笔记列表，工具栏左端按钮收起 / 展开；
 *   - 顶部工具栏（所有笔记同一条，跟手写页一致）：侧栏开关 · 笔记名 · 搜索 · 新建 · 更多；撤销重做等编辑工具在各自页面底部；
 *     图标全部用系统 SymbolGlyph（sys.symbol.*，名称取自 SDK ets-loader/sysResource.js）；
 *   - 手写笔记用 Pen Kit 自带工具栏；导图页底部是同样形式的一条浮动工具（见 EngineView.mapDock）。
 * 依据：
 *   SideBarContainer https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-sidebarcontainer
 *   SymbolGlyph https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-symbolglyph
 */
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection } from '../model/AppModel';
import { Colors } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { HomeSidebar } from './HomeSidebar';
import { moreMenu } from './MoreMenu';
import { NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 56;
const SIDEBAR_WIDTH: number = 300;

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
      case HomeSection.Notebook:
        return this.model.notebook(this.model.notebookId)?.name ?? '墨图';
      default:
        return '墨图';
    }
  }

  private portrait(): boolean {
    return this.model.heightVp > this.model.widthVp;
  }

  @Builder
  toolButton(icon: Resource, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(22)
        .fontColor([Colors.textPrimary])
    }
    .width(40)
    .height(40)
    .backgroundColor(Color.Transparent)
    .onClick(onTap)
  }

  @Builder
  topToolbar() {
    Row({ space: 4 }) {
      this.toolButton(this.model.sidebarOpen ? $r('sys.symbol.close_sidebar') : $r('sys.symbol.open_sidebar'), () => {
        this.model.sidebarOpen = !this.model.sidebarOpen;
      })
      if (this.model.openedId.length > 0) {
        // 编辑中：返回笔记所在的笔记本 / 分区
        this.toolButton($r('sys.symbol.chevron_backward'), () => this.actions?.closeNote())
      }
      Text(this.title())
        .fontSize(18)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .constraintSize({ maxWidth: this.portrait() ? 150 : 280 })
        .margin({ left: 4 })
      Blank()
      this.toolButton($r('sys.symbol.magnifyingglass'), () => this.actions?.showToast('搜索：下一版接入'))
      this.toolButton($r('sys.symbol.plus'), () => this.actions?.startNew())
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.more'))
          .fontSize(22)
          .fontColor([Colors.textPrimary])
      }
      .width(40)
      .height(40)
      .backgroundColor(Color.Transparent)
      .bindMenu(moreMenu(this.model, this.actions))
    }
    .width('100%')
    .height(TOOLBAR_HEIGHT)
    .padding({ left: 12, right: 12 })
    .alignItems(VerticalAlign.Center)
  }

  build() {
    SideBarContainer(SideBarContainerType.AUTO) {
      HomeSidebar({ actions: this.actions })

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
    }
    .showSideBar(this.model.sidebarOpen)
    .showControlButton(false)
    .sideBarWidth(SIDEBAR_WIDTH)
    .minSideBarWidth(260)
    .maxSideBarWidth(360)
    .minContentWidth(560)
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
