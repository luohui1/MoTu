/*
 * 首页内容区（文档/04 2.1–2.2；没打开笔记时显示）：
 *   首页：笔记本书架 + 最近；笔记本内页：面包屑 + 文件夹 + 笔记卡片；最近 / 收藏；回收站（恢复 / 彻底删除）。
 * 右下角浮动"+"新建（落在当前笔记本 / 文件夹）。分组标题用高级组件 SubHeader，长按菜单用 bindContextMenu + Menu。
 * 卡片用 Flex 折行排列（放在 Scroll 里，比 Grid 不用算高度）。
 * 笔记本区是“书架”（参考同机华为笔记首页）：竖版实体本封面（左侧书脊、右侧圆角、封面图案来自 素材/图片/笔记本封面），
 * 每排下面一条白色搁板，书名 / 篇数写在搁板下；第一格是空白本“新建笔记本”。每排几本按区域宽度算。
 */
import { ItemState, OperationType, SelectTitleBar, SubHeader, ToolBar, ToolBarOption, ToolBarOptions } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, NameDialogKind, SortMode } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Radius } from '../design/Tokens';
import { DEFAULT_NOTEBOOK, TagInfo } from '../workspace/NoteStore';
import { FolderInfo, formatTime, NotebookInfo, NoteKind, NoteKinds, NoteMeta } from '../workspace/NoteMeta';
import { coverArt } from '../design/Illustrations';
import { EmptyState } from '../design/EmptyState';
import { SearchPage } from '../organize/SearchPage';
import { NoteTagRow, TagChips, TagPickerSheet } from '../organize/TagsPage';
import { SettingsPage } from '../organize/SettingsPage';
import { TemplatesPage } from '../organize/TemplatesPage';

/** 排序菜单（文档/04 2.2；C4） */
const SORT_LABELS: string[] = ['修改时间', '创建时间', '标题'];
const SORT_MODES: SortMode[] = [SortMode.Updated, SortMode.Created, SortMode.Title];

/** 笔记类型 → 系统 Symbol 图标（导图：两点曲线相连，与 MotuIcon 的 network 一致） */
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
      return $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath');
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

/** 书架：封面宽 / 高（3:4 竖版）、间距、两侧留白 */
const COVER_W: number = 132;
const COVER_H: number = 176;
const SHELF_GAP: number = 36;
const SHELF_PAD: number = 32;
/** 书架外层左右内边距 */
const SHELF_OUTER: number = 16;
/** 书脊折痕位置（封面图书脊色带约占宽 6%） */
const SPINE_X: number = 8;
/** 书架第一格“新建笔记本”的占位 id */
const NEW_SLOT: string = '__new__';
/** 笔记 / 文件夹卡片的最小宽度与间距：每排张数按内容区宽度算，卡片均分整排 */
const CARD_MIN_W: number = 200;
const CARD_GAP: number = 16;

/** 书架上的一本：竖版实体本封面（封面图案 + 左侧书脊阴影 + 右侧圆角），第一格是空白“新建笔记本” */
@Component
struct NotebookCover {
  @Prop nb: NotebookInfo = new NotebookInfo();
  actions?: AppActions;

  private isNew(): boolean {
    return this.nb.id === NEW_SLOT;
  }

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

  @Builder
  newCover() {
    Column() {
      SymbolGlyph($r('sys.symbol.plus'))
        .fontSize(36)
        .fontColor([Colors.textTertiary])
    }
    .width(COVER_W)
    .height(COVER_H)
    .justifyContent(FlexAlign.Center)
    .backgroundColor(Colors.bgContent)
    .borderRadius({ topLeft: 4, bottomLeft: 4, topRight: 12, bottomRight: 12 })
    .border({ width: 1, color: Colors.lineSubtle, radius: { topLeft: 4, bottomLeft: 4, topRight: 12, bottomRight: 12 } })
    .shadow(ShadowStyle.OUTER_DEFAULT_XS)
    .onClick(() => this.actions?.askName(NameDialogKind.NewNotebook, ''))
  }

  @Builder
  bookCover() {
    Stack({ alignContent: Alignment.TopStart }) {
      // 封面图案（按封面色）；加载前显示该色柔和底
      Image(coverArt(this.nb.cover))
        .width('100%')
        .height('100%')
        .objectFit(ImageFit.Cover)
        .draggable(false)
      // 封面图左侧已画书脊色带（约 6% 宽），这里只在书脊与封面交界加一道细高光，像硬壳本的装订折痕
      Row()
        .width(1)
        .height('100%')
        .backgroundColor('#4DFFFFFF')
        .position({ x: SPINE_X, y: 0 })
    }
    .width(COVER_W)
    .height(COVER_H)
    .backgroundColor(namedColor(this.nb.cover).soft)
    .borderRadius({ topLeft: 4, bottomLeft: 4, topRight: 12, bottomRight: 12 })
    .clip(true)
    .shadow({ radius: 10, color: '#26000000', offsetX: 2, offsetY: 4 })
    .onClick(() => this.actions?.openNotebook(this.nb.id, ''))
    .bindContextMenu(this.menu(), ResponseType.LongPress)
  }

  build() {
    if (this.isNew()) {
      this.newCover()
    } else {
      this.bookCover()
    }
  }
}

/** 搁板下的书名 + 篇数（与上面的封面同宽对齐） */
@Component
struct NotebookLabel {
  @Prop nb: NotebookInfo = new NotebookInfo();

  build() {
    Column({ space: 2 }) {
      Text(this.nb.id === NEW_SLOT ? '新建笔记本' : this.nb.name)
        .fontSize(14)
        .fontWeight(this.nb.id === NEW_SLOT ? FontWeight.Normal : FontWeight.Medium)
        .fontColor(this.nb.id === NEW_SLOT ? Colors.textSecondary : Colors.textPrimary)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .textAlign(this.nb.id === NEW_SLOT ? TextAlign.Center : TextAlign.Start)
        .width('100%')
      if (this.nb.id !== NEW_SLOT) {
        Text(`${this.nb.count} 篇`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
      }
    }
    .width(COVER_W)
    .alignItems(HorizontalAlign.Start)
  }
}

/** 文件夹卡 */
@Component
struct FolderCard {
  @Prop folder: FolderInfo = new FolderInfo();
  @Prop count: number = 0;
  @Prop cardW: number = CARD_MIN_W;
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
    .width(this.cardW)
    .height(60)
    .padding({ left: 14, right: 14 })
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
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
  @Prop cardW: number = CARD_MIN_W;
  /** 这篇的标签（卡片下方小标签） */
  @Prop tags: TagInfo[] = [];
  /** 多选模式：点卡片 = 勾选 / 取消 */
  @Prop selecting: boolean = false;
  @Prop selected: boolean = false;
  onToggle: () => void = () => {
  };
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
        MenuItem({ content: '加标签…' })
          .onClick(() => this.actions?.startTagging([this.note.id]))
        MenuItem({ content: this.note.starred ? '取消收藏' : '收藏' })
          .onClick(() => this.actions?.toggleStar(this.note.id))
        MenuItem({ content: this.note.pinned ? '取消置顶' : '置顶' })
          .onClick(() => this.actions?.togglePin(this.note.id))
        MenuItem({ content: '导出 / 分享…' })
          .onClick(() => this.actions?.exportNote(this.note.id))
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
        if (this.selecting) {
          // 多选勾：左上角
          SymbolGlyph(this.selected ? $r('sys.symbol.checkmark_circle_fill') : $r('sys.symbol.circle'))
            .fontSize(22)
            .fontColor([this.selected ? Colors.accent : Colors.textTertiary])
            .position({ x: 8, y: 8 })
        }
      }
      .width('100%')
      .height(Math.round(this.cardW * 0.42))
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
        if (this.tags.length > 0) {
          NoteTagRow({ tags: this.tags })
            .margin({ top: 3 })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding({ left: 12, right: 12, top: 10, bottom: 10 })
    }
    .width(this.cardW)
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.bgContent)
    .border({ width: this.selected ? 2 : 1, color: this.selected ? Colors.accent : Colors.lineSubtle, radius: Radius.md })
    .onClick(() => {
      if (this.selecting) {
        this.onToggle();
      } else if (!this.inTrash) {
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
  /** 内容区宽度（vp），书架每排本数、卡片宽按它算 */
  @State private areaW: number = 0;
  // —— 多选（文档/04 2.2；C4）：笔记本内页 / 最近 / 收藏 / 回收站 / 标签页都能进 ——
  @State private selecting: boolean = false;
  @State private selectedIds: string[] = [];
  /** 底部 ToolBar 的按钮（进多选时按所在分区生成） */
  @State private tools: ToolBarOptions = new ToolBarOptions();
  private toolTabs: TabsController = new TabsController();
  /** 进多选时所在的分区键；分区 / 筛选换了（键不同）多选自动失效 */
  @State private selectKey: string = '';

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
      return this.model.sorted(this.model.notesIn(this.model.notebookId, this.model.folderId));
    }
    switch (this.model.section) {
      case HomeSection.Recent:
        return this.recent(0);
      case HomeSection.Starred:
        return this.model.sorted(this.starred());
      case HomeSection.Trash:
        return this.model.trash;
      case HomeSection.Tags:
        return this.model.tagFilter.length > 0 ? this.model.notesWithTag(this.model.tagFilter) : [];
      default:
        return this.recent(12);
    }
  }

  private trashMode(): boolean {
    return this.model.section === HomeSection.Trash;
  }

  // ---------------- 多选（文档/04 2.2：SelectTitleBar + ToolBar；C4） ----------------

  private isSelected(id: string): boolean {
    return this.selectedIds.indexOf(id) >= 0;
  }

  private toggleSelect(id: string): void {
    if (this.isSelected(id)) {
      this.selectedIds = this.selectedIds.filter((x: string) => x !== id);
    } else {
      this.selectedIds = this.selectedIds.concat([id]);
    }
  }

  private selectAll(on: boolean): void {
    this.selectedIds = on ? this.cards().map((n: NoteMeta) => n.id) : [];
  }

  private enterSelect(firstId: string): void {
    this.selectedIds = firstId.length > 0 ? [firstId] : [];
    this.tools = this.buildTools();
    this.selectKey = this.sectionKey();
    this.selecting = true;
  }

  private exitSelect(): void {
    this.selecting = false;
    this.selectedIds = [];
    this.tools = new ToolBarOptions();
  }

  /** 多选是否在生效（进多选后换了分区就不算） */
  private selectingNow(): boolean {
    return this.selecting && this.selectKey === this.sectionKey();
  }

  /** 批量操作后：列表变了，退出多选 */
  private afterBatch(fn: (ids: string[]) => void): void {
    const ids: string[] = this.selectedIds.slice();
    if (ids.length === 0) {
      return;
    }
    fn(ids);
    this.exitSelect();
  }

  private toolItem(content: string, icon: Resource, action: () => void): ToolBarOption {
    const t: ToolBarOption = new ToolBarOption();
    t.content = content;
    t.icon = icon;
    t.state = ItemState.ENABLE;
    t.action = action;
    return t;
  }

  /** 底部工具条：回收站 = 恢复 / 彻底删除；其余 = 移动 / 加标签 / 收藏 / 删除 */
  private buildTools(): ToolBarOptions {
    const list: ToolBarOptions = new ToolBarOptions();
    if (this.trashMode()) {
      list.push(this.toolItem('恢复', $r('app.media.ic_rotate_ccw'), () => this.afterBatch((ids: string[]) => this.actions?.restoreNotes(ids))));
      list.push(this.toolItem('彻底删除', $r('app.media.ic_trash'), () => this.afterBatch((ids: string[]) => this.actions?.purgeNotes(ids))));
      return list;
    }
    list.push(this.toolItem('移动', $r('app.media.ic_folder'), () => this.afterBatch((ids: string[]) => this.actions?.startMoveMany(ids))));
    list.push(this.toolItem('加标签', $r('app.media.ic_tag'), () => this.afterBatch((ids: string[]) => this.actions?.startTagging(ids))));
    list.push(this.toolItem('收藏', $r('app.media.ic_star'), () => this.afterBatch((ids: string[]) => this.actions?.starNotes(ids, true))));
    list.push(this.toolItem('删除', $r('app.media.ic_trash'), () => this.afterBatch((ids: string[]) => this.actions?.deleteNotes(ids))));
    return list;
  }

  /**
   * 多选顶栏：下拉项“已选 n / 全选 / 全不选”，右侧 × 退出。
   * SelectTitleBar 的 options 不是状态变量，改了不刷新：按已选数做 ForEach 键，数字一变整个标题栏重建。
   */
  @Builder
  selectBar() {
    ForEach([this.selectedIds.length], (n: number) => {
      SelectTitleBar({
        options: [{ value: `已选 ${n} 项` }, { value: '全选' }, { value: '全不选' }],
        selected: 0,
        hidesBackButton: true,
        subtitle: `共 ${this.cards().length} 篇`,
        menuItems: [{ value: $r('app.media.ic_x'), isEnabled: true, action: () => this.exitSelect() }],
        onSelected: (index: number) => {
          if (index === 1) {
            this.selectAll(true);
          } else if (index === 2) {
            this.selectAll(false);
          }
        }
      })
    }, (n: number) => `${n}:${this.cards().length}`)
  }

  /** 列表页右上角：排序（系统 Select）+ 多选 */
  @Builder
  listTools() {
    Row({ space: 8 }) {
      Select([{ value: SORT_LABELS[0] }, { value: SORT_LABELS[1] }, { value: SORT_LABELS[2] }])
        .selected(Math.max(0, SORT_MODES.indexOf(this.model.sortMode)))
        .value(SORT_LABELS[Math.max(0, SORT_MODES.indexOf(this.model.sortMode))])
        .font({ size: 13 })
        .fontColor(Colors.textSecondary)
        .selectedOptionFont({ size: 14, weight: FontWeight.Medium })
        .optionFont({ size: 14 })
        .height(32)
        .backgroundColor(Colors.bgContent)
        .borderRadius(16)
        .onSelect((index: number) => this.actions?.setSortMode(SORT_MODES[Math.max(0, Math.min(2, index))]))
      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Row({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.checkmark_circle'))
            .fontSize(16)
            .fontColor([Colors.textSecondary])
          Text('多选')
            .fontSize(13)
            .fontColor(Colors.textSecondary)
        }
      }
      .height(32)
      .padding({ left: 12, right: 12 })
      .backgroundColor(Colors.bgContent)
      .border({ width: 1, color: Colors.lineSubtle, radius: 16 })
      .onClick(() => this.enterSelect(''))
    }
  }

  /** 这些分区的卡片列表能排序 / 多选 */
  private listPage(): boolean {
    return this.inNotebook() || this.model.section === HomeSection.Recent || this.model.section === HomeSection.Starred ||
      this.model.section === HomeSection.Trash || (this.model.section === HomeSection.Tags && this.model.tagFilter.length > 0);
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

  /** 空状态插画 + 文案（design/EmptyState.ets；插画来自 素材/图片/空状态） */
  @Builder
  empty() {
    if (this.trashMode()) {
      EmptyState({ kind: 'trash', text: '回收站是空的', hint: '删除的笔记会在这里保留 30 天' })
    } else if (this.model.section === HomeSection.Starred) {
      EmptyState({ kind: 'starred', text: '还没有收藏', hint: '长按笔记卡片，选“收藏”' })
    } else if (this.inNotebook()) {
      EmptyState({ kind: 'folder', text: '这个文件夹还是空的', hint: '点右下角 + 新建笔记' })
    } else {
      EmptyState({ kind: 'notes', text: '这里还没有笔记', hint: '点右下角 + 新建' })
    }
  }

  @Builder
  noteCards() {
    if (this.cards().length === 0) {
      this.empty()
    } else {
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.cards(), (n: NoteMeta) => {
          NoteCard({
            note: n,
            inTrash: this.trashMode(),
            place: this.inNotebook() ? '' : this.notebookName(n.notebookId),
            cardW: this.cardW(),
            tags: this.model.tagsOf(n.id),
            selecting: this.selectingNow(),
            selected: this.selectingNow() && this.isSelected(n.id),
            onToggle: () => this.toggleSelect(n.id),
            actions: this.actions
          })
        }, (n: NoteMeta) => `${n.id}:${n.title}:${n.updated}:${n.starred}:${n.pinned}:${n.notebookId}:${n.folderId}:` +
          `${this.model.tagsOf(n.id).map((t: TagInfo) => t.id + t.name + t.color).join(',')}:${this.selectingNow()}:${this.isSelected(n.id)}`)
      }
      .width('100%')
      .padding({ left: 16 })
    }
  }

  /** 列表标题 + 右侧排序 / 多选（SubHeader 是 @Builder 调用，不能直接挂属性，包一层 Column） */
  @Builder
  listHeader(title: string, action: string, onAction: () => void) {
    Row() {
      Column() {
        this.header(title, action, onAction)
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)
      this.listTools()
    }
    .width('100%')
    .padding({ right: 24 })
  }

  @Builder
  tagsSection() {
    TagChips({ actions: this.actions })
    if (this.model.tagFilter.length > 0) {
      this.listHeader(`#${this.model.tag(this.model.tagFilter)?.name ?? ''}`, '', () => {
      })
      this.noteCards()
    }
  }

  /** 卡片宽：一排（左内边距 16，每张右边距 CARD_GAP）按最小宽 CARD_MIN_W 放下几张，再均分 */
  private cardW(): number {
    const w: number = (this.areaW > 0 ? this.areaW : 800) - 16;
    const cols: number = Math.max(2, Math.floor(w / (CARD_MIN_W + CARD_GAP)));
    return Math.floor(w / cols) - CARD_GAP;
  }

  /** 书架每排几本（按内容区宽度） */
  private shelfCols(): number {
    const w: number = this.areaW > 0 ? this.areaW : 800;
    return Math.max(2, Math.floor((w - SHELF_OUTER * 2 - SHELF_PAD * 2 + SHELF_GAP) / (COVER_W + SHELF_GAP)));
  }

  /** 第一格“新建笔记本” + 全部笔记本，按每排本数切成几排 */
  private shelfRows(): NotebookInfo[][] {
    const slot: NotebookInfo = new NotebookInfo();
    slot.id = NEW_SLOT;
    const all: NotebookInfo[] = [slot];
    for (const nb of this.model.notebooks) {
      all.push(nb);
    }
    const cols: number = this.shelfCols();
    const rows: NotebookInfo[][] = [];
    for (let i = 0; i < all.length; i += cols) {
      rows.push(all.slice(i, i + cols));
    }
    return rows;
  }

  @Builder
  shelf() {
    Column({ space: 0 }) {
      ForEach(this.shelfRows(), (row: NotebookInfo[], ri: number) => {
        Column({ space: 0 }) {
          // 一排封面，底边站在搁板上
          Row({ space: SHELF_GAP }) {
            ForEach(row, (nb: NotebookInfo) => {
              NotebookCover({ nb: nb, actions: this.actions })
            }, (nb: NotebookInfo) => `${nb.id}:${nb.name}:${nb.cover}:${nb.count}`)
          }
          .width('100%')
          .alignItems(VerticalAlign.Bottom)
          .padding({ left: SHELF_PAD, right: SHELF_PAD })
          // 搁板：白色圆角长条 + 柔和投影
          Row()
            .width('100%')
            .height(12)
            .borderRadius(6)
            .backgroundColor(Colors.bgContent)
            .shadow({ radius: 12, color: '#1F0F172A', offsetY: 6 })
          // 搁板下的书名
          Row({ space: SHELF_GAP }) {
            ForEach(row, (nb: NotebookInfo) => {
              NotebookLabel({ nb: nb })
            }, (nb: NotebookInfo) => `${nb.id}:${nb.name}:${nb.count}`)
          }
          .width('100%')
          .alignItems(VerticalAlign.Top)
          .padding({ left: SHELF_PAD, right: SHELF_PAD, top: 12, bottom: 28 })
        }
        .width('100%')
      }, (row: NotebookInfo[], ri: number) => `${ri}:${row.map((n: NotebookInfo) => `${n.id}:${n.name}:${n.cover}:${n.count}`).join('|')}`)
    }
    .width('100%')
    .padding({ left: SHELF_OUTER, right: SHELF_OUTER, top: 8 })
  }

  @Builder
  homeSection() {
    // 新建入口是书架第一格空白本，标题不再重复放按钮
    this.header('笔记本', '', () => {
    })
    this.shelf()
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
          FolderCard({ folder: f, count: this.countIn(f), cardW: this.cardW(), actions: this.actions })
        }, (f: FolderInfo) => `${f.id}:${f.name}:${this.countIn(f)}`)
      }
      .width('100%')
      .padding({ left: 16 })
    }
    this.listHeader('笔记', '', () => {
    })
    this.noteCards()
  }

  @Builder
  trashSection() {
    this.listHeader('回收站 · 30 天后自动清除', '清空', () => this.actions?.emptyTrash())
    Text('长按卡片：恢复 / 彻底删除；多选可批量')
      .fontSize(12)
      .fontColor(Colors.textTertiary)
      .padding({ left: 24, bottom: 8 })
    this.noteCards()
  }

  /** 最近 / 收藏：标题 + 排序 / 多选 */
  @Builder
  plainListSection(title: string) {
    this.listHeader(title, '', () => {
    })
    this.noteCards()
  }

  @Builder
  tagSheet() {
    TagPickerSheet({ actions: this.actions })
  }

  /** 分区 / 筛选换了就退出多选（选的那批已经不在屏幕上） */
  private sectionKey(): string {
    return `${this.model.section}:${this.model.notebookId}:${this.model.folderId}:${this.model.tagFilter}`;
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Column() {
        if (this.selectingNow()) {
          this.selectBar()
        }
        if (this.model.section === HomeSection.Search) {
          SearchPage({ actions: this.actions })
        } else if (this.model.section === HomeSection.Settings) {
          SettingsPage({ actions: this.actions })
        } else if (this.model.section === HomeSection.Templates) {
          TemplatesPage({ actions: this.actions })
        } else {
          Scroll() {
            Column() {
              if (this.inNotebook()) {
                this.notebookSection()
              } else if (this.model.section === HomeSection.Recent) {
                this.plainListSection('最近')
              } else if (this.model.section === HomeSection.Starred) {
                this.plainListSection('收藏')
              } else if (this.model.section === HomeSection.Trash) {
                this.trashSection()
              } else if (this.model.section === HomeSection.Tags) {
                this.tagsSection()
              } else {
                this.homeSection()
              }
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
            .padding({ top: 8, bottom: 96 })
            .onAreaChange((o: Area, n: Area) => {
              this.areaW = Number(n.width);
            })
          }
          .width('100%')
          .layoutWeight(1)
          .align(Alignment.Top)  // 内容不满一屏时靠上（Scroll 默认居中）
          .scrollBar(BarState.Auto)
          .edgeEffect(EdgeEffect.Spring)
        }
        if (this.selectingNow()) {
          // 高级组件 ToolBar：移动 / 加标签 / 收藏 / 删除（回收站：恢复 / 彻底删除）
          ToolBar({ toolBarList: this.tools, controller: this.toolTabs })
            .padding({ bottom: this.model.safeBottom })
        }
      }
      .width('100%')
      .height('100%')
      // 加标签面板：半模态 bindSheet，开合由 model.tagSheetNote 驱动（关掉时 closeTagging 清空它）
      .bindSheet(this.model.tagSheetNote.length > 0, this.tagSheet(), {
        height: SheetSize.FIT_CONTENT,
        detents: [SheetSize.FIT_CONTENT],
        preferType: SheetType.CENTER,
        title: { title: '加标签' },
        onDisappear: () => this.actions?.closeTagging()
      })

      if (this.model.section !== HomeSection.Trash && this.model.section !== HomeSection.Search &&
        this.model.section !== HomeSection.Settings && this.model.section !== HomeSection.Templates && !this.selectingNow()) {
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
