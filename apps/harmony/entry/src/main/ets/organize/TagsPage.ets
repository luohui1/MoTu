/*
 * 标签（文档/04 1.1、2.9；06 计划 C2）：
 *   - TagChips：标签页顶部的标签条，用高级组件 Chip 逐个画（颜色 = 八个语义色；ChipGroup 只能统一一种颜色，所以不用它），
 *     点一个筛选该标签的笔记，长按 → 重命名 / 删除；"新建标签" 走名称对话框（带颜色）。
 *   - TagPickerSheet："⋯ → 加标签" 的半模态面板内容（HomeContent 用 bindSheet 挂），勾选即生效。
 *   - NoteTagRow：笔记卡片下方的小标签（Chip SMALL）。
 * 依据：Chip https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-chip
 */
import { Chip, OperationType, SubHeader, SymbolGlyphModifier } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel, NameDialogKind } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors } from '../design/Tokens';
import { TagInfo } from '../workspace/NoteStore';

/** 标签页顶部：全部标签 */
@Component
export struct TagChips {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  @Builder
  tagMenu(t: TagInfo) {
    Menu() {
      MenuItem({ content: '重命名 / 改色' })
        .onClick(() => this.actions?.askName(NameDialogKind.RenameTag, t.id))
      MenuItem({ content: '删除标签' })
        .onClick(() => this.actions?.deleteTag(t.id))
    }
  }

  build() {
    Column({ space: 4 }) {
      SubHeader({
        primaryTitle: '标签',
        secondaryTitle: this.model.tags.length > 0 ? `${this.model.tags.length} 个` : '',
        operationType: OperationType.BUTTON,
        operationItem: [{ value: '新建标签', action: () => this.actions?.askName(NameDialogKind.NewTag, '') }]
      })
      if (this.model.tags.length === 0) {
        Text('还没有标签。长按笔记卡片 → “加标签…”，或点右上角新建')
          .fontSize(13)
          .fontColor(Colors.textTertiary)
          .padding({ left: 24, right: 24, top: 4, bottom: 12 })
      } else {
        Flex({ wrap: FlexWrap.Wrap }) {
          Column() {
            Chip({
              label: { text: '全部', fontColor: Colors.textSecondary, activatedFontColor: Colors.accent },
              activated: this.model.tagFilter.length === 0,
              allowClose: false,
              backgroundColor: Colors.bgContent,
              activatedBackgroundColor: Colors.accentSoft,
              onClicked: () => this.actions?.openTag('')
            })
          }
          .margin({ right: 8, bottom: 8 })
          ForEach(this.model.tags, (t: TagInfo) => {
            Column() {
              Chip({
                label: {
                  text: t.count > 0 ? `${t.name} ${t.count}` : t.name,
                  fontColor: namedColor(t.color).hex,
                  activatedFontColor: namedColor(t.color).hex
                },
                // activated 态取 activated 那个修饰器，所以两态都要给，否则选中后图标消失
                prefixSymbol: {
                  normal: new SymbolGlyphModifier($r('sys.symbol.bookmark_fill')).fontColor([namedColor(t.color).hex]),
                  activated: new SymbolGlyphModifier($r('sys.symbol.bookmark_fill')).fontColor([namedColor(t.color).hex])
                },
                activated: this.model.tagFilter === t.id,
                allowClose: false,
                backgroundColor: namedColor(t.color).soft,
                activatedBackgroundColor: namedColor(t.color).soft,
                onClicked: () => this.actions?.openTag(t.id)
              })
            }
            .margin({ right: 8, bottom: 8 })
            .borderRadius(18)
            .border({ width: this.model.tagFilter === t.id ? 2 : 0, color: namedColor(t.color).hex, radius: 18 })
            .bindContextMenu(this.tagMenu(t), ResponseType.LongPress)
          }, (t: TagInfo) => `${t.id}:${t.name}:${t.color}:${t.count}:${this.model.tagFilter === t.id}`)
        }
        .width('100%')
        .padding({ left: 24, right: 24, bottom: 8 })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

/** 笔记卡片上的小标签（最多显示 3 个） */
@Component
export struct NoteTagRow {
  @Prop tags: TagInfo[] = [];

  build() {
    Row({ space: 4 }) {
      ForEach(this.tags.slice(0, 3), (t: TagInfo) => {
        Text(t.name)
          .fontSize(10)
          .fontWeight(FontWeight.Medium)
          .fontColor(namedColor(t.color).hex)
          .height(18)
          .padding({ left: 7, right: 7 })
          .backgroundColor(namedColor(t.color).soft)
          .borderRadius(9)
          .maxLines(1)
      }, (t: TagInfo) => `${t.id}:${t.name}:${t.color}`)
      if (this.tags.length > 3) {
        Text(`+${this.tags.length - 3}`)
          .fontSize(10)
          .fontColor(Colors.textTertiary)
      }
    }
  }
}

/** "加标签…" 面板：勾选 / 取消；底部"新建标签" */
@Component
export struct TagPickerSheet {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private has(tagId: string): boolean {
    const ids: string[] = this.model.tagBatch.length > 0 ? this.model.tagBatch : [this.model.tagSheetNote];
    for (const id of ids) {
      const list: string[] | undefined = this.model.noteTagIds[id];
      if (list === undefined || list.indexOf(tagId) < 0) {
        return false;
      }
    }
    return true;
  }

  private heading(): string {
    if (this.model.tagBatch.length > 1) {
      return `给 ${this.model.tagBatch.length} 篇笔记加标签`;
    }
    for (const m of this.model.notes) {
      if (m.id === this.model.tagSheetNote) {
        return `标签：${m.title.length > 0 ? m.title : '未命名'}`;
      }
    }
    return '加标签';
  }

  build() {
    Column({ space: 8 }) {
      Text(this.heading())
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        .padding({ left: 4, top: 4 })
      if (this.model.tags.length === 0) {
        Text('还没有标签，先新建一个')
          .fontSize(13)
          .fontColor(Colors.textTertiary)
          .padding({ left: 4, bottom: 8 })
      }
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.model.tags, (t: TagInfo) => {
          Column() {
            Chip({
              label: { text: t.name, fontColor: namedColor(t.color).hex, activatedFontColor: namedColor(t.color).hex },
              prefixSymbol: {
                normal: new SymbolGlyphModifier($r('sys.symbol.circle')).fontColor([namedColor(t.color).hex]),
                activated: new SymbolGlyphModifier($r('sys.symbol.checkmark_circle_fill')).fontColor([namedColor(t.color).hex])
              },
              activated: this.has(t.id),
              allowClose: false,
              backgroundColor: Colors.bgCanvas,
              activatedBackgroundColor: namedColor(t.color).soft,
              onClicked: () => this.actions?.toggleNoteTag(this.model.tagSheetNote, t.id)
            })
          }
          .margin({ right: 8, bottom: 8 })
        }, (t: TagInfo) => `${t.id}:${t.name}:${t.color}:${this.has(t.id)}`)
      }
      .width('100%')
      Row({ space: 8 }) {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Row({ space: 6 }) {
            SymbolGlyph($r('sys.symbol.plus'))
              .fontSize(16)
              .fontColor([Colors.accent])
            Text('新建标签')
              .fontSize(14)
              .fontColor(Colors.accent)
          }
        }
        .height(36)
        .padding({ left: 14, right: 14 })
        .backgroundColor(Colors.accentSoft)
        .onClick(() => this.actions?.askName(NameDialogKind.NewTag, ''))
        Blank()
        Button('完成', { type: ButtonType.Capsule, stateEffect: true })
          .height(36)
          .fontSize(14)
          .backgroundColor(Colors.accent)
          .fontColor(Colors.onAccent)
          .onClick(() => this.actions?.closeTagging())
      }
      .width('100%')
      .margin({ top: 8 })
    }
    .width('100%')
    .padding({ left: 20, right: 20, top: 8, bottom: 24 + this.model.safeBottom })
    .alignItems(HorizontalAlign.Start)
  }
}
