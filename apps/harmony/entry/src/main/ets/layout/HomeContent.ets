/*
 * 首页内容区（2026-11 全面重设计）：
 *   1. 现代笔记本陈列区：去掉旧式 12vp 白色搁板长条，改用清晰立体精装封面卡（硬壳书脊微光 + 封面右下角篇数胶囊），
 *      第一格柔和虚线框“+ 新建笔记本”；
 *   2. 拟真结构微缩预览笔记卡（NoteCard）：
 *      - 思维导图卡：点阵感浅蓝底 + 微缩导图节点分支连线示意图形；
 *      - 手写笔记卡：浅紫/纸感底 + 横线信纸纹 + 左下角钢笔徽章；
 *      - 右上角增加常驻低调“⋯”菜单钮，点击直接打开重命名 / 移动 / 加标签 / 收藏 / 置顶 / 导出 / 删除，不再强迫长按；
 *   3. 列表工具条明文化：带文字的轻胶囊按钮（排序：修改时间 ▾ / 批量管理 / + 新建文件夹）。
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

const SORT_LABELS: string[] = ['修改时间', '创建时间', '标题'];
const SORT_MODES: SortMode[] = [SortMode.Updated, SortMode.Created, SortMode.Title];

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

const COVER_W: number = 128;
const COVER_H: number = 168;
const SPINE_X: number = 8;
const NEW_SLOT: string = '__new__';
const CARD_MIN_W: number = 176;
const CARD_COLS_MIN: number = 4;
const CARD_COLS_MAX: number = 5;
const CARD_THUMB_H: number = 96;
const CARD_GAP: number = 16;

/** 书架上的一本笔记本（无搁板，独立精致硬壳立体封面 + 右下角篇数角标） */
@Component
struct NotebookCoverCard {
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

  build() {
    Column({ space: 8 }) {
      if (this.isNew()) {
        Column({ space: 8 }) {
          Stack() {
            SymbolGlyph($r('sys.symbol.plus'))
              .fontSize(24)
              .fontColor([Colors.accent])
          }
          .width(44)
          .height(44)
          .borderRadius(22)
          .backgroundColor(Colors.accentSoft)
          Text('新建笔记本')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.textSecondary)
        }
        .width(COVER_W)
        .height(COVER_H)
        .justifyContent(FlexAlign.Center)
        .backgroundColor(Colors.bgContent)
        .borderRadius({ topLeft: 6, bottomLeft: 6, topRight: 14, bottomRight: 14 })
        .border({
          width: 1.5,
          color: Colors.lineSubtle,
          style: BorderStyle.Dashed,
          radius: { topLeft: 6, bottomLeft: 6, topRight: 14, bottomRight: 14 }
        })
        .onClick(() => this.actions?.askName(NameDialogKind.NewNotebook, ''))
      } else {
        Stack({ alignContent: Alignment.BottomEnd }) {
          Stack({ alignContent: Alignment.TopStart }) {
            Image(coverArt(this.nb.cover))
              .width('100%')
              .height('100%')
              .objectFit(ImageFit.Cover)
              .draggable(false)
            Row()
              .width(1)
              .height('100%')
              .backgroundColor('#55FFFFFF')
              .position({ x: SPINE_X, y: 0 })
          }
          .width('100%')
          .height('100%')

          Text(`${this.nb.count} 篇`)
            .fontSize(11)
            .fontWeight(FontWeight.Medium)
            .fontColor('#FFFFFF')
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .borderRadius(Radius.pill)
            .backgroundColor('#660F172A')
            .margin({ right: 8, bottom: 8 })
        }
        .width(COVER_W)
        .height(COVER_H)
        .backgroundColor(namedColor(this.nb.cover).soft)
        .borderRadius({ topLeft: 5, bottomLeft: 5, topRight: 14, bottomRight: 14 })
        .clip(true)
        .shadow({ radius: 10, color: '#200F172A', offsetX: 1, offsetY: 4 })
        .onClick(() => this.actions?.openNotebook(this.nb.id, ''))
        .bindContextMenu(this.menu(), ResponseType.LongPress)

        Text(this.nb.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .width(COVER_W)
      }
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ right: 20, bottom: 12 })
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
      Stack() {
        SymbolGlyph($r('sys.symbol.folder_fill'))
          .fontSize(22)
          .fontColor([Colors.accent])
      }
      .width(38)
      .height(38)
      .borderRadius(Radius.sm)
      .backgroundColor(Colors.accentSoft)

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
    .height(62)
    .padding({ left: 12, right: 12 })
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .onClick(() => this.actions?.openNotebook(this.folder.notebookId, this.folder.id))
    .bindContextMenu(this.menu(), ResponseType.LongPress)
  }
}

/** 拟真微缩结构预览卡片（导图微缩树 / 手写信纸纹 + 常驻快捷 ⋯ 按钮） */
@Component
struct NoteCard {
  @Prop note: NoteMeta = new NoteMeta();
  @Prop inTrash: boolean = false;
  @Prop place: string = '';
  @Prop cardW: number = CARD_MIN_W;
  @Prop tags: TagInfo[] = [];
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

  @Builder
  mapThumb() {
    Row({ space: 10 }) {
      // 左侧中心主题微缩框
      Row() {
        Row()
          .width(3)
          .height(14)
          .borderRadius(1.5)
          .backgroundColor('#3B82F6')
        Row()
          .width(24)
          .height(4)
          .borderRadius(2)
          .backgroundColor('#93C5FD')
          .margin({ left: 6 })
      }
      .padding({ left: 6, right: 8, top: 6, bottom: 6 })
      .borderRadius(6)
      .backgroundColor(Colors.bgContent)
      .border({ width: 0.8, color: '#403B82F6', radius: 6 })

      // 右侧两枚微缩分支卡片
      Column({ space: 8 }) {
        Row() {
          Row().width(32).height(4).borderRadius(2).backgroundColor('#60A5FA')
        }
        .padding({ left: 8, right: 8, top: 6, bottom: 6 })
        .borderRadius(6)
        .backgroundColor(Colors.bgContent)
        .border({ width: 0.8, color: '#333B82F6', radius: 6 })

        Row() {
          Row().width(24).height(4).borderRadius(2).backgroundColor('#34D399')
        }
        .padding({ left: 8, right: 8, top: 6, bottom: 6 })
        .borderRadius(6)
        .backgroundColor(Colors.bgContent)
        .border({ width: 0.8, color: '#332DB47C', radius: 6 })
      }
      .alignItems(HorizontalAlign.Start)
    }
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .width('100%')
    .height('100%')
  }

  @Builder
  inkThumb() {
    Stack({ alignContent: Alignment.BottomStart }) {
      Column({ space: 11 }) {
        Row().width('84%').height(1).backgroundColor('#288B5CF6')
        Row().width('72%').height(1).backgroundColor('#288B5CF6')
        Row().width('60%').height(1).backgroundColor('#288B5CF6')
      }
      .width('100%')
      .height('100%')
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Start)
      .padding({ left: 16, right: 16 })

      SymbolGlyph($r('sys.symbol.stylus_and_scribble'))
        .fontSize(20)
        .fontColor(['#8B5CF6'])
        .margin({ left: 12, bottom: 10 })
    }
    .width('100%')
    .height('100%')
  }

  build() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.TopEnd }) {
        Column() {
          if (this.note.kind === NoteKind.Ink) {
            this.inkThumb()
          } else {
            this.mapThumb()
          }
        }
        .width('100%')
        .height('100%')
        .backgroundColor(`#16${namedColor(kindColor(this.note.kind)).hex.substring(1)}`)

        // 左上角：多选框 / 置顶与收藏角标
        Row({ space: 4 }) {
          if (this.selecting) {
            SymbolGlyph(this.selected ? $r('sys.symbol.checkmark_circle_fill') : $r('sys.symbol.circle'))
              .fontSize(22)
              .fontColor([this.selected ? Colors.accent : Colors.textTertiary])
          } else {
            if (this.note.pinned) {
              SymbolGlyph($r('sys.symbol.pin_fill'))
                .fontSize(13)
                .fontColor([Colors.textSecondary])
            }
            if (this.note.starred) {
              SymbolGlyph($r('sys.symbol.star_fill'))
                .fontSize(13)
                .fontColor(['#F59E0B'])
            }
          }
        }
        .position({ x: 8, y: 8 })

        // 右上角：常驻低调 ⋯ 菜单圆钮（非多选态下点击直接弹出）
        if (!this.selecting) {
          Button({ type: ButtonType.Circle, stateEffect: true }) {
            SymbolGlyph($r('sys.symbol.more'))
              .fontSize(15)
              .fontColor([Colors.textSecondary])
          }
          .width(28)
          .height(28)
          .margin(6)
          .backgroundColor('#B8FFFFFF')
          .accessibilityText('笔记更多操作')
          .bindMenu(this.menu())
        }
      }
      .width('100%')
      .height(Math.min(CARD_THUMB_H, Math.round(this.cardW * 0.52)))

      Column({ space: 4 }) {
        Text(this.note.title.length > 0 ? this.note.title : '未命名')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Row({ space: 4 }) {
          SymbolGlyph(this.note.kind === NoteKind.Ink
            ? $r('sys.symbol.stylus_and_scribble')
            : $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'))
            .fontSize(12)
            .fontColor([Colors.textTertiary])
          Text(this.place.length > 0 ? `${this.place} · ${formatTime(this.note.updated)}` :
            `${NoteKinds.label(this.note.kind)} · ${formatTime(this.note.updated)}`)
            .fontSize(11)
            .fontColor(Colors.textTertiary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .layoutWeight(1)
        }
        .width('100%')

        if (this.tags.length > 0) {
          NoteTagRow({ tags: this.tags })
            .margin({ top: 2 })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding({ left: 12, right: 12, top: 10, bottom: 11 })
    }
    .width(this.cardW)
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.bgContent)
    .border({ width: this.selected ? 2 : 1, color: this.selected ? Colors.accent : Colors.lineSubtle, radius: Radius.md })
    .shadow({ radius: 6, color: '#0C0F172A', offsetX: 0, offsetY: 2 })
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
  @State private areaW: number = 0;
  @State private selecting: boolean = false;
  @State private selectedIds: string[] = [];
  @State private tools: ToolBarOptions = new ToolBarOptions();
  private toolTabs: TabsController = new TabsController();
  @State private selectKey: string = '';

  private notebookName(id: string): string {
    const nb: NotebookInfo | undefined = this.model.notebook(id);
    return nb === undefined ? '' : nb.name;
  }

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

  private selectingNow(): boolean {
    return this.selecting && this.selectKey === this.sectionKey();
  }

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

  @Builder
  sortMenu() {
    Menu() {
      ForEach(SORT_MODES, (m: SortMode, i: number) => {
        MenuItem({ content: SORT_LABELS[i] })
          .selected(this.model.sortMode === m)
          .selectIcon(true)
          .onClick(() => this.actions?.setSortMode(m))
      }, (m: SortMode) => `${m}`)
    }
  }

  /** 带文字的清晰操作胶囊：排序 + 批量管理 */
  @Builder
  listTools() {
    Row({ space: 8 }) {
      Row({ space: 5 }) {
        SymbolGlyph($r('sys.symbol.sort'))
          .fontSize(14)
          .fontColor([Colors.textSecondary])
        Text(SORT_LABELS[Math.max(0, SORT_MODES.indexOf(this.model.sortMode))])
          .fontSize(12)
          .fontColor(Colors.textPrimary)
        SymbolGlyph($r('sys.symbol.chevron_down'))
          .fontSize(11)
          .fontColor([Colors.textSecondary])
      }
      .height(32)
      .padding({ left: 10, right: 10 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.bgContent)
      .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.pill })
      .bindMenu(this.sortMenu())

      Row({ space: 5 }) {
        SymbolGlyph($r('sys.symbol.checkmark_circle'))
          .fontSize(14)
          .fontColor([Colors.textSecondary])
        Text('批量')
          .fontSize(12)
          .fontColor(Colors.textPrimary)
      }
      .height(32)
      .padding({ left: 10, right: 10 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.bgContent)
      .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.pill })
      .onClick(() => this.enterSelect(''))
    }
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
  empty() {
    if (this.trashMode()) {
      EmptyState({ kind: 'trash', text: '回收站是空的', hint: '删除的笔记会在这里保留 30 天' })
    } else if (this.model.section === HomeSection.Starred) {
      EmptyState({ kind: 'starred', text: '还没有收藏', hint: '点击卡片右上角 ⋯ 可快速收藏笔记' })
    } else if (this.inNotebook()) {
      EmptyState({ kind: 'folder', text: '这个位置还是空的', hint: '点击右上角“+ 导图”或“+ 手写”立即创作' })
    } else {
      EmptyState({ kind: 'notes', text: '还没有笔记', hint: '点击右上角“+ 导图”或“+ 手写”立即开始' })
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
      .padding({ left: 20, right: 4 })
    }
  }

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
    .padding({ right: 20 })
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

  private cardW(): number {
    const w: number = (this.areaW > 0 ? this.areaW : 800) - 24;
    const fit: number = Math.floor(w / (CARD_MIN_W + CARD_GAP));
    const cols: number = fit >= CARD_COLS_MIN ? Math.min(CARD_COLS_MAX, fit) : Math.max(2, fit);
    return Math.floor(w / cols) - CARD_GAP;
  }

  private allNotebooksWithSlot(): NotebookInfo[] {
    const slot: NotebookInfo = new NotebookInfo();
    slot.id = NEW_SLOT;
    const all: NotebookInfo[] = [slot];
    for (const nb of this.model.notebooks) {
      all.push(nb);
    }
    return all;
  }

  @Builder
  shelf() {
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(this.allNotebooksWithSlot(), (nb: NotebookInfo) => {
        NotebookCoverCard({ nb: nb, actions: this.actions })
      }, (nb: NotebookInfo) => `${nb.id}:${nb.name}:${nb.cover}:${nb.count}`)
    }
    .width('100%')
    .padding({ left: 20, right: 16, top: 6, bottom: 10 })
  }

  @Builder
  homeSection() {
    this.header('笔记本', '', () => {
    })
    this.shelf()
    Row() {
      Column() {
        this.header('最近笔记', '', () => {
        })
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

      Row({ space: 3 }) {
        Text('查看全部')
          .fontSize(12)
          .fontColor(Colors.accent)
        SymbolGlyph($r('sys.symbol.chevron_right'))
          .fontSize(13)
          .fontColor([Colors.accent])
      }
      .height(30)
      .padding({ left: 10, right: 8 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.accentSoft)
      .onClick(() => this.actions?.openSection(HomeSection.Recent))
    }
    .width('100%')
    .padding({ right: 20 })
    this.noteCards()
  }

  @Builder
  notebookSection() {
    Row({ space: 6 }) {
      Text(this.notebookName(this.model.notebookId))
        .fontSize(this.model.folderId.length === 0 ? 18 : 15)
        .fontWeight(this.model.folderId.length === 0 ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.model.folderId.length === 0 ? Colors.textPrimary : Colors.textSecondary)
        .maxLines(1)
        .onClick(() => this.actions?.openNotebook(this.model.notebookId, ''))
      ForEach(this.model.folderPath(), (f: FolderInfo) => {
        SymbolGlyph($r('sys.symbol.chevron_right'))
          .fontSize(13)
          .fontColor([Colors.textTertiary])
        Text(f.name)
          .fontSize(f.id === this.model.folderId ? 18 : 15)
          .fontWeight(f.id === this.model.folderId ? FontWeight.Medium : FontWeight.Normal)
          .fontColor(f.id === this.model.folderId ? Colors.textPrimary : Colors.textSecondary)
          .maxLines(1)
          .onClick(() => this.actions?.openNotebook(f.notebookId, f.id))
      }, (f: FolderInfo) => `${f.id}:${f.name}`)
      Blank()
      Row({ space: 5 }) {
        SymbolGlyph($r('sys.symbol.folder_badge_plus'))
          .fontSize(15)
          .fontColor([Colors.accent])
        Text('新建文件夹')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.accent)
      }
      .height(32)
      .padding({ left: 12, right: 12 })
      .borderRadius(Radius.pill)
      .backgroundColor(Colors.accentSoft)
      .onClick(() => this.actions?.askName(NameDialogKind.NewFolder, this.model.notebookId))
    }
    .width('100%')
    .height(52)
    .padding({ left: 20, right: 20 })

    if (this.model.childFolders(this.model.notebookId, this.model.folderId).length > 0) {
      this.header('文件夹', '', () => {
      })
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.model.childFolders(this.model.notebookId, this.model.folderId), (f: FolderInfo) => {
          FolderCard({ folder: f, count: this.countIn(f), cardW: this.cardW(), actions: this.actions })
        }, (f: FolderInfo) => `${f.id}:${f.name}:${this.countIn(f)}`)
      }
      .width('100%')
      .padding({ left: 20, right: 4 })
    }
    this.listHeader('笔记', '', () => {
    })
    this.noteCards()
  }

  @Builder
  trashSection() {
    Row({ space: 8 }) {
      Column() {
        this.header('回收站 · 30 天后自动清除', '', () => {
        })
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

      Row({ space: 4 }) {
        SymbolGlyph($r('sys.symbol.trash'))
          .fontSize(14)
          .fontColor([$r('app.color.rose')])
        Text('清空')
          .fontSize(12)
          .fontColor($r('app.color.rose'))
      }
      .height(32)
      .padding({ left: 10, right: 10 })
      .borderRadius(Radius.pill)
      .backgroundColor($r('app.color.rose_soft'))
      .onClick(() => this.actions?.emptyTrash())

      this.listTools()
    }
    .width('100%')
    .padding({ right: 20 })

    Text('点击卡片右上角 ⋯ 可恢复或彻底删除，也可以点“批量”多选处理')
      .fontSize(12)
      .fontColor(Colors.textTertiary)
      .padding({ left: 20, bottom: 8 })
    this.noteCards()
  }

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
                this.plainListSection('最近使用')
              } else if (this.model.section === HomeSection.Starred) {
                this.plainListSection('星标收藏')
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
            .padding({ top: 4, bottom: 96 })
            .onAreaChange((o: Area, n: Area) => {
              this.areaW = Number(n.width);
            })
          }
          .width('100%')
          .layoutWeight(1)
          .align(Alignment.Top)
          .scrollBar(BarState.Auto)
          .edgeEffect(EdgeEffect.Spring)
        }
        if (this.selectingNow()) {
          ToolBar({ toolBarList: this.tools, controller: this.toolTabs })
            .padding({ bottom: this.model.safeBottom })
        }
      }
      .width('100%')
      .height('100%')
      .bindSheet(this.model.tagSheetNote.length > 0, this.tagSheet(), {
        height: SheetSize.FIT_CONTENT,
        detents: [SheetSize.FIT_CONTENT],
        preferType: SheetType.CENTER,
        title: { title: '加标签' },
        onDisappear: () => this.actions?.closeTagging()
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
  }
}
