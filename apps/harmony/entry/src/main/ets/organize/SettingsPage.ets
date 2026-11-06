/*
 * 设置页（文档/04 2.9；06 计划 C5）：系统 List + 高级组件 ComposeListItem，分组用 SubHeader：
 *   手写笔（双击动作、仅手写笔模式）/ 编辑器（手指书写、帧率）/ 外观（跟随系统 / 浅 / 深）/ 关于。
 * 设置值存 preferences（organize/SettingsStore.ets），pen-strokes 的手写页读同一份。
 * 依据：ComposeListItem https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-composelistitem
 */
import { ComposeListItem, ContentItem, IconType, OperateItem, SubHeader, SymbolGlyphModifier } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { Colors, Radius } from '../design/Tokens';

/** 单选项（双击动作 / 外观）：value → 文案 */
class Choice {
  value: string;
  label: string;

  constructor(value: string, label: string) {
    this.value = value;
    this.label = label;
  }
}

const DOUBLE_TAP: Choice[] = [
  new Choice('eraser', '切换橡皮'),
  new Choice('prev', '回到上一支笔'),
  new Choice('none', '不响应')
];

const APPEARANCE: Choice[] = [
  new Choice('system', '跟随系统'),
  new Choice('light', '浅色'),
  new Choice('dark', '深色')
];

function labelOf(list: Choice[], value: string): string {
  for (const c of list) {
    if (c.value === value) {
      return c.label;
    }
  }
  return list[0].label;
}

@Component
export struct SettingsPage {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  @Builder
  choiceMenu(list: Choice[], current: string, onPick: (v: string) => void) {
    Menu() {
      ForEach(list, (c: Choice) => {
        MenuItem({ content: c.label, labelInfo: c.value === current ? '✓' : '' })
          .onClick(() => onPick(c.value))
      }, (c: Choice) => c.value)
    }
  }

  @Builder
  group(title: string) {
    SubHeader({ primaryTitle: title })
  }

  @Builder
  penRows() {
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.stylus')),
        primaryText: '双击笔身',
        secondaryText: '按两下 M-Pencil 笔身时'
      } as ContentItem),
      operateItem: ({ text: labelOf(DOUBLE_TAP, this.model.penDoubleTap), arrow: { value: $r('sys.symbol.chevron_right') } } as OperateItem)
    })
      .bindMenu(this.choiceMenu(DOUBLE_TAP, this.model.penDoubleTap, (v: string) => this.actions?.setPenDoubleTap(v)))
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.hand_draw')),
        primaryText: '仅手写笔模式',
        secondaryText: '开启后手指只平移、点选，不书写'
      } as ContentItem),
      operateItem: ({ switch: { isCheck: this.model.stylusOnly, onChange: (on: boolean) => this.actions?.setStylusOnly(on) } } as OperateItem)
    })
  }

  @Builder
  editorRows() {
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.pencil_and_card')),
        primaryText: '手指书写',
        secondaryText: '导图页手指也能写字（默认手指平移 / 缩放）'
      } as ContentItem),
      operateItem: ({ switch: { isCheck: this.model.fingerInk, onChange: (on: boolean) => this.actions?.setFingerInk(on) } } as OperateItem)
    })
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.paintpalette')),
        primaryText: '导图主题 / 手写纸张',
        secondaryText: '在打开的笔记里从“⋯”菜单选'
      } as ContentItem),
      operateItem: ({ text: this.model.themeId } as OperateItem)
    })
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.square_grid_2x2')),
        primaryText: '显示帧率',
        secondaryText: '内容区左下角显示帧率与落笔延迟（实测用）'
      } as ContentItem),
      operateItem: ({
        switch: {
          isCheck: this.model.showStats, onChange: (on: boolean) => {
            this.model.showStats = on;
          }
        }
      } as OperateItem)
    })
  }

  @Builder
  appearanceRows() {
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier(this.model.appearance === 'dark' ? $r('sys.symbol.moon_fill') : $r('sys.symbol.sun_max')),
        primaryText: '外观',
        secondaryText: '深色下导图主题与纸张自动换深色变体'
      } as ContentItem),
      operateItem: ({ text: labelOf(APPEARANCE, this.model.appearance), arrow: { value: $r('sys.symbol.chevron_right') } } as OperateItem)
    })
      .bindMenu(this.choiceMenu(APPEARANCE, this.model.appearance, (v: string) => this.actions?.setAppearance(v)))
  }

  @Builder
  aboutRows() {
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.info_circle')),
        primaryText: '墨图 MoTu',
        secondaryText: '读 · 写 · 想，连成一张图 · 第二轮迭代'
      } as ContentItem)
    })
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.magnifyingglass')),
        primaryText: '搜索引擎',
        secondaryText: this.model.searchBackend.length > 0 ? this.model.searchBackend : '数据库未打开'
      } as ContentItem)
    })
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.square_and_pencil')),
        primaryText: '组件陈列（设计样稿）',
        secondaryText: '设计规范里的控件与样式'
      } as ContentItem),
      operateItem: ({ arrow: { value: $r('sys.symbol.chevron_right'), action: () => this.actions?.openGallery() } } as OperateItem)
    })
      .onClick(() => this.actions?.openGallery())
  }

  /** 一组 ComposeListItem 的白底圆角卡（which：0 手写笔 / 1 编辑器 / 2 外观 / 3 关于） */
  @Builder
  card(which: number) {
    Column() {
      if (which === 0) {
        this.penRows()
      } else if (which === 1) {
        this.editorRows()
      } else if (which === 2) {
        this.appearanceRows()
      } else {
        this.aboutRows()
      }
    }
    .width('100%')
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .clip(true)
    .padding({ left: 4, right: 4 })
  }

  @Builder
  section(title: string, which: number) {
    Column() {
      this.group(title)
      Column() {
        this.card(which)
      }
      .width('100%')
      .padding({ left: 16, right: 16 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    List({ space: 0 }) {
      ListItem() {
        this.section('手写笔', 0)
      }
      ListItem() {
        this.section('编辑器', 1)
      }
      ListItem() {
        this.section('外观', 2)
      }
      ListItem() {
        Column() {
          this.section('关于', 3)
        }
        .width('100%')
        .padding({ bottom: 32 })
      }
    }
    .width('100%')
    .height('100%')
    .padding({ top: 8 })
    .edgeEffect(EdgeEffect.Spring)
    .scrollBar(BarState.Auto)
    .backgroundColor(Colors.bgCanvas)
  }
}
