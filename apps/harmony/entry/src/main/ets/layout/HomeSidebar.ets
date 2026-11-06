/*
 * 平板侧栏（文档/04 2.1）：首页 · 最近 · 收藏 / 笔记本目录树 / 回收站 / 设置。
 * 目录树（用户 2026-11-05：“左侧导航栏改成目录树也行”）：笔记本 → 文件夹（可多层）→ 笔记，点箭头展开 / 收起，
 *   点笔记本 / 文件夹打开它（同时展开），点笔记直接打开；当前打开的笔记高亮，它所在的笔记本 / 文件夹自动展开
 *   （手动收起过的不再自动展开）。笔记本长按：名称与封面 / 新建文件夹 / 删除；笔记长按：打开 / 重命名 / 移动到… / 删除。
 * 分组标题用高级组件 SubHeader（右侧"新建"按钮）；树是系统 List，一行一个 ListItem（Row + SymbolGlyph + Text，按层级缩进），
 *   选中 accent.soft 底。没用高级组件 TreeView：它按 TreeController 增删节点，跟着笔记列表实时刷新要整棵重建，行样式也改不了。
 * 依据：SubHeader https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-subheader
 *       List https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-list
 */
import { OperationType, SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, NameDialogKind } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors } from '../design/Tokens';
import { DEFAULT_NOTEBOOK } from '../workspace/NoteStore';
import { FolderInfo, NoteKind, NoteMeta } from '../workspace/NoteMeta';

const ROW_HEIGHT: number = 44;
/** 目录树每层缩进 */
const INDENT: number = 18;

/** 笔记类型 → 系统 Symbol 图标（与笔记列表一致） */
function noteSymbol(kind: NoteKind): Resource {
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

/** 目录树的一行（展平后的树） */
enum TreeKind {
  Notebook = 0,
  Folder = 1,
  Note = 2
}

class TreeRow {
  key: string = '';
  depth: number = 0;
  kind: TreeKind = TreeKind.Note;
  id: string = '';
  notebookId: string = '';
  label: string = '';
  color: string = '';
  count: number = 0;
  expandable: boolean = false;
  expanded: boolean = false;
  active: boolean = false;
  noteKind: NoteKind = NoteKind.Map;
}

/** 目录树一行。子组件：选中 / 展开状态靠 @Prop 刷新 */
@Component
struct TreeLine {
  @Prop row: TreeRow = new TreeRow();
  onToggle: () => void = () => {
  };
  onOpen: () => void = () => {
  };

  private icon(): Resource {
    if (this.row.kind === TreeKind.Notebook) {
      return $r('sys.symbol.book');
    }
    if (this.row.kind === TreeKind.Folder) {
      return $r('sys.symbol.folder');
    }
    return noteSymbol(this.row.noteKind);
  }

  build() {
    Row({ space: 6 }) {
      // 展开箭头（笔记没有，留同样宽度对齐）
      Stack() {
        if (this.row.expandable) {
          SymbolGlyph($r('sys.symbol.chevron_right'))
            .fontSize(13)
            .fontColor([Colors.textTertiary])
            .rotate({ angle: this.row.expanded ? 90 : 0 })
            .animation({ duration: 150, curve: Curve.EaseOut })
        }
      }
      .width(22)
      .height(this.row.kind === TreeKind.Note ? 36 : ROW_HEIGHT)
      .onClick(() => {
        if (this.row.expandable) {
          this.onToggle();
        } else {
          this.onOpen();
        }
      })
      SymbolGlyph(this.icon())
        .fontSize(this.row.kind === TreeKind.Note ? 16 : 19)
        .fontColor([this.row.color.length > 0 ? this.row.color : (this.row.active ? Colors.accent : Colors.textSecondary)])
      Text(this.row.label.length > 0 ? this.row.label : '未命名')
        .fontSize(this.row.kind === TreeKind.Note ? 14 : 15)
        .fontColor(this.row.active ? Colors.accent : Colors.textPrimary)
        .fontWeight(this.row.active || this.row.kind === TreeKind.Notebook ? FontWeight.Medium : FontWeight.Normal)
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      if (this.row.count > 0) {
        Text(`${this.row.count}`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
      }
    }
    .width('100%')
    .height(this.row.kind === TreeKind.Note ? 36 : ROW_HEIGHT)
    .padding({ left: 4 + this.row.depth * INDENT, right: 12 })
    .borderRadius(10)
    .backgroundColor(this.row.active ? Colors.accentSoft : Color.Transparent)
    .onClick(() => this.onOpen())
  }
}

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
  /** 手动展开的笔记本 / 文件夹（键 nb:<id> / f:<id>） */
  @State private opened: string[] = [];
  /** 手动收起的（当前笔记所在的笔记本 / 文件夹本来会自动展开） */
  @State private closed: string[] = [];

  /** 当前打开的笔记所在的笔记本、各级文件夹的键 */
  private activePath(): string[] {
    const n: NoteMeta | undefined = this.model.openedNote();
    if (n === undefined) {
      return [];
    }
    const out: string[] = [`nb:${n.notebookId}`];
    let fid: string = n.folderId;
    let guard: number = 0;
    while (fid.length > 0 && guard++ < 16) {
      out.push(`f:${fid}`);
      const f: FolderInfo | undefined = this.model.folder(fid);
      fid = f === undefined ? '' : f.parentId;
    }
    return out;
  }

  private isOpen(key: string, path: string[]): boolean {
    if (this.closed.indexOf(key) >= 0) {
      return false;
    }
    return this.opened.indexOf(key) >= 0 || path.indexOf(key) >= 0;
  }

  private toggle(key: string, path: string[]): void {
    if (this.isOpen(key, path)) {
      this.opened = this.opened.filter((k: string) => k !== key);
      if (this.closed.indexOf(key) < 0) {
        this.closed = this.closed.concat([key]);
      }
    } else {
      this.closed = this.closed.filter((k: string) => k !== key);
      if (this.opened.indexOf(key) < 0) {
        this.opened = this.opened.concat([key]);
      }
    }
  }

  private expand(key: string): void {
    this.closed = this.closed.filter((k: string) => k !== key);
    if (this.opened.indexOf(key) < 0) {
      this.opened = this.opened.concat([key]);
    }
  }

  private notesIn(notebookId: string, folderId: string): NoteMeta[] {
    const out: NoteMeta[] = [];
    for (const n of this.model.notes) {
      if (n.notebookId === notebookId && n.folderId === folderId) {
        out.push(n);
      }
    }
    out.sort((a: NoteMeta, b: NoteMeta) => b.updated - a.updated);
    return out;
  }

  private addChildren(out: TreeRow[], notebookId: string, parentId: string, depth: number, path: string[]): void {
    for (const f of this.model.childFolders(notebookId, parentId)) {
      const r: TreeRow = new TreeRow();
      r.key = `f:${f.id}`;
      r.depth = depth;
      r.kind = TreeKind.Folder;
      r.id = f.id;
      r.notebookId = notebookId;
      r.label = f.name;
      r.expandable = this.model.childFolders(notebookId, f.id).length > 0 || this.notesIn(notebookId, f.id).length > 0;
      r.expanded = r.expandable && this.isOpen(r.key, path);
      r.active = this.model.openedId.length === 0 && this.model.section === HomeSection.Notebook &&
        this.model.folderId === f.id;
      out.push(r);
      if (r.expanded) {
        this.addChildren(out, notebookId, f.id, depth + 1, path);
      }
    }
    for (const n of this.notesIn(notebookId, parentId)) {
      const r: TreeRow = new TreeRow();
      r.key = `n:${n.id}`;
      r.depth = depth;
      r.kind = TreeKind.Note;
      r.id = n.id;
      r.notebookId = notebookId;
      r.label = n.title;
      r.noteKind = n.kind;
      r.active = n.id === this.model.openedId;
      out.push(r);
    }
  }

  /** 展平的目录树 */
  private treeRows(): TreeRow[] {
    const path: string[] = this.activePath();
    const out: TreeRow[] = [];
    for (const nb of this.model.notebooks) {
      const r: TreeRow = new TreeRow();
      r.key = `nb:${nb.id}`;
      r.kind = TreeKind.Notebook;
      r.id = nb.id;
      r.notebookId = nb.id;
      r.label = nb.name;
      r.color = namedColor(nb.cover).hex;
      r.count = nb.count;
      r.expandable = this.model.childFolders(nb.id, '').length > 0 || this.notesIn(nb.id, '').length > 0;
      r.expanded = r.expandable && this.isOpen(r.key, path);
      r.active = this.model.openedId.length === 0 && this.model.section === HomeSection.Notebook &&
        this.model.notebookId === nb.id && this.model.folderId.length === 0;
      out.push(r);
      if (r.expanded) {
        this.addChildren(out, nb.id, '', 1, path);
      }
    }
    return out;
  }

  private openRow(r: TreeRow): void {
    if (r.kind === TreeKind.Note) {
      this.actions?.openNote(r.id);
      return;
    }
    this.expand(r.key);
    this.actions?.openNotebook(r.notebookId, r.kind === TreeKind.Folder ? r.id : '');
  }

  @Builder
  noteMenu(id: string) {
    Menu() {
      MenuItem({ content: '打开' })
        .onClick(() => this.actions?.openNote(id))
      MenuItem({ content: '重命名' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameNote, id))
      MenuItem({ content: '移动到…' })
        .onClick(() => this.actions?.startMove(id))
      MenuItem({ content: '删除' })
        .onClick(() => this.actions?.deleteNote(id))
    }
  }

  @Builder
  rowMenu(r: TreeRow) {
    if (r.kind === TreeKind.Note) {
      this.noteMenu(r.id)
    } else if (r.kind === TreeKind.Notebook) {
      this.notebookMenuById(r.id)
    } else {
      Menu() {
        MenuItem({ content: '打开' })
          .onClick(() => this.actions?.openNotebook(r.notebookId, r.id))
      }
    }
  }

  @Builder
  notebookMenuById(id: string) {
    Menu() {
      MenuItem({ content: '名称与封面' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameNotebook, id))
      MenuItem({ content: '新建文件夹' })
        .onClick(() => {
          this.actions?.openNotebook(id, '');
          this.actions?.askName(NameDialogKind.NewFolder, id);
        })
      if (id !== DEFAULT_NOTEBOOK) {
        MenuItem({ content: '删除笔记本' })
          .onClick(() => this.actions?.deleteNotebook(id))
      }
    }
  }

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

      // 搜索：点进去就到搜索页（文档/04 2.8），回车带着词一起过去
      Search({ placeholder: '搜索笔记' })
        .height(40)
        .onClick(() => this.actions?.openSearch())
        .onSubmit((v: string) => {
          this.actions?.openSearch();
          this.actions?.search(v);
        })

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
          ForEach(this.treeRows(), (r: TreeRow) => {
            ListItem() {
              TreeLine({
                row: r,
                onToggle: () => this.toggle(r.key, this.activePath()),
                onOpen: () => this.openRow(r)
              })
            }
            .bindContextMenu(this.rowMenu(r), ResponseType.LongPress)
          }, (r: TreeRow) => `${r.key}:${r.label}:${r.count}:${r.expanded}:${r.active}:${r.color}:${r.depth}`)
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.bookmark'), label: '标签', count: this.model.tags.length,
            active: this.onSection(HomeSection.Tags), onTap: () => this.actions?.openTag('')
          })
        }
        .margin({ top: 8 })
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.doc_plaintext_and_pencil'), label: '模板中心',
            active: this.onSection(HomeSection.Templates), onTap: () => this.actions?.openTemplates()
          })
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.trash'), label: '回收站', active: this.onSection(HomeSection.Trash),
            onTap: () => this.actions?.openSection(HomeSection.Trash)
          })
        }
      }
      .width('100%')
      .layoutWeight(1)
      .edgeEffect(EdgeEffect.Spring)
      .scrollBar(BarState.Off)

      NavRow({
        icon: $r('sys.symbol.gearshape'), label: '设置', active: this.onSection(HomeSection.Settings),
        onTap: () => this.actions?.openSettings()
      })
    }
    .width('100%')
    .height('100%')
    .padding({ left: 12, right: 12, top: this.model.safeTop, bottom: this.model.safeBottom + 8 })
    .alignItems(HorizontalAlign.Start)
    .backgroundColor(Colors.bgCanvas)
  }
}
