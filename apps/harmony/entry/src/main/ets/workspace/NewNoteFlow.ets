/*
 * 新建流程（PRD 3.1、文档/04 2.3：新建时五选一——思维导图笔记 / 富文本笔记 / 手写笔记 / 画布 / 学习集）。
 * 整个流程放在一张系统半模态 bindSheet 里（平板 / 电脑居中 SheetType.CENTER，手机底部 BOTTOM），按阶段换内容：
 *   Menu（五选一，导图可"从模板"）→ Title（标题 + 保存位置）→ Template（按分类列模板）。
 * 关闭（点遮罩 / 下滑 / ×）走 shouldDismiss → actions.cancelNew()，由 model.newFlow 驱动 isShow（二者一致，不会错位）。
 * 依据（本机 SDK ets/component/common.d.ts）：bindSheet(isShow, builder, SheetOptions)；
 *   SheetOptions.preferType / detents / title / showClose / shouldDismiss / backgroundColor。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, NewFlowStage } from '../model/AppModel';
import { LayoutMode } from '../layout/Breakpoint';
import { ButtonKind, MButton } from '../design/Buttons';
import { Colors, Dims, Radius, Space } from '../design/Tokens';
import { NoteKind, NoteKinds } from './NoteMeta';
import { TemplateGroup, TemplateInfo } from '../engine/AssetCatalog';
import { Log } from '../common/Log';

const TITLE_INPUT_ID: string = 'motuNewNoteTitle';

/** 阶段一：五选一 */
@Component
struct KindMenu {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  @Builder
  item(kind: NoteKind) {
    Row({ space: Space.s12 }) {
      Stack() {
        SymbolGlyph(kind === NoteKind.Ink
          ? $r('sys.symbol.stylus_and_scribble')
          : $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'))
          .fontSize(22)
          .fontColor([Colors.accent])
      }
      .width(42)
      .height(42)
      .borderRadius(Radius.sm)
      .backgroundColor(Colors.accentSoft)
      Column({ space: 2 }) {
        Text(NoteKinds.label(kind))
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
        Text(NoteKinds.hint(kind))
          .fontSize(13)
          .fontColor(Colors.textTertiary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      if (kind === NoteKind.Map && this.model.templates.length > 0) {
        // 思维导图笔记可"从模板创建"，模板列表来自引擎 motu_engine_list_templates()
        Button('从模板', { type: ButtonType.Capsule, stateEffect: true })
          .fontSize(13)
          .fontColor(Colors.accent)
          .height(32)
          .backgroundColor(Colors.accentSoft)
          .onClick(() => this.actions?.chooseTemplate(''))
      }
    }
    .width('100%')
    .height(this.model.touch() ? 64 : 56)
    .padding({ left: Space.s12, right: Space.s12 })
    .borderRadius(Radius.sm)
    .stateStyles({
      pressed: {
        .backgroundColor(Colors.accentSoft)
      },
      normal: {
        .backgroundColor(Color.Transparent)
      }
    })
    .onClick(() => this.actions?.chooseKind(kind))
  }

  build() {
    Column({ space: 2 }) {
      ForEach(NoteKinds.all, (k: NoteKind) => {
        this.item(k)
      }, (k: NoteKind): string => k.toString())
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ left: Space.s8, right: Space.s8, bottom: Space.s16 })
  }
}

/** 阶段二：标题 + 保存位置（系统 TextInput，弹出即可输入） */
@Component
struct TitleStage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private value: string = '';

  aboutToAppear(): void {
    this.value = this.model.newTitle;
  }

  /** 半模态里的输入框是后挂上树的，挂上后主动要焦点（真机：不这样做打不进字） */
  onDidBuild(): void {
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(TITLE_INPUT_ID);
      } catch (e) {
        Log.w('新建标题输入框获取焦点失败');
      }
    }, 60);
  }

  private placeholder(): string {
    return this.model.newKind === NoteKind.Map ? '导图主题（根节点）' : '标题';
  }

  private submit(): void {
    const t: string = this.value.trim();
    this.actions?.confirmTitle(t.length > 0 ? t : '未命名');
  }

  build() {
    Column({ space: Space.s16 }) {
      if (this.model.newKind === NoteKind.StudySet && this.model.newDocName.length > 0) {
        Text(`文档：${this.model.newDocName}`)
          .fontSize(13)
          .fontColor(Colors.textSecondary)
      }
      TextInput({ placeholder: this.placeholder(), text: this.value })
        .id(TITLE_INPUT_ID)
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
      // 新建位置（文档/04 2.3）：在笔记本里就是当前笔记本 / 文件夹，否则"我的笔记"
      Row({ space: 6 }) {
        SymbolGlyph($r('sys.symbol.folder'))
          .fontSize(16)
          .fontColor([Colors.textSecondary])
        Text(`将保存到：${this.actions?.newNoteLocation() ?? '我的笔记'}`)
          .fontSize(13)
          .fontColor(Colors.textSecondary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      Row({ space: Space.s8 }) {
        Blank()
        MButton({ label: '取消', kind: ButtonKind.Secondary, onTap: () => this.actions?.cancelNew() })
        MButton({ label: '创建', kind: ButtonKind.Primary, onTap: () => this.submit() })
      }
      .width('100%')
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ left: Space.s24, right: Space.s24, bottom: Space.s24, top: Space.s4 })
  }
}

/** 阶段三：从模板创建（按 category 分组列出 素材/导图模板，经引擎接口读取） */
@Component
struct TemplateStage {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  /** 半模态高度随内容：列表给定高度（窗口高的 55%，最多 480） */
  private listHeight(): number {
    const h: number = this.model.heightVp > 0 ? this.model.heightVp : 800;
    return Math.min(480, Math.round(h * 0.55));
  }

  @Builder
  groupHeader(category: string) {
    Text(category)
      .fontSize(13)
      .fontWeight(FontWeight.Medium)
      .fontColor(Colors.textTertiary)
      .padding({ left: Space.s12, top: Space.s12, bottom: Space.s4 })
  }

  build() {
    Column({ space: Space.s8 }) {
      List({ space: 2 }) {
        ForEach(this.model.templates, (g: TemplateGroup) => {
          ListItemGroup({ header: this.groupHeader(g.category) }) {
            ForEach(g.items, (t: TemplateInfo) => {
              ListItem() {
                Column({ space: 2 }) {
                  Text(t.name).fontSize(16).fontColor(Colors.textPrimary)
                  Text(t.description)
                    .fontSize(13)
                    .fontColor(Colors.textTertiary)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                }
                .alignItems(HorizontalAlign.Start)
                .width('100%')
                .padding({ left: Space.s12, right: Space.s12, top: Space.s8, bottom: Space.s8 })
                .borderRadius(Radius.sm)
                .stateStyles({
                  pressed: {
                    .backgroundColor(Colors.accentSoft)
                  },
                  normal: {
                    .backgroundColor(Color.Transparent)
                  }
                })
                .onClick(() => this.actions?.chooseTemplate(t.id))
              }
            }, (t: TemplateInfo) => t.id)
          }
        }, (g: TemplateGroup) => g.category)
      }
      .width('100%')
      .height(this.listHeight())
      .scrollBar(BarState.Auto)
      Row() {
        Blank()
        MButton({ label: '空白导图', kind: ButtonKind.Secondary, onTap: () => this.actions?.chooseKind(NoteKind.Map) })
      }
      .width('100%')
    }
    .width('100%')
    .padding({ left: Space.s16, right: Space.s16, bottom: Space.s16 })
  }
}

/** Index 顶层：一张半模态承载整个新建流程（0×0 的挂载点，isShow 跟着 model.newFlow） */
@Component
export struct NewFlowOverlay {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private sheetTitle(): string {
    switch (this.model.newFlow) {
      case NewFlowStage.Title:
        return `新建${NoteKinds.label(this.model.newKind)}`;
      case NewFlowStage.Template:
        return '从模板创建思维导图';
      default:
        return '新建';
    }
  }

  @Builder
  sheetContent() {
    Column() {
      if (this.model.newFlow === NewFlowStage.Title) {
        TitleStage({ actions: this.actions })
      } else if (this.model.newFlow === NewFlowStage.Template) {
        TemplateStage({ actions: this.actions })
      } else {
        KindMenu({ actions: this.actions })
      }
    }
    .width('100%')
  }

  private sheetOptions(): SheetOptions {
    const title: SheetTitleOptions = { title: this.sheetTitle() };
    const o: SheetOptions = {
      preferType: this.model.layout === LayoutMode.Phone ? SheetType.BOTTOM : SheetType.CENTER,
      height: SheetSize.FIT_CONTENT,
      detents: [SheetSize.FIT_CONTENT],
      width: this.model.layout === LayoutMode.Phone ? '100%' : Dims.dialogMaxWidth,
      title: title,
      showClose: true,
      backgroundColor: Colors.bgContent,
      scrollSizeMode: ScrollSizeMode.CONTINUOUS,
      shouldDismiss: (sheetDismiss: SheetDismiss) => {
        this.actions?.cancelNew();
      }
    };
    return o;
  }

  build() {
    Column()
      .width(0)
      .height(0)
      .hitTestBehavior(HitTestMode.None)
      .bindSheet(this.model.newFlow !== NewFlowStage.Closed, this.sheetContent(), this.sheetOptions())
  }
}
