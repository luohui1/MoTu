/*
 * 设置页（文档/04 2.9；06 计划 C5）：系统 List + 高级组件 ComposeListItem，分组用 SubHeader：
 *   手写笔（双击动作、仅手写笔模式）/ 编辑器（手指书写、主题）/ 外观（跟随系统 / 浅 / 深）/ 关于（版本）；
 *   连点版本号 7 次打开“开发者”（07 打磨清单 R7）：显示帧率、组件陈列、布局切换、重新读取笔记、手写后端。
 * 设置值存 preferences（organize/SettingsStore.ets），pen-strokes 的手写页读同一份。
 * 依据：ComposeListItem https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-composelistitem
 */
import { ComposeListItem, ContentItem, IconType, OperateItem, SubHeader, SymbolGlyphModifier } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { PaperInfo, ThemeInfo } from '../engine/AssetCatalog';
import { Colors, Radius } from '../design/Tokens';
import { Breakpoint, LayoutOverride } from '../layout/Breakpoint';
import { bundleManager } from '@kit.AbilityKit';

/** 连点几下打开开发者选项（同安卓“版本号”） */
const DEV_TAPS: number = 7;
/** 两下之间超过这么久重新数 */
const DEV_TAP_GAP_MS: number = 1500;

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

const LAYOUTS: Choice[] = [
  new Choice(`${LayoutOverride.Auto}`, '自动'),
  new Choice(`${LayoutOverride.Phone}`, '手机'),
  new Choice(`${LayoutOverride.Tablet}`, '平板'),
  new Choice(`${LayoutOverride.Desktop}`, '鸿蒙电脑')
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
  private version: string = '';
  private devTaps: number = 0;
  private lastDevTap: number = 0;

  aboutToAppear(): void {
    try {
      const info: bundleManager.BundleInfo =
        bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      this.version = info.versionName;
    } catch (e) {
      this.version = '';
    }
  }

  /** 连点版本号：第 4 下起提示还差几下，第 7 下打开开发者选项 */
  private tapVersion(): void {
    const now: number = Date.now();
    this.devTaps = now - this.lastDevTap > DEV_TAP_GAP_MS ? 1 : this.devTaps + 1;
    this.lastDevTap = now;
    if (this.model.devMode) {
      if (this.devTaps >= 2) {
        this.actions?.showToast('开发者选项已经打开');
        this.devTaps = 0;
      }
      return;
    }
    if (this.devTaps >= DEV_TAPS) {
      this.devTaps = 0;
      this.actions?.unlockDevMode();
    } else if (this.devTaps >= 4) {
      this.actions?.showToast(`再点 ${DEV_TAPS - this.devTaps} 次打开开发者选项`);
    }
  }

  private themeName(): string {
    const t: ThemeInfo | undefined = this.model.themes.find((x: ThemeInfo) => x.id === this.model.themeId);
    return t !== undefined && t.name.length > 0 ? t.name : '默认';
  }

  private paperName(): string {
    const p: PaperInfo | undefined = this.model.papers.find((x: PaperInfo) => x.id === this.model.paperId);
    return p !== undefined && p.name.length > 0 ? p.name : '空白';
  }

  @Builder
  themeMenu() {
    Menu() {
      ForEach(this.model.themes, (t: ThemeInfo) => {
        MenuItem({ content: t.name })
          .selected(t.id === this.model.themeId)
          .selectIcon(true)
          .onClick(() => this.actions?.setTheme(t.id))
      }, (t: ThemeInfo) => t.id)
    }
  }

  @Builder
  paperMenu() {
    Menu() {
      ForEach(this.model.papers, (p: PaperInfo) => {
        MenuItem({ content: p.name })
          .selected(p.id === this.model.paperId)
          .selectIcon(true)
          .onClick(() => this.actions?.setPaper(p.id))
      }, (p: PaperInfo) => p.id)
    }
  }

  private setLayout(v: string): void {
    const o: LayoutOverride = Number(v) as LayoutOverride;
    this.model.layoutOverride = o;
    this.model.layout = Breakpoint.mode(this.model.widthVp, o);
  }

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
    // 07 R8 / 2.5：显示中文名（不露 default-fresh 这类内部 id），在这里直接选
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.paintpalette')),
        primaryText: '导图主题',
        secondaryText: '新建和打开的导图用这套配色'
      } as ContentItem),
      operateItem: ({ text: this.themeName(), arrow: { value: $r('sys.symbol.chevron_right') } } as OperateItem)
    })
      .bindMenu(this.themeMenu())
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.doc_text')),
        primaryText: '手写纸张',
        secondaryText: '新建手写笔记默认用的纸'
      } as ContentItem),
      operateItem: ({ text: this.paperName(), arrow: { value: $r('sys.symbol.chevron_right') } } as OperateItem)
    })
      .bindMenu(this.paperMenu())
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
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.doc_text')),
        primaryText: '版本',
        secondaryText: this.version.length > 0 ? this.version : '—'
      } as ContentItem)
    })
      .accessibilityText(`版本 ${this.version}`)
      .onClick(() => this.tapVersion())
  }

  /** 开发者（连点版本号 7 次后出现）：调试用的东西都在这里，正式界面不出现（07 R7） */
  @Builder
  devRows() {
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
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.square_and_pencil')),
        primaryText: '组件陈列',
        secondaryText: '设计规范里的控件与样式'
      } as ContentItem),
      operateItem: ({ arrow: { value: $r('sys.symbol.chevron_right'), action: () => this.actions?.openGallery() } } as OperateItem)
    })
      .onClick(() => this.actions?.openGallery())
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.rectangle_split_1x2')),
        primaryText: '布局',
        secondaryText: '强制按手机 / 平板 / 电脑布局显示'
      } as ContentItem),
      operateItem: ({
        text: labelOf(LAYOUTS, `${this.model.layoutOverride}`), arrow: { value: $r('sys.symbol.chevron_right') }
      } as OperateItem)
    })
      .bindMenu(this.choiceMenu(LAYOUTS, `${this.model.layoutOverride}`, (v: string) => this.setLayout(v)))
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.arrow_clockwise')),
        primaryText: '重新读取笔记',
        secondaryText: '从存储重新列出全部笔记'
      } as ContentItem)
    })
      .onClick(() => {
        this.actions?.reloadNotes();
        this.actions?.showToast('已重新读取');
      })
    ComposeListItem({
      contentItem: ({
        iconStyle: IconType.SYSTEM_ICON,
        symbolStyle: new SymbolGlyphModifier($r('sys.symbol.stylus_and_scribble')),
        primaryText: '手写后端',
        secondaryText: '默认系统 Pen Kit；自研引擎仅作对照实验'
      } as ContentItem),
      operateItem: ({
        text: this.model.inkBackend === 'penkit' ? 'Pen Kit' : '自研引擎', arrow: { value: $r('sys.symbol.chevron_right') }
      } as OperateItem)
    })
      .onClick(() => {
        this.model.inkBackend = this.model.inkBackend === 'penkit' ? 'engine' : 'penkit';
      })
  }

  /** 一组 ComposeListItem 的白底圆角卡（which：0 手写笔 / 1 编辑器 / 2 外观 / 3 关于 / 4 开发者） */
  @Builder
  card(which: number) {
    Column() {
      if (which === 0) {
        this.penRows()
      } else if (which === 1) {
        this.editorRows()
      } else if (which === 2) {
        this.appearanceRows()
      } else if (which === 3) {
        this.aboutRows()
      } else {
        this.devRows()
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
        .padding({ bottom: this.model.devMode ? 0 : 32 })
      }
      if (this.model.devMode) {
        ListItem() {
          Column() {
            this.section('开发者', 4)
          }
          .width('100%')
          .padding({ bottom: 32 })
        }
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
