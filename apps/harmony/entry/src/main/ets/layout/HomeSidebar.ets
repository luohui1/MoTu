/*
 * 平板侧栏（文档/04 2.1）：首页 · 最近 · 收藏 / 笔记本（封面色 + 数量，长按改名换色、新建文件夹、删除）/ 回收站 / 设置。
 * 分组标题用高级组件 SubHeader（右侧"新建"按钮）；行是系统 Row + SymbolGlyph + Text，选中 accent.soft 底。
 * 依据：SubHeader https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-subheader
 */
import { OperationType, SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, NameDialogKind } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors } from '../design/Tokens';
import { DEFAULT_NOTEBOOK } from '../workspace/NoteStore';
import { NotebookInfo, NoteMeta } from '../workspace/NoteMeta';

const ROW_HEIGHT: number = 48;

/** 侧栏一行。子组件而不是 @Builder：@Builder 按值传参，选中态变了不刷新 */
@Component
struct NavRow {
  @Prop icon: Resource;
  @Prop iconColor: ResourceColor = Colors.textSecondary;
  @Prop label: string = '';
  @Prop count: number = 0;
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 12 }) {
      SymbolGlyph(this.icon)
        .fontSize(20)
        .fontColor([this.iconColor])
      Text(this.label)
        .fontSize(15)
        .fontColor(this.active ? Colors.accent : Colors.textPrimary)
        .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      if (this.count > 0) {
        Text(`${this.count}`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
      }
    }
    .width('100%')
    .height(ROW_HEIGHT)
    .padding({ left: 12, right: 12 })
    .borderRadius(10)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .onClick(() => this.onTap())
  }
}

@Component
export struct HomeSidebar {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private starredCount(): number {
    let n: number = 0;
    for (const m of this.model.notes) {
      if (m.starred) {
        n++;
      }
    }
    return n;
  }

  private onSection(s: HomeSection): boolean {
    return this.model.openedId.length === 0 && this.model.section === s;
  }

  private onNotebook(id: string): boolean {
    if (this.model.section !== HomeSection.Notebook) {
      return false;
    }
    if (this.model.notebookId === id) {
      return true;
    }
    // 打开着某篇笔记时，高亮它所在的笔记本
    const n: NoteMeta | undefined = this.model.openedNote();
    return n !== undefined && n.notebookId === id;
  }

  @Builder
  notebookMenu(nb: NotebookInfo) {
    Menu() {
      MenuItem({ content: '名称与封面' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameNotebook, nb.id))
      MenuItem({ content: '新建文件夹' })
        .onClick(() => {
          this.actions?.openNotebook(nb.id, '');
          this.actions?.askName(NameDialogKind.NewFolder, nb.id);
        })
      if (nb.id !== DEFAULT_NOTEBOOK) {
        MenuItem({ content: '删除笔记本' })
          .onClick(() => this.actions?.deleteNotebook(nb.id))
      }
    }
  }

  @Builder
  notebooksHeader() {
    SubHeader({
      primaryTitle: '笔记本',
      operationType: OperationType.BUTTON,
      operationItem: [{ value: '新建', action: () => this.actions?.askName(NameDialogKind.NewNotebook, '') }]
    })
  }

  build() {
    Column({ space: 8 }) {
      Row({ space: 10 }) {
        // 品牌：应用图标（分层图标的底 + 前景）+ 名称 + 一句话
        Stack() {
          Image($r('app.media.background'))
            .width('100%')
            .height('100%')
          Image($r('app.media.foreground'))
            .width('100%')
            .height('100%')
        }
        .width(34)
        .height(34)
        .borderRadius(10)
        .clip(true)
        .shadow(ShadowStyle.OUTER_DEFAULT_XS)
        Column({ space: 0 }) {
          Text('墨图')
            .fontSize(22)
            .fontWeight(FontWeight.Bold)
            .fontColor(Colors.textPrimary)
          Text('读 · 写 · 想，连成一张图')
            .fontSize(11)
            .fontColor(Colors.textTertiary)
        }
        .alignItems(HorizontalAlign.Start)
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.square_and_pencil'))
            .fontSize(22)
            .fontColor([Colors.textPrimary])
        }
        .width(40)
        .height(40)
        .backgroundColor(Color.Transparent)
        .accessibilityText('新建笔记')
        .onClick(() => this.actions?.startNew())
      }
      .width('100%')
      .height(56)

      Search({ placeholder: '搜索笔记' })
        .height(40)
        .onSubmit(() => this.actions?.showToast('搜索：下一版接入（FTS5）'))

      List({ space: 2 }) {
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.house'), label: '首页', active: this.onSection(HomeSection.Home),
            onTap: () => this.actions?.openSection(HomeSection.Home)
          })
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.clock'), label: '最近', active: this.onSection(HomeSection.Recent),
            onTap: () => this.actions?.openSection(HomeSection.Recent)
          })
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.star'), label: '收藏', count: this.starredCount(),
            active: this.onSection(HomeSection.Starred), onTap: () => this.actions?.openSection(HomeSection.Starred)
          })
        }
        ListItemGroup({ header: this.notebooksHeader() }) {
          ForEach(this.model.notebooks, (nb: NotebookInfo) => {
            ListItem() {
              NavRow({
                icon: $r('sys.symbol.book'), iconColor: namedColor(nb.cover).hex, label: nb.name, count: nb.count,
                active: this.onNotebook(nb.id), onTap: () => this.actions?.openNotebook(nb.id, '')
              })
            }
            .bindContextMenu(this.notebookMenu(nb), ResponseType.LongPress)
          }, (nb: NotebookInfo) => `${nb.id}:${nb.name}:${nb.cover}:${nb.count}`)
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.trash'), label: '回收站', active: this.onSection(HomeSection.Trash),
            onTap: () => this.actions?.openSection(HomeSection.Trash)
          })
        }
        .margin({ top: 8 })
      }
      .width('100%')
      .layoutWeight(1)
      .edgeEffect(EdgeEffect.Spring)
      .scrollBar(BarState.Off)

      Row({ space: 8 }) {
        SymbolGlyph($r('sys.symbol.gearshape'))
          .fontSize(20)
          .fontColor([Colors.textSecondary])
        Text('设置与组件陈列')
          .fontSize(14)
          .fontColor(Colors.textSecondary)
      }
      .height(44)
      .width('100%')
      .padding({ left: 12 })
      .onClick(() => this.actions?.openGallery())
    }
    .width('100%')
    .height('100%')
    .padding({ left: 12, right: 12, top: this.model.safeTop, bottom: this.model.safeBottom + 8 })
    .alignItems(HorizontalAlign.Start)
    .backgroundColor(Colors.bgCanvas)
  }
}
