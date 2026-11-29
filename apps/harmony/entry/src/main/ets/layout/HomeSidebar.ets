/*
 * 平板侧栏（2026-11 重构）：
 *   1. 顶部品牌栏 + 右侧收起侧栏钮；移除与主顶栏重复的 Search 框；
 *   2. 概览导航：首页 · 最近 · 收藏 · 标签 · 模板中心；
 *   3. 笔记本目录树：仅展示“笔记本 → 文件夹”清晰结构（不再把所有单篇笔记全展开刷屏），分组头右侧配 ＋ 新建笔记本；
 *   4. 底部固定双入口：左 回收站、右 设置。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, HomeSection, NameDialogKind } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Motion, Radius } from '../design/Tokens';
import { DEFAULT_NOTEBOOK } from '../workspace/NoteStore';
import { FolderInfo } from '../workspace/NoteMeta';

const ROW_HEIGHT: number = 42;
const INDENT: number = 16;

enum TreeKind {
  Notebook = 0,
  Folder = 1
}

class TreeRow {
  key: string = '';
  depth: number = 0;
  kind: TreeKind = TreeKind.Notebook;
  id: string = '';
  notebookId: string = '';
  label: string = '';
  color: string = '';
  count: number = 0;
  expandable: boolean = false;
  expanded: boolean = false;
  active: boolean = false;
}

@Component
struct TreeLine {
  @Prop row: TreeRow = new TreeRow();
  onToggle: () => void = () => {
  };
  onOpen: () => void = () => {
  };

  build() {
    Row({ space: 6 }) {
      Stack() {
        if (this.row.expandable) {
          SymbolGlyph($r('sys.symbol.chevron_right'))
            .fontSize(12)
            .fontColor([Colors.textTertiary])
            .rotate({ angle: this.row.expanded ? 90 : 0 })
            .animation({ duration: Motion.fastMs, curve: Curve.EaseOut })
        }
      }
      .width(20)
      .height(ROW_HEIGHT)
      .onClick(() => {
        if (this.row.expandable) {
          this.onToggle();
        } else {
          this.onOpen();
        }
      })

      SymbolGlyph(this.row.kind === TreeKind.Notebook ? $r('sys.symbol.book') : $r('sys.symbol.folder'))
        .fontSize(18)
        .fontColor([this.row.color.length > 0 ? this.row.color : (this.row.active ? Colors.accent : Colors.textSecondary)])

      Text(this.row.label.length > 0 ? this.row.label : '未命名')
        .fontSize(14)
        .fontColor(this.row.active ? Colors.accent : Colors.textPrimary)
        .fontWeight(this.row.active || this.row.kind === TreeKind.Notebook ? FontWeight.Medium : FontWeight.Normal)
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })

      if (this.row.count > 0) {
        Text(`${this.row.count}`)
          .fontSize(11)
          .fontColor(this.row.active ? Colors.accent : Colors.textTertiary)
          .padding({ left: 7, right: 7, top: 2, bottom: 2 })
          .borderRadius(Radius.pill)
          .backgroundColor(this.row.active ? '#262F80ED' : Colors.bgContent)
      }
    }
    .width('100%')
    .height(ROW_HEIGHT)
    .padding({ left: 4 + this.row.depth * INDENT, right: 10 })
    .borderRadius(Radius.sm)
    .backgroundColor(this.row.active ? Colors.accentSoft : Color.Transparent)
    .onClick(() => this.onOpen())
  }
}

@Component
struct NavRow {
  @Prop icon: Resource;
  @Prop label: string = '';
  @Prop count: number = 0;
  @Prop active: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Row({ space: 10 }) {
      SymbolGlyph(this.icon)
        .fontSize(19)
        .fontColor([this.active ? Colors.accent : Colors.textSecondary])
      Text(this.label)
        .fontSize(15)
        .fontColor(this.active ? Colors.accent : Colors.textPrimary)
        .fontWeight(this.active ? FontWeight.Medium : FontWeight.Normal)
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      if (this.count > 0) {
        Text(`${this.count}`)
          .fontSize(11)
          .fontColor(this.active ? Colors.accent : Colors.textTertiary)
          .padding({ left: 7, right: 7, top: 2, bottom: 2 })
          .borderRadius(Radius.pill)
          .backgroundColor(this.active ? '#262F80ED' : Colors.bgContent)
      }
    }
    .width('100%')
    .height(ROW_HEIGHT)
    .padding({ left: 12, right: 10 })
    .borderRadius(Radius.sm)
    .backgroundColor(this.active ? Colors.accentSoft : Color.Transparent)
    .onClick(() => this.onTap())
  }
}

@Component
export struct HomeSidebar {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private opened: string[] = [];
  @State private closed: string[] = [];

  private isOpen(key: string): boolean {
    if (this.closed.indexOf(key) >= 0) {
      return false;
    }
    return this.opened.indexOf(key) >= 0;
  }

  private toggle(key: string): void {
    if (this.isOpen(key)) {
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

  private addFolders(out: TreeRow[], notebookId: string, parentId: string, depth: number): void {
    for (const f of this.model.childFolders(notebookId, parentId)) {
      const r: TreeRow = new TreeRow();
      r.key = `f:${f.id}`;
      r.depth = depth;
      r.kind = TreeKind.Folder;
      r.id = f.id;
      r.notebookId = notebookId;
      r.label = f.name;
      r.count = this.model.notesIn(notebookId, f.id).length;
      r.expandable = this.model.childFolders(notebookId, f.id).length > 0;
      r.expanded = r.expandable && this.isOpen(r.key);
      r.active = this.model.openedId.length === 0 && this.model.section === HomeSection.Notebook &&
        this.model.folderId === f.id;
      out.push(r);
      if (r.expanded) {
        this.addFolders(out, notebookId, f.id, depth + 1);
      }
    }
  }

  private treeRows(): TreeRow[] {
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
      r.expandable = this.model.childFolders(nb.id, '').length > 0;
      r.expanded = r.expandable && this.isOpen(r.key);
      r.active = this.model.openedId.length === 0 && this.model.section === HomeSection.Notebook &&
        this.model.notebookId === nb.id && this.model.folderId.length === 0;
      out.push(r);
      if (r.expanded) {
        this.addFolders(out, nb.id, '', 1);
      }
    }
    return out;
  }

  private openRow(r: TreeRow): void {
    this.expand(r.key);
    this.actions?.openNotebook(r.notebookId, r.kind === TreeKind.Folder ? r.id : '');
  }

  @Builder
  rowMenu(r: TreeRow) {
    if (r.kind === TreeKind.Notebook) {
      Menu() {
        MenuItem({ content: '名称与封面' })
          .onClick(() => this.actions?.askName(NameDialogKind.RenameNotebook, r.id))
        MenuItem({ content: '新建文件夹' })
          .onClick(() => {
            this.actions?.openNotebook(r.id, '');
            this.actions?.askName(NameDialogKind.NewFolder, r.id);
          })
        if (r.id !== DEFAULT_NOTEBOOK) {
          MenuItem({ content: '删除笔记本' })
            .onClick(() => this.actions?.deleteNotebook(r.id))
        }
      }
    } else {
      Menu() {
        MenuItem({ content: '打开' })
          .onClick(() => this.actions?.openNotebook(r.notebookId, r.id))
        MenuItem({ content: '重命名' })
          .onClick(() => this.actions?.askName(NameDialogKind.RenameFolder, r.id))
        MenuItem({ content: '删除文件夹' })
          .onClick(() => this.actions?.deleteFolder(r.id))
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

  build() {
    Column({ space: 6 }) {
      // 品牌头 + 收起侧栏按钮
      Row({ space: 10 }) {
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

        Column({ space: 1 }) {
          Text('墨图')
            .fontSize(20)
            .fontWeight(FontWeight.Bold)
            .fontColor(Colors.textPrimary)
          Text('手写与思维导图')
            .fontSize(11)
            .fontColor(Colors.textTertiary)
        }
        .alignItems(HorizontalAlign.Start)

        Blank()

        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.close_sidebar'))
            .fontSize(18)
            .fontColor([Colors.textSecondary])
        }
        .width(36)
        .height(36)
        .backgroundColor(Color.Transparent)
        .accessibilityText('收起侧栏')
        .onClick(() => {
          this.model.sidebarOpen = false;
        })
      }
      .width('100%')
      .height(54)
      .padding({ left: 4, right: 2 })

      List({ space: 3 }) {
        ListItem() {
          NavRow({
            icon: this.onSection(HomeSection.Home) ? $r('sys.symbol.house_fill') : $r('sys.symbol.house'),
            label: '书架首页',
            active: this.onSection(HomeSection.Home),
            onTap: () => this.actions?.openSection(HomeSection.Home)
          })
        }
        ListItem() {
          NavRow({
            icon: this.onSection(HomeSection.Recent) ? $r('sys.symbol.clock_fill') : $r('sys.symbol.clock'),
            label: '最近使用',
            active: this.onSection(HomeSection.Recent),
            onTap: () => this.actions?.openSection(HomeSection.Recent)
          })
        }
        ListItem() {
          NavRow({
            icon: this.onSection(HomeSection.Starred) ? $r('sys.symbol.star_fill') : $r('sys.symbol.star'),
            label: '星标收藏',
            count: this.starredCount(),
            active: this.onSection(HomeSection.Starred),
            onTap: () => this.actions?.openSection(HomeSection.Starred)
          })
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.bookmark'),
            label: '标签管理',
            count: this.model.tags.length,
            active: this.onSection(HomeSection.Tags),
            onTap: () => this.actions?.openTag('')
          })
        }
        ListItem() {
          NavRow({
            icon: $r('sys.symbol.doc_plaintext_and_pencil'),
            label: '模板中心',
            active: this.onSection(HomeSection.Templates),
            onTap: () => this.actions?.openTemplates()
          })
        }

        // 笔记本分组头（配 ＋ 快捷新建笔记本）
        ListItem() {
          Row() {
            Text('笔记本')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textTertiary)
              .letterSpacing(0.4)
            Blank()
            Button({ type: ButtonType.Circle, stateEffect: true }) {
              SymbolGlyph($r('sys.symbol.plus'))
                .fontSize(16)
                .fontColor([Colors.textSecondary])
            }
            .width(28)
            .height(28)
            .backgroundColor(Color.Transparent)
            .accessibilityText('新建笔记本')
            .onClick(() => this.actions?.askName(NameDialogKind.NewNotebook, ''))
          }
          .width('100%')
          .padding({ left: 12, right: 6, top: 14, bottom: 4 })
        }

        ForEach(this.treeRows(), (r: TreeRow) => {
          ListItem() {
            TreeLine({
              row: r,
              onToggle: () => this.toggle(r.key),
              onOpen: () => this.openRow(r)
            })
          }
          .bindContextMenu(this.rowMenu(r), ResponseType.LongPress)
        }, (r: TreeRow) => `${r.key}:${r.label}:${r.count}:${r.expanded}:${r.active}:${r.color}:${r.depth}`)
      }
      .width('100%')
      .layoutWeight(1)
      .edgeEffect(EdgeEffect.Spring)
      .scrollBar(BarState.Off)

      // 底部双入口：回收站 + 设置
      Row({ space: 4 }) {
        Row({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.trash'))
            .fontSize(17)
            .fontColor([this.onSection(HomeSection.Trash) ? Colors.accent : Colors.textSecondary])
          Text('回收站')
            .fontSize(13)
            .fontColor(this.onSection(HomeSection.Trash) ? Colors.accent : Colors.textSecondary)
        }
        .height(38)
        .padding({ left: 12, right: 12 })
        .borderRadius(Radius.sm)
        .backgroundColor(this.onSection(HomeSection.Trash) ? Colors.accentSoft : Color.Transparent)
        .onClick(() => this.actions?.openSection(HomeSection.Trash))

        Blank()

        Row({ space: 6 }) {
          SymbolGlyph($r('sys.symbol.gearshape'))
            .fontSize(17)
            .fontColor([this.onSection(HomeSection.Settings) ? Colors.accent : Colors.textSecondary])
          Text('设置')
            .fontSize(13)
            .fontColor(this.onSection(HomeSection.Settings) ? Colors.accent : Colors.textSecondary)
        }
        .height(38)
        .padding({ left: 12, right: 12 })
        .borderRadius(Radius.sm)
        .backgroundColor(this.onSection(HomeSection.Settings) ? Colors.accentSoft : Color.Transparent)
        .onClick(() => this.actions?.openSettings())
      }
      .width('100%')
      .padding({ top: 6 })
      .border({ width: { top: 0.5 }, color: Colors.lineSubtle })
    }
    .width('100%')
    .height('100%')
    .padding({ left: 12, right: 12, top: this.model.safeTop, bottom: this.model.safeBottom + 8 })
    .alignItems(HorizontalAlign.Start)
    .backgroundColor(Colors.bgCanvas)
  }
}
