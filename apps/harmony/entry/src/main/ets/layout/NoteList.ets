/*
 * 笔记列表（平板侧栏、PC 列表栏、手机"导图 / 文档"页共用）。
 * 行高：PC 36 / 触控 44（组件规范 4 Sidebar）；选中 accent.soft 底 + accent 字（style-guide .pc .list .it.on）。
 * 右键（PC）/ 长按（触控）弹出菜单：打开 / 在新窗口打开 / 重命名 / 删除。
 * 依据：bindContextMenu https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-menu
 *   菜单用系统 Menu（鸿蒙 NEXT 系统菜单自带模糊材质，与 L3 玻璃观感一致；如需完全自绘再换成 GlassPanel）。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, NameDialogKind } from '../model/AppModel';
import { formatTime, NoteKind, NoteKinds, NoteMeta } from '../workspace/NoteMeta';
import { Colors, Dims } from '../design/Tokens';

/** 笔记类型 → 系统 Symbol 图标（名称取自 SDK ets-loader/sysResource.js；$r 只接受字面量，所以逐个写） */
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

@Component
export struct NoteList {
  @Consume('app') model: AppModel;
  @State private hoverId: string = '';
  actions?: AppActions;
  /** 只显示某类（手机"文档"页只列学习集）；undefined = 全部 */
  filterKind?: NoteKind;

  private visible(): NoteMeta[] {
    if (this.filterKind === undefined) {
      return this.model.notes;
    }
    const out: NoteMeta[] = [];
    for (const n of this.model.notes) {
      if (n.kind === this.filterKind) {
        out.push(n);
      }
    }
    return out;
  }

  private rowHeight(): number {
    return this.model.touch() ? Dims.rowTouch : Dims.rowPc;
  }

  private isActive(n: NoteMeta): boolean {
    return n.id === this.model.openedId || n.id === this.model.selectedId;
  }

  @Builder
  rowMenu(id: string) {
    Menu() {
      MenuItem({ content: '打开' })
        .onClick(() => this.actions?.openNote(id))
      if (this.model.isPc()) {
        MenuItem({ content: '在新窗口打开' })
          .onClick(() => this.actions?.openInNewWindow(id))
      }
      MenuItem({ content: '重命名' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameNote, id))
      MenuItem({ content: '移动到…' })
        .onClick(() => this.actions?.startMove(id))
      MenuItem({ content: '删除' })
        .onClick(() => this.actions?.deleteNote(id))
    }
  }

  build() {
    if (this.visible().length === 0) {
      Column({ space: 6 }) {
        Text(this.model.loading ? '正在读取工作空间…' : '还没有笔记')
          .fontSize(13)
          .fontColor(Colors.textTertiary)
        if (!this.model.loading) {
          Text('点"新建"开始')
            .fontSize(12)
            .fontColor(Colors.textTertiary)
        }
      }
      .width('100%')
      .padding({ top: 24, bottom: 24 })
    } else {
      List({ space: 2 }) {
        ForEach(this.visible(), (n: NoteMeta) => {
          ListItem() {
            Row({ space: 10 }) {
              SymbolGlyph(kindSymbol(n.kind))
                .fontSize(20)
                .fontColor([this.isActive(n) ? Colors.accent : Colors.textSecondary])
              Column({ space: 2 }) {
                Text(n.title.length > 0 ? n.title : '未命名')
                  .fontSize(this.model.touch() ? 15 : 13)
                  .fontColor(this.isActive(n) ? Colors.accent : Colors.textPrimary)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                if (this.model.touch()) {
                  Text(`${NoteKinds.label(n.kind)} · ${formatTime(n.updated)}`)
                    .fontSize(11)
                    .fontColor(Colors.textTertiary)
                    .maxLines(1)
                }
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              if (n.docs.length > 0) {
                Text(`${n.docs.length} 份文档`)
                  .fontSize(10)
                  .fontColor(Colors.textTertiary)
              } else if (!this.model.touch()) {
                Text(formatTime(n.updated))
                  .fontSize(10)
                  .fontColor(Colors.textTertiary)
                  .opacity(0.7)
              }
            }
            .width('100%')
            .height(this.model.touch() ? 52 : this.rowHeight())
            .padding({ left: 10, right: 10 })
            .borderRadius(8)
            .backgroundColor(this.isActive(n) ? Colors.accentSoft :
              (this.hoverId === n.id ? Colors.glassFillStrong : Color.Transparent))
            .stateStyles({
              pressed: {
                .backgroundColor(Colors.accentSoft)
              }
            })
            .onHover((on: boolean) => {
              this.hoverId = on ? n.id : (this.hoverId === n.id ? '' : this.hoverId);
            })
            .onClick(() => {
              if (this.model.isPc() && this.model.selectedId !== n.id) {
                // PC：第一次单击只选中，再次单击（含双击的第二下）才打开，与桌面文件列表习惯一致
                this.model.selectedId = n.id;
                return;
              }
              this.actions?.openNote(n.id);
            })
            .bindContextMenu(this.rowMenu(n.id), this.model.isPc() ? ResponseType.RightClick : ResponseType.LongPress)
          }
        }, (n: NoteMeta) => n.id + ':' + n.updated.toString() + ':' + n.title)
      }
      .width('100%')
      .layoutWeight(1)
      .edgeEffect(EdgeEffect.Spring)
      .scrollBar(BarState.Auto)
    }
  }
}
