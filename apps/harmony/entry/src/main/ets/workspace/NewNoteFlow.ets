/*
 * 新建流程 UI（PRD 3.1：新建时五选一——思维导图笔记 / 富文本笔记 / 手写笔记 / 画布 / 学习集）。
 *   - NewNoteMenu：L3 玻璃菜单（平板挂在顶部条"＋"下方，PC 挂在工具条下方，手机为底部弹出）
 *   - TitleDialog：L3 玻璃对话框，输入标题（组件规范 Dialog：居中、最大宽 520、标题用 title 字阶）
 * 面板出现：缩放 0.96 → 1 + 透明度，motion.base（设计规范 2.6）。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, NewFlowStage } from '../model/AppModel';
import { LayoutMode } from '../layout/Breakpoint';
import { GlassPanel } from '../design/GlassPanel';
import { GlassInput } from '../design/GlassInput';
import { ButtonKind, MButton } from '../design/Buttons';
import { MotuIcon } from '../design/MotuIcon';
import { Colors, Dims, GlassLevel, Motion, Radius, TypeScale } from '../design/Tokens';
import { NoteKind, NoteKinds } from './NoteMeta';
import { TemplateGroup, TemplateInfo } from '../engine/AssetCatalog';

function popIn(): TransitionEffect {
  return TransitionEffect.OPACITY
    .combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
    .animation({ duration: Motion.baseMs, curve: Motion.base() });
}

@Component
export struct NewNoteMenu {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private anchor(): Position {
    if (this.model.layout === LayoutMode.Desktop) {
      const p: Position = { x: this.model.widthVp - 360 - 56, y: 48 };
      return p;
    }
    if (this.model.layout === LayoutMode.Phone) {
      const p: Position = { x: 12, y: 0 };
      return p;
    }
    const p: Position = { x: this.model.widthVp - 360 - 12, y: this.model.safeTop + 12 + 44 + 8 };
    return p;
  }

  @Builder
  item(kind: NoteKind) {
    Row({ space: 12 }) {
      Stack() {
        MotuIcon({ name: NoteKinds.icon(kind), iconSize: 20, color: Colors.accent })
      }
      .width(36)
      .height(36)
      .borderRadius(Radius.sm)
      .backgroundColor(Colors.accentSoft)
      Column({ space: 2 }) {
        Text(NoteKinds.label(kind))
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
        Text(NoteKinds.hint(kind))
          .fontSize(12)
          .fontColor(Colors.textTertiary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      if (kind === NoteKind.Map && this.model.templates.length > 0) {
        // PRD 3.1 + 素材约定：思维导图笔记可"从模板创建"，模板列表来自引擎 motu_engine_list_templates()
        Text('从模板')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.accent)
          .padding({ left: 10, right: 10, top: 4, bottom: 4 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.accentSoft)
          .onClick(() => this.actions?.chooseTemplate(''))
      }
    }
    .width('100%')
    .height(this.model.touch() ? 60 : 52)
    .padding({ left: 10, right: 10 })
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

  @Builder
  panel() {
    GlassPanel({ level: GlassLevel.L3, radius: Radius.md, contentAlign: Alignment.TopStart }) {
      Column({ space: 2 }) {
        Text('新建')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textTertiary)
          .letterSpacing(0.5)
          .padding({ left: 10, top: 4, bottom: 4 })
        ForEach(NoteKinds.all, (k: NoteKind) => {
          this.item(k)
        }, (k: NoteKind): string => k.toString())
      }
      .alignItems(HorizontalAlign.Start)
      .padding(8)
      .width('100%')
    }
  }

  build() {
    Stack({ alignContent: this.model.layout === LayoutMode.Phone ? Alignment.Bottom : Alignment.TopStart }) {
      // 遮罩（点空白关闭）
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(this.model.layout === LayoutMode.Phone ? Colors.scrim : Color.Transparent)
        .onClick(() => this.actions?.cancelNew())

      if (this.model.layout === LayoutMode.Phone) {
        // 手机：底部弹出
        Column() {
          this.panel()
        }
        .width('100%')
        .padding(12)
        .margin({ bottom: this.model.safeBottom })
        .transition(popIn())
      } else {
        // 平板 / PC：挂在"＋"按钮下方
        Column() {
          this.panel()
        }
        .width(360)
        .position(this.anchor())
        .transition(popIn())
      }
    }
    .width('100%')
    .height('100%')
  }
}

@Component
export struct TitleDialog {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private value: string = '';

  aboutToAppear(): void {
    this.value = this.model.newTitle;
  }

  private heading(): string {
    return `新建${NoteKinds.label(this.model.newKind)}`;
  }

  private placeholder(): string {
    return this.model.newKind === NoteKind.Map ? '导图主题（根节点）' : '标题';
  }

  private submit(): void {
    const t: string = this.value.trim();
    this.actions?.confirmTitle(t.length > 0 ? t : '未命名');
  }

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.scrim)
        .transition(TransitionEffect.OPACITY.animation({ duration: Motion.baseMs, curve: Curve.EaseOut }))
        .onClick(() => this.actions?.cancelNew())

      Column() {
        GlassPanel({ level: GlassLevel.L3, radius: Radius.lg }) {
          Column({ space: 16 }) {
            Row({ space: 10 }) {
              MotuIcon({ name: NoteKinds.icon(this.model.newKind), iconSize: 22, color: Colors.accent })
              Text(this.heading())
                .fontSize(this.model.isPc() ? TypeScale.pc.title : TypeScale.tablet.title)
                .fontWeight(FontWeight.Medium)
                .fontColor(Colors.textPrimary)
            }
            if (this.model.newKind === NoteKind.StudySet && this.model.newDocName.length > 0) {
              Text(`文档：${this.model.newDocName}`)
                .fontSize(13)
                .fontColor(Colors.textSecondary)
            }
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
            .padding({ left: 10, right: 12, top: 6, bottom: 6 })
            .borderRadius(Radius.pill)
            .backgroundColor(Colors.glassFillStrong)
            GlassInput({
              placeholder: this.placeholder(),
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
            Row({ space: 8 }) {
              Blank()
              MButton({ label: '取消', kind: ButtonKind.Secondary, onTap: () => this.actions?.cancelNew() })
              MButton({ label: '创建', kind: ButtonKind.Primary, onTap: () => this.submit() })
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

/** 从模板创建：按 category 分组列出 素材/导图模板（经引擎接口读取） */
@Component
export struct TemplatePicker {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.scrim)
        .onClick(() => this.actions?.cancelNew())
      Column() {
        GlassPanel({ level: GlassLevel.L3, radius: Radius.lg, contentAlign: Alignment.TopStart }) {
          Column({ space: 8 }) {
            Row() {
              Text('从模板创建思维导图')
                .fontSize(this.model.isPc() ? TypeScale.pc.title : TypeScale.tablet.title)
                .fontWeight(FontWeight.Medium)
                .fontColor(Colors.textPrimary)
              Blank()
              Text('空白导图')
                .fontSize(13)
                .fontColor(Colors.accent)
                .onClick(() => this.actions?.chooseKind(NoteKind.Map))
            }
            .width('100%')
            List({ space: 4 }) {
              ForEach(this.model.templates, (g: TemplateGroup) => {
                ListItemGroup({ header: this.groupHeader(g.category) }) {
                  ForEach(g.items, (t: TemplateInfo) => {
                    ListItem() {
                      Column({ space: 2 }) {
                        Text(t.name).fontSize(15).fontColor(Colors.textPrimary)
                        Text(t.description)
                          .fontSize(12)
                          .fontColor(Colors.textTertiary)
                          .maxLines(1)
                          .textOverflow({ overflow: TextOverflow.Ellipsis })
                      }
                      .alignItems(HorizontalAlign.Start)
                      .width('100%')
                      .padding({ left: 10, right: 10, top: 8, bottom: 8 })
                      .borderRadius(Radius.sm)
                      .onClick(() => this.actions?.chooseTemplate(t.id))
                    }
                  }, (t: TemplateInfo) => t.id)
                }
              }, (g: TemplateGroup) => g.category)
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
      .height('80%')
      .constraintSize({ maxWidth: Dims.dialogMaxWidth, maxHeight: 640 })
      .transition(popIn())
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  groupHeader(category: string) {
    Text(category)
      .fontSize(12)
      .fontWeight(FontWeight.Medium)
      .fontColor(Colors.textTertiary)
      .padding({ left: 10, top: 10, bottom: 4 })
  }
}

/** Index 顶层叠加：根据 newFlow 阶段显示菜单或标题对话框 */
@Component
export struct NewFlowOverlay {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  build() {
    if (this.model.newFlow === NewFlowStage.Menu) {
      NewNoteMenu({ actions: this.actions })
    } else if (this.model.newFlow === NewFlowStage.Title) {
      TitleDialog({ actions: this.actions })
    } else if (this.model.newFlow === NewFlowStage.Template) {
      TemplatePicker({ actions: this.actions })
    }
  }
}
