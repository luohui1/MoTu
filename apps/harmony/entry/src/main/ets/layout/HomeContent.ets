/*
 * 首页内容区（文档/04 2.1–2.2；没打开笔记时显示）：
 *   首页：笔记本封面网格 + 最近；笔记本内页：面包屑 + 文件夹 + 笔记卡片；最近 / 收藏；回收站（恢复 / 彻底删除）。
 * 右下角浮动"+"新建（落在当前笔记本 / 文件夹）。分组标题用高级组件 SubHeader，长按菜单用 bindContextMenu + Menu。
 * 卡片用 Flex 折行排列（放在 Scroll 里，比 Grid 不用算高度）。
 */
import { OperationType, SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, NameDialogKind } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Radius } from '../design/Tokens';
import { DEFAULT_NOTEBOOK } from '../workspace/NoteStore';
import { FolderInfo, formatTime, NotebookInfo, NoteKind, NoteKinds, NoteMeta } from '../workspace/NoteMeta';

/** 笔记类型 → 系统 Symbol 图标 */
function kindSymbol(kind: NoteKind): Resource {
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
      return $r('sys.symbol.rectangle_3_group');
  }
}

/** 笔记卡片的类型底色 */
function kindColor(kind: NoteKind): string {
  switch (kind) {
    case NoteKind.Ink:
      return 'violet';
    case NoteKind.Rich:
      return 'mint';
    case NoteKind.Canvas:
      return 'amber';
    case NoteKind.StudySet:
      return 'rose';
    default:
      return 'sky';
  }
}

const COVER_W: number = 150;
const COVER_H: number = 188;
const CARD_W: number = 200;

/** 笔记本封面卡（封面色渐变 + 书本图标 + 名称 + 数量） */
@Component
struct NotebookCover {
  @Prop nb: NotebookInfo = new NotebookInfo();
  actions?: AppActions;

  @Builder
  menu() {
    Menu() {
      MenuItem({ content: '打开' })
        .onClick(() => this.actions?.openNotebook(this.nb.id, ''))
      MenuItem({ content: '名称与封面' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameNotebook, this.nb.id))
      if (this.nb.id !== DEFAULT_NOTEBOOK) {
        MenuItem({ content: '删除笔记本' })
          .onClick(() => this.actions?.deleteNotebook(this.nb.id))
      }
    }
  }

  build() {
    Column({ space: 8 }) {
      Stack({ alignContent: Alignment.BottomStart }) {
        SymbolGlyph($r('sys.symbol.book'))
          .fontSize(40)
          .fontColor(['#FFFFFF'])
          .opacity(0.9)
          .margin({ left: 14, bottom: 14 })
      }
      .width(COVER_W)
      .height(COVER_H - 46)
      .borderRadius({ topLeft: 6, topRight: Radius.md, bottomLeft: 6, bottomRight: Radius.md })
      .linearGradient({
        angle: 160,
        colors: [[namedColor(this.nb.cover).soft, 0], [namedColor(this.nb.cover).hex, 1]]
      })
      .shadow(ShadowStyle.OUTER_DEFAULT_XS)
      Column({ space: 2 }) {
        Text(this.nb.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(`${this.nb.count} 篇`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
      }
      .alignItems(HorizontalAlign.Start)
      .width(COVER_W)
    }
    .width(COVER_W)
    .margin({ right: 20, bottom: 20 })
    .onClick(() => this.actions?.openNotebook(this.nb.id, ''))
    .bindContextMenu(this.menu(), ResponseType.LongPress)
  }
}

/** 文件夹卡 */
@Component
struct FolderCard {
  @Prop folder: FolderInfo = new FolderInfo();
  @Prop count: number = 0;
  actions?: AppActions;

  @Builder
  menu() {
    Menu() {
      MenuItem({ content: '重命名' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameFolder, this.folder.id))
      MenuItem({ content: '删除文件夹' })
        .onClick(() => this.actions?.deleteFolder(this.folder.id))
    }
  }

  build() {
    Row({ space: 10 }) {
      SymbolGlyph($r('sys.symbol.folder_fill'))
        .fontSize(24)
        .fontColor([Colors.accent])
      Column({ space: 2 }) {
        Text(this.folder.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(`${this.count} 篇`)
          .fontSize(11)
          .fontColor(Colors.textTertiary)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width(CARD_W)
    .height(60)
    .padding({ left: 14, right: 14 })
    .margin({ right: 16, bottom: 16 })
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .onClick(() => this.actions?.openNotebook(this.folder.notebookId, this.folder.id))
    .bindContextMenu(this.menu(), ResponseType.LongPress)
  }
}

/** 笔记卡片（类型色块 + 标题 + 类型 · 时间；收藏 / 置顶角标） */
@Component
struct NoteCard {
  @Prop note: NoteMeta = new NoteMeta();
  /** 回收站里：菜单换成恢复 / 彻底删除 */
  @Prop inTrash: boolean = false;
  /** 在首页 / 最近 / 收藏里显示所在笔记本名 */
  @Prop place: string = '';
  actions?: AppActions;

  @Builder
  menu() {
    Menu() {
      if (this.inTrash) {
        MenuItem({ content: '恢复' })
          .onClick(() => this.actions?.restoreNote(this.note.id))
        MenuItem({ content: '彻底删除' })
          .onClick(() => this.actions?.purgeNote(this.note.id))
      } else {
        MenuItem({ content: '打开' })
          .onClick(() => this.actions?.openNote(this.note.id))
        MenuItem({ content: '重命名' })
          .onClick(() => this.actions?.askName(NameDialogKind.RenameNote, this.note.id))
        MenuItem({ content: '移动到…' })
          .onClick(() => this.actions?.startMove(this.note.id))
        MenuItem({ content: this.note.starred ? '取消收藏' : '收藏' })
          .onClick(() => this.actions?.toggleStar(this.note.id))
        MenuItem({ content: this.note.pinned ? '取消置顶' : '置顶' })
          .onClick(() => this.actions?.togglePin(this.note.id))
        MenuItem({ content: '删除' })
          .onClick(() => this.actions?.deleteNote(this.note.id))
      }
    }
  }

  build() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.TopEnd }) {
        Column() {
          SymbolGlyph(kindSymbol(this.note.kind))
            .fontSize(34)
            .fontColor([namedColor(kindColor(this.note.kind)).hex])
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor(namedColor(kindColor(this.note.kind)).soft)
        Row({ space: 4 }) {
          if (this.note.pinned) {
            SymbolGlyph($r('sys.symbol.pin_fill'))
              .fontSize(14)
              .fontColor([Colors.textSecondary])
          }
          if (this.note.starred) {
            SymbolGlyph($r('sys.symbol.star_fill'))
              .fontSize(14)
              .fontColor(['#F59E0B'])
          }
        }
        .padding(8)
      }
      .width('100%')
      .height(96)
      Column({ space: 3 }) {
        Text(this.note.title.length > 0 ? this.note.title : '未命名')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.place.length > 0 ? `${this.place} · ${formatTime(this.note.updated)}` :
          `${NoteKinds.label(this.note.kind)} · ${formatTime(this.note.updated)}`)
          .fontSize(11)
          .fontColor(Colors.textTertiary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding({ left: 12, right: 12, top: 10, bottom: 10 })
    }
    .width(CARD_W)
    .margin({ right: 16, bottom: 16 })
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .onClick(() => {
      if (!this.inTrash) {
        this.actions?.openNote(this.note.id);
      }
    })
    .bindContextMenu(this.menu(), ResponseType.LongPress)
  }
}

@Component
export struct HomeContent {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private notebookName(id: string): string {
    const nb: NotebookInfo | undefined = this.model.notebook(id);
    return nb === undefined ? '' : nb.name;
  }

  /** 首页"最近"只取前 12 篇；"最近"页按修改时间全部列出 */
  private recent(limit: number): NoteMeta[] {
    const all: NoteMeta[] = this.model.notes.slice();
    all.sort((a: NoteMeta, b: NoteMeta) => b.updated - a.updated);
    return limit > 0 ? all.slice(0, limit) : all;
  }

  private starred(): NoteMeta[] {
    const out: NoteMeta[] = [];
    for (const n of this.model.notes) {
      if (n.starred) {
        out.push(n);
      }
    }
    return out;
  }

  private countIn(folder: FolderInfo): number {
    return this.model.notesIn(folder.notebookId, folder.id).length;
  }

  private inNotebook(): boolean {
    return this.model.section === HomeSection.Notebook && this.model.notebook(this.model.notebookId) !== undefined;
  }

  /**
   * 当前分区要列的笔记卡片。卡片列表在 builder 里直接读状态（不经 @Builder 参数传入：
   * 按值传的参数在状态变化后不刷新，收藏 / 移动后列表不会变）。
   */
  private cards(): NoteMeta[] {
    if (this.inNotebook()) {
      return this.model.notesIn(this.model.notebookId, this.model.folderId);
    }
    switch (this.model.section) {
      case HomeSection.Recent:
        return this.recent(0);
      case HomeSection.Starred:
        return this.starred();
      case HomeSection.Trash:
        return this.model.trash;
      default:
        return this.recent(12);
    }
  }

  private trashMode(): boolean {
    return this.model.section === HomeSection.Trash;
  }

  @Builder
  header(title: string, action: string, onAction: () => void) {
    if (action.length > 0) {
      SubHeader({
        primaryTitle: title,
        operationType: OperationType.BUTTON,
        operationItem: [{ value: action, action: onAction }]
      })
    } else {
      SubHeader({ primaryTitle: title })
    }
  }

  @Builder
  empty(text: string) {
    Column({ space: 8 }) {
      SymbolGlyph($r('sys.symbol.doc_text'))
        .fontSize(40)
        .fontColor([Colors.textTertiary])
      Text(text)
        .fontSize(14)
        .fontColor(Colors.textTertiary)
    }
    .width('100%')
    .padding({ top: 48, bottom: 48 })
  }

  @Builder
  noteCards() {
    if (this.cards().length === 0) {
      this.empty(this.trashMode() ? '回收站是空的' :
        (this.model.section === HomeSection.Starred ? '长按笔记卡片，选“收藏”' : '这里还没有笔记，点右下角 + 新建'))
    } else {
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.cards(), (n: NoteMeta) => {
          NoteCard({
            note: n,
            inTrash: this.trashMode(),
            place: this.inNotebook() ? '' : this.notebookName(n.notebookId),
            actions: this.actions
          })
        }, (n: NoteMeta) => `${n.id}:${n.title}:${n.updated}:${n.starred}:${n.pinned}:${n.notebookId}:${n.folderId}`)
      }
      .width('100%')
      .padding({ left: 16 })
    }
  }

  @Builder
  homeSection() {
    this.header('笔记本', '新建笔记本', () => this.actions?.askName(NameDialogKind.NewNotebook, ''))
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(this.model.notebooks, (nb: NotebookInfo) => {
        NotebookCover({ nb: nb, actions: this.actions })
      }, (nb: NotebookInfo) => `${nb.id}:${nb.name}:${nb.cover}:${nb.count}`)
    }
    .width('100%')
    .padding({ left: 16 })
    this.header('最近', '全部', () => this.actions?.openSection(HomeSection.Recent))
    this.noteCards()
  }

  @Builder
  notebookSection() {
    // 面包屑：笔记本 › 文件夹 › …（最后一级加粗）
    Row({ space: 6 }) {
      Text(this.notebookName(this.model.notebookId))
        .fontSize(this.model.folderId.length === 0 ? 20 : 16)
        .fontWeight(this.model.folderId.length === 0 ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.model.folderId.length === 0 ? Colors.textPrimary : Colors.textSecondary)
        .maxLines(1)
        .onClick(() => this.actions?.openNotebook(this.model.notebookId, ''))
      ForEach(this.model.folderPath(), (f: FolderInfo) => {
        SymbolGlyph($r('sys.symbol.chevron_right'))
          .fontSize(14)
          .fontColor([Colors.textTertiary])
        Text(f.name)
          .fontSize(f.id === this.model.folderId ? 20 : 16)
          .fontWeight(f.id === this.model.folderId ? FontWeight.Medium : FontWeight.Normal)
          .fontColor(f.id === this.model.folderId ? Colors.textPrimary : Colors.textSecondary)
          .maxLines(1)
          .onClick(() => this.actions?.openNotebook(f.notebookId, f.id))
      }, (f: FolderInfo) => `${f.id}:${f.name}`)
      Blank()
      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Row({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.folder_badge_plus'))
            .fontSize(18)
            .fontColor([Colors.accent])
          Text('新建文件夹')
            .fontSize(14)
            .fontColor(Colors.accent)
        }
      }
      .height(36)
      .padding({ left: 14, right: 14 })
      .backgroundColor(Colors.accentSoft)
      .onClick(() => this.actions?.askName(NameDialogKind.NewFolder, this.model.notebookId))
    }
    .width('100%')
    .height(56)
    .padding({ left: 24, right: 24 })

    if (this.model.childFolders(this.model.notebookId, this.model.folderId).length > 0) {
      this.header('文件夹', '', () => {
      })
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.model.childFolders(this.model.notebookId, this.model.folderId), (f: FolderInfo) => {
          FolderCard({ folder: f, count: this.countIn(f), actions: this.actions })
        }, (f: FolderInfo) => `${f.id}:${f.name}:${this.countIn(f)}`)
      }
      .width('100%')
      .padding({ left: 16 })
    }
    this.header('笔记', '', () => {
    })
    this.noteCards()
  }

  @Builder
  trashSection() {
    this.header('回收站 · 30 天后自动清除', '清空', () => this.actions?.emptyTrash())
    Text('长按卡片：恢复 / 彻底删除')
      .fontSize(12)
      .fontColor(Colors.textTertiary)
      .padding({ left: 24, bottom: 8 })
    this.noteCards()
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Scroll() {
        Column() {
          if (this.inNotebook()) {
            this.notebookSection()
          } else if (this.model.section === HomeSection.Recent) {
            this.header('最近', '', () => {
            })
            this.noteCards()
          } else if (this.model.section === HomeSection.Starred) {
            this.header('收藏', '', () => {
            })
            this.noteCards()
          } else if (this.model.section === HomeSection.Trash) {
            this.trashSection()
          } else {
            this.homeSection()
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ top: 8, bottom: 96 })
      }
      .width('100%')
      .height('100%')
      .align(Alignment.Top)  // 内容不满一屏时靠上（Scroll 默认居中）
      .scrollBar(BarState.Auto)
      .edgeEffect(EdgeEffect.Spring)

      if (this.model.section !== HomeSection.Trash) {
        // 浮动新建（设计规范 4 主按钮：56 圆钮）
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.plus'))
            .fontSize(28)
            .fontColor(['#FFFFFF'])
        }
        .width(56)
        .height(56)
        .margin({ right: 24, bottom: 24 + this.model.safeBottom })
        .backgroundColor(Colors.accent)
        .shadow(ShadowStyle.OUTER_FLOATING_SM)
        .accessibilityText('新建笔记')
        .onClick(() => this.actions?.startNew())
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
  }
}
