/*
 * 组织相关的叠加层（文档/04 1.1、2.1–2.2），都放在系统半模态 bindSheet 里（平板 / 电脑居中，手机底部）：
 *   - NameSheet：新建 / 重命名笔记本（带封面色）、文件夹、笔记；系统 TextInput 弹出即可输入
 *   - MoveSheet：笔记"移动到…"——列出笔记本和其中的文件夹树，点一下即移动
 * 关闭走 shouldDismiss → actions.cancelName() / cancelMove()，由 model 驱动 isShow。
 * 依据（本机 SDK ets/component/common.d.ts）：bindSheet(isShow, builder, SheetOptions)。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, NameDialogKind } from '../model/AppModel';
import { LayoutMode } from '../layout/Breakpoint';
import { ButtonKind, MButton } from '../design/Buttons';
import { NAMED_COLORS, NamedColor, namedColor } from '../design/Palette';
import { Colors, Dims, Radius, Space } from '../design/Tokens';
import { NotebookInfo } from './NoteMeta';
import { Log } from '../common/Log';

const NAME_INPUT_ID: string = 'motuNameInput';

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

/** 名称（+ 封面色）输入 */
@Component
struct NameStage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private value: string = '';
  @State private color: string = 'sky';

  aboutToAppear(): void {
    this.value = this.model.nameValue;
    this.color = this.model.nameColor;
  }

  onDidBuild(): void {
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(NAME_INPUT_ID);
      } catch (e) {
        Log.w('名称输入框获取焦点失败');
      }
    }, 60);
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
    Column({ space: Space.s16 }) {
      TextInput({ placeholder: this.notebookKind() ? '例如：高数、工作、读书' : '名称', text: this.value })
        .id(NAME_INPUT_ID)
        .width('100%')
        .height(Dims.hitTouch)
        .fontSize(16)
        .fontColor(Colors.textPrimary)
        .placeholderColor(Colors.textTertiary)
        .caretColor(Colors.accent)
        .borderRadius(Radius.sm)
        .backgroundColor(Colors.bgCanvas)
        .enterKeyType(EnterKeyType.Done)
        .defaultFocus(true)
        .onChange((v: string) => {
          this.value = v;
        })
        .onSubmit(() => this.submit())
      if (this.notebookKind()) {
        // 封面色：八个圆点（与书架封面插画一一对应）
        Row({ space: Space.s12 }) {
          ForEach(NAMED_COLORS, (c: NamedColor) => {
            Button({ type: ButtonType.Circle, stateEffect: true }) {
              if (this.color === c.name) {
                SymbolGlyph($r('sys.symbol.checkmark'))
                  .fontSize(16)
                  .fontColor(['#FFFFFF'])
              }
            }
            .width(32)
            .height(32)
            .backgroundColor(c.hex)
            .accessibilityText(`封面 ${c.name}`)
            .onClick(() => {
              this.color = c.name;
            })
          }, (c: NamedColor) => c.name)
        }
      }
      Row({ space: Space.s8 }) {
        Blank()
        MButton({ label: '取消', kind: ButtonKind.Secondary, onTap: () => this.actions?.cancelName() })
        MButton({ label: '好', kind: ButtonKind.Primary, onTap: () => this.submit() })
      }
      .width('100%')
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ left: Space.s24, right: Space.s24, bottom: Space.s24, top: Space.s4 })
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
struct MoveStage {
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

  private listHeight(): number {
    const h: number = this.model.heightVp > 0 ? this.model.heightVp : 800;
    return Math.min(440, Math.round(h * 0.5));
  }

  build() {
    List({ space: 2 }) {
      ForEach(this.targets(), (t: MoveTarget) => {
        ListItem() {
          Row({ space: Space.s12 }) {
            SymbolGlyph(t.depth === 0 ? $r('sys.symbol.book') : $r('sys.symbol.folder'))
              .fontSize(20)
              .fontColor([t.depth === 0 ? namedColor(t.cover).hex : Colors.textSecondary])
            Text(t.label)
              .fontSize(16)
              .fontColor(Colors.textPrimary)
              .layoutWeight(1)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            if (this.current(t)) {
              Text('当前位置')
                .fontSize(13)
                .fontColor(Colors.textTertiary)
            }
          }
          .width('100%')
          .height(48)
          .padding({ left: Space.s12 + t.depth * 20, right: Space.s12 })
          .borderRadius(Radius.sm)
          .stateStyles({
            pressed: {
              .backgroundColor(Colors.accentSoft)
            },
            normal: {
              .backgroundColor(Color.Transparent)
            }
          })
          .onClick(() => {
            if (!this.current(t)) {
              this.actions?.moveNoteTo(t.notebookId, t.folderId);
            }
          })
        }
      }, (t: MoveTarget) => `${t.notebookId}/${t.folderId}`)
    }
    .width('100%')
    .height(this.listHeight())
    .scrollBar(BarState.Auto)
    .padding({ left: Space.s16, right: Space.s16, bottom: Space.s16 })
  }
}

/** Index 顶层叠加：名称半模态 / 移动半模态（各自一个 0×0 挂载点） */
@Component
export struct OrganizeOverlay {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  @Builder
  nameContent() {
    Column() {
      NameStage({ actions: this.actions })
    }
    .width('100%')
  }

  @Builder
  moveContent() {
    Column() {
      MoveStage({ actions: this.actions })
    }
    .width('100%')
  }

  private options(title: string, onCancel: () => void): SheetOptions {
    const t: SheetTitleOptions = { title: title };
    const o: SheetOptions = {
      preferType: this.model.layout === LayoutMode.Phone ? SheetType.BOTTOM : SheetType.CENTER,
      height: SheetSize.FIT_CONTENT,
      detents: [SheetSize.FIT_CONTENT],
      width: this.model.layout === LayoutMode.Phone ? '100%' : Dims.dialogMaxWidth,
      title: t,
      showClose: true,
      backgroundColor: Colors.bgContent,
      scrollSizeMode: ScrollSizeMode.CONTINUOUS,
      shouldDismiss: (sheetDismiss: SheetDismiss) => {
        onCancel();
      }
    };
    return o;
  }

  build() {
    Column() {
      Column()
        .width(0)
        .height(0)
        .bindSheet(this.model.nameDialog !== NameDialogKind.None, this.nameContent(),
          this.options(headingOf(this.model.nameDialog), () => this.actions?.cancelName()))
      Column()
        .width(0)
        .height(0)
        .bindSheet(this.model.movingNoteId.length > 0, this.moveContent(),
          this.options('移动到…', () => this.actions?.cancelMove()))
    }
    .width(0)
    .height(0)
    .hitTestBehavior(HitTestMode.None)
  }
}
