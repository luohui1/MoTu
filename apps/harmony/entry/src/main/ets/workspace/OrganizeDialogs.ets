/*
 * 组织相关的叠加层（文档/04 1.1、2.1–2.2）：
 *   - NameDialog：新建 / 重命名笔记本（带封面色）、文件夹、笔记；形式同新建笔记的 TitleDialog（L3 玻璃对话框）
 *   - MoveSheet：笔记"移动到…"——列出笔记本和其中的文件夹树，点一下即移动
 */
import { AppActions } from '../model/AppActions';
import { AppModel, NameDialogKind } from '../model/AppModel';
import { GlassPanel } from '../design/GlassPanel';
import { GlassInput } from '../design/GlassInput';
import { ButtonKind, MButton } from '../design/Buttons';
import { NAMED_COLORS, NamedColor, namedColor } from '../design/Palette';
import { Colors, Dims, GlassLevel, Motion, Radius, TypeScale } from '../design/Tokens';
import { NotebookInfo } from './NoteMeta';

function popIn(): TransitionEffect {
  return TransitionEffect.OPACITY
    .combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
    .animation({ duration: Motion.baseMs, curve: Motion.base() });
}

function headingOf(kind: NameDialogKind): string {
  switch (kind) {
    case NameDialogKind.NewNotebook:
      return '新建笔记本';
    case NameDialogKind.RenameNotebook:
      return '笔记本名称与封面';
    case NameDialogKind.NewFolder:
      return '新建文件夹';
    case NameDialogKind.RenameFolder:
      return '重命名文件夹';
    case NameDialogKind.NewTag:
      return '新建标签';
    case NameDialogKind.RenameTag:
      return '标签名称与颜色';
    default:
      return '重命名笔记';
  }
}

@Component
struct NameDialog {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private value: string = '';
  @State private color: string = 'sky';

  aboutToAppear(): void {
    this.value = this.model.nameValue;
    this.color = this.model.nameColor;
  }

  /** 带颜色选择的：笔记本（封面色）与标签（标签色） */
  private notebookKind(): boolean {
    return this.model.nameDialog === NameDialogKind.NewNotebook || this.model.nameDialog === NameDialogKind.RenameNotebook ||
      this.model.nameDialog === NameDialogKind.NewTag || this.model.nameDialog === NameDialogKind.RenameTag;
  }

  private submit(): void {
    this.actions?.confirmName(this.value, this.color);
  }

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.scrim)
        .transition(TransitionEffect.OPACITY.animation({ duration: Motion.baseMs, curve: Curve.EaseOut }))
        .onClick(() => this.actions?.cancelName())

      Column() {
        GlassPanel({ level: GlassLevel.L3, radius: Radius.lg }) {
          Column({ space: 16 }) {
            Text(headingOf(this.model.nameDialog))
              .fontSize(this.model.isPc() ? TypeScale.pc.title : TypeScale.tablet.title)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textPrimary)
            GlassInput({
              placeholder: this.notebookKind() ? '例如：高数、工作、读书' : '名称',
              text: this.value,
              autoFocus: true,
              onChange: (v: string) => {
                this.value = v;
              },
              onSubmit: (v: string) => {
                this.value = v;
                this.submit();
              }
            })
            if (this.notebookKind()) {
              Row({ space: 10 }) {
                ForEach(NAMED_COLORS, (c: NamedColor) => {
                  Button({ type: ButtonType.Circle, stateEffect: true }) {
                  }
                  .width(28)
                  .height(28)
                  .backgroundColor(c.hex)
                  .border({ width: this.color === c.name ? 3 : 0, color: '#FFFFFF' })
                  .outline({ width: this.color === c.name ? 1.5 : 0, color: c.hex, radius: 16 })
                  .accessibilityText(`封面 ${c.name}`)
                  .onClick(() => {
                    this.color = c.name;
                  })
                }, (c: NamedColor) => c.name)
              }
            }
            Row({ space: 8 }) {
              Blank()
              MButton({ label: '取消', kind: ButtonKind.Secondary, onTap: () => this.actions?.cancelName() })
              MButton({ label: '好', kind: ButtonKind.Primary, onTap: () => this.submit() })
            }
            .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .padding(24)
          .width('100%')
        }
      }
      .width('90%')
      .constraintSize({ maxWidth: Dims.dialogMaxWidth })
      .transition(popIn())
    }
    .width('100%')
    .height('100%')
  }
}

/** "移动到…"：笔记本（根）+ 各级文件夹，缩进表示层级 */
class MoveTarget {
  notebookId: string;
  folderId: string;
  label: string;
  depth: number;
  cover: string;

  constructor(notebookId: string, folderId: string, label: string, depth: number, cover: string) {
    this.notebookId = notebookId;
    this.folderId = folderId;
    this.label = label;
    this.depth = depth;
    this.cover = cover;
  }
}

@Component
struct MoveSheet {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private targets(): MoveTarget[] {
    const out: MoveTarget[] = [];
    for (const nb of this.model.notebooks) {
      out.push(new MoveTarget(nb.id, '', nb.name, 0, nb.cover));
      this.addFolders(out, nb, '', 1);
    }
    return out;
  }

  private addFolders(out: MoveTarget[], nb: NotebookInfo, parentId: string, depth: number): void {
    if (depth > 6) {
      return;
    }
    for (const f of this.model.childFolders(nb.id, parentId)) {
      out.push(new MoveTarget(nb.id, f.id, f.name, depth, nb.cover));
      this.addFolders(out, nb, f.id, depth + 1);
    }
  }

  private current(t: MoveTarget): boolean {
    for (const n of this.model.notes) {
      if (n.id === this.model.movingNoteId) {
        return n.notebookId === t.notebookId && n.folderId === t.folderId;
      }
    }
    return false;
  }

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.scrim)
        .onClick(() => this.actions?.cancelMove())
      Column() {
        GlassPanel({ level: GlassLevel.L3, radius: Radius.lg, contentAlign: Alignment.TopStart }) {
          Column({ space: 8 }) {
            Text('移动到…')
              .fontSize(this.model.isPc() ? TypeScale.pc.title : TypeScale.tablet.title)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textPrimary)
            List({ space: 2 }) {
              ForEach(this.targets(), (t: MoveTarget) => {
                ListItem() {
                  Row({ space: 10 }) {
                    SymbolGlyph(t.depth === 0 ? $r('sys.symbol.book') : $r('sys.symbol.folder'))
                      .fontSize(20)
                      .fontColor([t.depth === 0 ? namedColor(t.cover).hex : Colors.textSecondary])
                    Text(t.label)
                      .fontSize(15)
                      .fontColor(Colors.textPrimary)
                      .layoutWeight(1)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                    if (this.current(t)) {
                      Text('当前位置')
                        .fontSize(12)
                        .fontColor(Colors.textTertiary)
                    }
                  }
                  .width('100%')
                  .height(48)
                  .padding({ left: 12 + t.depth * 20, right: 12 })
                  .borderRadius(Radius.sm)
                  .onClick(() => {
                    if (!this.current(t)) {
                      this.actions?.moveNoteTo(t.notebookId, t.folderId);
                    }
                  })
                }
              }, (t: MoveTarget) => `${t.notebookId}/${t.folderId}`)
            }
            .width('100%')
            .layoutWeight(1)
          }
          .alignItems(HorizontalAlign.Start)
          .padding(20)
          .width('100%')
          .height('100%')
        }
      }
      .width('90%')
      .height('70%')
      .constraintSize({ maxWidth: Dims.dialogMaxWidth, maxHeight: 560 })
      .transition(popIn())
    }
    .width('100%')
    .height('100%')
  }
}

/** Index 顶层叠加：名称对话框 / 移动面板 */
@Component
export struct OrganizeOverlay {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  build() {
    if (this.model.nameDialog !== NameDialogKind.None) {
      NameDialog({ actions: this.actions })
    } else if (this.model.movingNoteId.length > 0) {
      MoveSheet({ actions: this.actions })
    }
  }
}
