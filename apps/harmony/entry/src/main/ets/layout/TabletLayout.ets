/*
 * 平板布局（2026-11 全面重设计）：
 *   - 首页 / 列表顶栏（56vp）：仅在侧栏收起或浮层时显示展开侧栏钮 + 大字号当前位置标题 + 搜索轻胶囊 +
 *     [+ 导图] [+ 手写] 一步直达胶囊 + 从模板新建按钮；
 *   - 编辑页顶栏（52vp）：‹ 返回 · 笔记类型徽标 · 可编辑标题 · ↶ ↷（导图）· 分享 · ⋯。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, SIDEBAR_EMBED_MIN } from '../model/AppModel';
import { Colors, Dims, Motion, Radius } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { HomeSidebar } from './HomeSidebar';
import { noteMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

const HOME_TOP_H: number = 56;
const EDIT_TOP_H: number = 52;
const SIDEBAR_WIDTH: number = 276;
const MIN_SIDEBAR_WIDTH: number = 252;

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
      .padding({ left: 6, right: 8 })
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
        return '最近使用';
      case HomeSection.Starred:
        return '星标收藏';
      case HomeSection.Trash:
        return '回收站';
      case HomeSection.Search:
        return '搜索笔记';
      case HomeSection.Tags:
        return '标签管理';
      case HomeSection.Settings:
        return '设置';
      case HomeSection.Templates:
        return '模板中心';
      case HomeSection.Notebook:
        return this.model.notebook(this.model.notebookId)?.name ?? '墨图';
      default:
        return '书架首页';
    }
  }

  private portrait(): boolean {
    return this.model.heightVp > this.model.widthVp;
  }

  private isInk(): boolean {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n !== undefined && n.kind === NoteKind.Ink;
  }

  private showOpenSidebarBtn(): boolean {
    return !this.model.sidebarOpen || this.model.sidebarFloats();
  }

  @Builder
  toolButton(icon: Resource, label: string, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(21)
        .fontColor([Colors.textPrimary])
    }
    .width(Dims.hitTouch)
    .height(Dims.hitTouch)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(onTap)
  }

  @Builder
  iconButton(icon: Resource, label: string, on: boolean, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(21)
        .fontColor([on ? Colors.textPrimary : Colors.textTertiary])
    }
    .width(Dims.hitTouch)
    .height(Dims.hitTouch)
    .backgroundColor(Color.Transparent)
    .enabled(on)
    .accessibilityText(label)
    .onClick(onTap)
  }

  @Builder
  topToolbar() {
    if (this.model.openedId.length > 0) {
      Row({ space: 4 }) {
        this.toolButton($r('sys.symbol.chevron_left'), '返回', () => this.actions?.closeNote())
        SymbolGlyph(this.isInk()
          ? $r('sys.symbol.stylus_and_scribble')
          : $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'))
          .fontSize(17)
          .fontColor([Colors.accent])
          .margin({ left: 2 })
        TitleField({ title: this.model.openedNote()?.title ?? '', noteId: this.model.openedId, actions: this.actions })
          .layoutWeight(1)
        if (!this.isInk()) {
          this.iconButton($r('sys.symbol.undo'), '撤销', this.model.canUndo, () => this.actions?.undo())
          this.iconButton($r('sys.symbol.redo'), '重做', this.model.canRedo, () => this.actions?.redo())
        }
        this.iconButton($r('sys.symbol.share'), '分享', true, () => this.actions?.exportNote(this.model.openedId))
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.more'))
            .fontSize(21)
            .fontColor([Colors.textPrimary])
        }
        .width(Dims.hitTouch)
        .height(Dims.hitTouch)
        .backgroundColor(Color.Transparent)
        .accessibilityText('更多')
        .bindMenu(noteMenu(this.model, this.actions, this.isInk()))
      }
      .width('100%')
      .height(EDIT_TOP_H)
      .padding({ left: 4, right: 12 })
      .alignItems(VerticalAlign.Center)
    } else {
      Row({ space: 8 }) {
        if (this.showOpenSidebarBtn()) {
          this.toolButton($r('sys.symbol.open_sidebar'), '展开侧栏', () => {
            this.model.sidebarOpen = true;
          })
        }
        Text(this.title())
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .constraintSize({ maxWidth: this.portrait() ? 180 : 320 })
          .margin({ left: this.showOpenSidebarBtn() ? 0 : 8 })

        Blank()

        // 统一搜索入口轻胶囊（非搜索页时显示）
        if (this.model.section !== HomeSection.Search) {
          Row({ space: 6 }) {
            SymbolGlyph($r('sys.symbol.magnifyingglass'))
              .fontSize(16)
              .fontColor([Colors.textTertiary])
            Text('搜索笔记…')
              .fontSize(13)
              .fontColor(Colors.textTertiary)
          }
          .width(this.portrait() ? 120 : 184)
          .height(36)
          .padding({ left: 12, right: 12 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.bgContent)
          .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.pill })
          .onClick(() => this.actions?.openSearch())
        }

        // 一步直建：+ 导图 / + 手写 / 从模板
        Row({ space: 5 }) {
          SymbolGlyph($r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'))
            .fontSize(15)
            .fontColor([Colors.accent])
          Text('+ 导图')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.accent)
        }
        .height(36)
        .padding({ left: 12, right: 12 })
        .borderRadius(Radius.pill)
        .backgroundColor(Colors.accentSoft)
        .onClick(() => this.actions?.chooseKind(NoteKind.Map))

        Row({ space: 5 }) {
          SymbolGlyph($r('sys.symbol.stylus_and_scribble'))
            .fontSize(15)
            .fontColor([Colors.onAccent])
          Text('+ 手写')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.onAccent)
        }
        .height(36)
        .padding({ left: 12, right: 14 })
        .borderRadius(Radius.pill)
        .backgroundColor(Colors.accent)
        .onClick(() => this.actions?.chooseKind(NoteKind.Ink))

        this.toolButton($r('sys.symbol.doc_plaintext_and_pencil'), '从模板创建', () => this.actions?.chooseTemplate(''))
      }
      .width('100%')
      .height(HOME_TOP_H)
      .padding({ left: 12, right: 16 })
      .alignItems(VerticalAlign.Center)
    }
  }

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
          .backgroundColor(this.model.openedId.length > 0 ? Colors.bgContent : Colors.bgCanvas)
          .border(this.model.openedId.length > 0
            ? { width: { bottom: 0.5 }, color: Colors.lineSubtle }
            : { width: 0 })

          Stack({ alignContent: Alignment.Bottom }) {
            ContentArea({ actions: this.actions, portrait: this.portrait(), topInset: 0 })
          }
          .width('100%')
          .layoutWeight(1)
        }
        .width('100%')
        .height('100%')
        .backgroundColor(this.model.openedId.length > 0 ? Colors.bgContent : Colors.bgCanvas)

        this.scrim()
      }
      .width('100%')
      .height('100%')
    }
    .showSideBar(this.model.sidebarOpen)
    .showControlButton(false)
    .sideBarWidth(SIDEBAR_WIDTH)
    .minSideBarWidth(MIN_SIDEBAR_WIDTH)
    .maxSideBarWidth(340)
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
