/*
 * 平板布局（对照华为笔记 / Goodnotes：左侧可收起的笔记列表 + 顶部一条工具栏 + 干净的内容区）：
 *   - SideBarContainer（AUTO：宽屏嵌入、窄屏覆盖）承载笔记列表，工具栏左端按钮收起 / 展开；
 *   - 顶部工具栏（所有笔记同一条，跟手写页一致）：侧栏开关 · 首页 · 打开的笔记标签（点一下切换，× 关掉；
 *     用户 2026-11-05：“不支持多个笔记快速切换”）· 搜索 · 新建 · 更多；撤销重做等编辑工具在各自页面里；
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
import { moreMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

const TOOLBAR_HEIGHT: number = 52;

/** 笔记类型 → 系统 Symbol 图标（与侧栏目录树一致） */
function tabSymbol(kind: NoteKind): Resource {
  switch (kind) {
    case NoteKind.Ink:
      return $r('sys.symbol.stylus_and_scribble');
    case NoteKind.Rich:
      return $r('sys.symbol.doc_text');
    case NoteKind.Canvas:
      return $r('sys.symbol.paintbrush');
    case NoteKind.StudySet:
      return $r('sys.symbol.book_pages');
    default:
      return $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath');
  }
}

/** 顶栏的一个笔记标签：图标 + 名字 + ×；选中的标签白底浅阴影、字用强调色 */
@Component
struct NoteTab {
  @Prop label: string = '';
  @Prop kind: NoteKind = NoteKind.Map;
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };
  onClose: () => void = () => {
  };

  build() {
    Row({ space: 6 }) {
      SymbolGlyph(tabSymbol(this.kind))
        .fontSize(15)
        .fontColor([this.active ? Colors.accent : Colors.textSecondary])
      Text(this.label.length > 0 ? this.label : '未命名')
        .fontSize(14)
        .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.active ? Colors.textPrimary : Colors.textSecondary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .constraintSize({ maxWidth: 150 })
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.xmark'))
          .fontSize(11)
          .fontColor([Colors.textTertiary])
      }
      .width(22)
      .height(22)
      .backgroundColor(Color.Transparent)
      .responseRegion({ x: -11, y: -11, width: 44, height: 44 })
      .accessibilityText(`关闭 ${this.label}`)
      .onClick(() => this.onClose())
    }
    .height(36)
    .padding({ left: 12, right: 6 })
    .borderRadius(18)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .accessibilityText(this.label)
    .onClick(() => this.onTap())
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

  /** 顶栏标签：还存在的笔记（删掉的自动不显示） */
  private tabNotes(): NoteMeta[] {
    const out: NoteMeta[] = [];
    for (const id of this.model.openTabs) {
      for (const n of this.model.notes) {
        if (n.id === id) {
          out.push(n);
          break;
        }
      }
    }
    return out;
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
  topToolbar() {
    Row({ space: 4 }) {
      this.toolButton(this.model.sidebarOpen ? $r('sys.symbol.close_sidebar') : $r('sys.symbol.open_sidebar'), () => {
        this.model.sidebarOpen = !this.model.sidebarOpen;
      })
      // 首页 / 当前分区：没打开笔记时高亮；打开着笔记时点它回到笔记所在的笔记本 / 分区
      Row({ space: 6 }) {
        SymbolGlyph($r('sys.symbol.house'))
          .fontSize(16)
          .fontColor([this.model.openedId.length === 0 ? Colors.accent : Colors.textSecondary])
        if (this.model.openedId.length === 0 || this.tabNotes().length === 0) {
          Text(this.title())
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.model.openedId.length === 0 ? Colors.textPrimary : Colors.textSecondary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .constraintSize({ maxWidth: this.portrait() ? 140 : 220 })
        }
      }
      .height(36)
      .padding({ left: 12, right: 12 })
      .borderRadius(18)
      .backgroundColor(this.model.openedId.length === 0 ? Colors.accentSoft : Color.Transparent)
      .accessibilityText('首页')
      .onClick(() => {
        if (this.model.openedId.length > 0) {
          this.actions?.closeNote();
        }
      })
      // 打开的笔记标签：放不下时左右滑
      Scroll() {
        Row({ space: 4 }) {
          ForEach(this.tabNotes(), (n: NoteMeta) => {
            NoteTab({
              label: n.title, kind: n.kind, active: n.id === this.model.openedId,
              onTap: () => {
                if (n.id !== this.model.openedId) {
                  this.actions?.openNote(n.id);
                }
              },
              onClose: () => this.actions?.closeTab(n.id)
            })
          }, (n: NoteMeta) => `${n.id}:${n.title}:${n.kind}:${n.id === this.model.openedId}`)
        }
        // 标签少时靠左紧跟“首页”（Scroll 内容比视口窄时默认居中）
        .constraintSize({ minWidth: '100%' })
        .justifyContent(FlexAlign.Start)
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .layoutWeight(1)
      .margin({ left: 4 })
      this.toolButton($r('sys.symbol.magnifyingglass'), () => this.actions?.openSearch())
      this.toolButton($r('sys.symbol.plus'), () => this.actions?.startNew())
      Button({ type: ButtonType.Circle, stateEffect: true }) {
        SymbolGlyph($r('sys.symbol.more'))
          .fontSize(22)
          .fontColor([Colors.textPrimary])
      }
      .width(Dims.hitTouch)
      .height(Dims.hitTouch)
      .backgroundColor(Color.Transparent)
      .bindMenu(moreMenu(this.model, this.actions))
    }
    .width('100%')
    .height(TOOLBAR_HEIGHT)
    .padding({ left: 12, right: 12 })
    .alignItems(VerticalAlign.Center)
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
