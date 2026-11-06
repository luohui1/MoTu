/*
 * GalleryPage：设计系统控件陈列（对照 设计/style-guide.html 第 1–4 节；自写组件已换成系统 / 高级组件）。
 * 入口：首页"⋯ → 控件陈列"，或 Previewer 直接打开本文件。右上角"深色"按钮切换深浅色，E2 深色核对用。
 * 依据：
 *   @Preview：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-previewer-arkts
 *   深浅色 setColorMode：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-inner-application-applicationcontext
 *   本机 SDK：@ohos.arkui.advanced.SegmentButton.d.ets、@ohos.arkui.advanced.Chip.d.ets，
 *   ets/component/common.d.ts（bindPopup CustomPopupOptions、backgroundBlurStyle）
 */
import { common, ConfigurationConstant } from '@kit.AbilityKit';
import { Chip, ChipSize, SegmentButton, SegmentButtonOptions } from '@kit.ArkUI';
import { ButtonKind, ButtonSize, IconButton, MButton } from '../design/Buttons';
import { ExcerptCardMock, MapNodeMock, OutlineRowMock } from '../design/ContentMocks';
import { MotuIcon } from '../design/MotuIcon';
import { ICON_PATHS } from '../design/IconData';
import { EmptyState } from '../design/EmptyState';
import { Colors, Dims, Motion, Radius, Semantic, SemanticColors, Space, TypeScale } from '../design/Tokens';

class Swatch {
  name: string;
  color: Resource;
  hex: string;
  darkText: boolean;

  constructor(name: string, color: Resource, hex: string, darkText: boolean) {
    this.name = name;
    this.color = color;
    this.hex = hex;
    this.darkText = darkText;
  }
}

class TypeRow {
  token: string;
  size: number;
  weight: number;
  sample: string;

  constructor(token: string, size: number, weight: number, sample: string) {
    this.token = token;
    this.size = size;
    this.weight = weight;
    this.sample = sample;
  }
}

class TagDef {
  label: string;
  semantic: Semantic;

  constructor(label: string, semantic: Semantic) {
    this.label = label;
    this.semantic = semantic;
  }
}

const BASE_SWATCHES: Swatch[] = [
  new Swatch('bg.canvas', Colors.bgCanvas, '#F4F6FA / #121418', true),
  new Swatch('bg.content', Colors.bgContent, '#FFFFFF / #1C1F26', true),
  new Swatch('bg.map', Colors.bgMap, '#F7F8FB / #16191F', true),
  new Swatch('text.primary', Colors.textPrimary, '#0F172A / #E6EAF2', false),
  new Swatch('text.secondary', Colors.textSecondary, '#475569 / #A3ADC2', false),
  new Swatch('text.tertiary', Colors.textTertiary, '#94A3B8 / #6B7488', false),
  new Swatch('line.subtle', Colors.lineSubtle, '#E2E8F0 / #2A2F3A', true),
  new Swatch('accent', Colors.accent, '#2F80ED / #5AA2FF', false),
  new Swatch('accent.soft', Colors.accentSoft, '#E8F1FD / 18%', true),
  new Swatch('accent.ink', Colors.accentInk, '#1B5FC1 / #DCEBFF', false)
];

const SEMANTICS: Semantic[] = [
  Semantic.Rose, Semantic.Amber, Semantic.Lemon, Semantic.Mint, Semantic.Teal, Semantic.Sky, Semantic.Violet, Semantic.Pink
];

const SEMANTIC_NAMES: string[] = ['红 Rose', '橙 Amber', '黄 Lemon', '绿 Mint', '青 Teal', '蓝 Sky', '紫 Violet', '粉 Pink'];

const TYPE_ROWS: TypeRow[] = [
  new TypeRow('display', TypeScale.tablet.display, 600, '墨图 MoTu'),
  new TypeRow('title · ui 20', TypeScale.uiTitle, 600, '第三章 民事法律行为'),
  new TypeRow('heading', TypeScale.tablet.heading, 600, '意思表示的生效时间'),
  new TypeRow('body · ui 16', TypeScale.uiBody, 400, '以对话方式作出的意思表示，相对人知道其内容时生效。'),
  new TypeRow('body.note', TypeScale.tablet.bodyNote, 400, '我的理解：把"求面积"变成"求原函数再相减"。'),
  new TypeRow('caption · ui 13', TypeScale.uiCaption, 400, '民法典 · p.142'),
  new TypeRow('micro', TypeScale.tablet.micro, 500, '待整理 3')
];

const TAGS: TagDef[] = [
  new TagDef('重点', Semantic.Rose),
  new TagDef('定义', Semantic.Sky),
  new TagDef('已掌握', Semantic.Mint),
  new TagDef('易错', Semantic.Violet),
  new TagDef('+ 标签', Semantic.Accent)
];

@Entry
@Preview({ title: 'MatePad 横屏', deviceType: 'tablet' })
@Component
struct GalleryPage {
  @State dark: boolean = false;
  @State segIdx: number[] = [1];
  @State segOptions: SegmentButtonOptions = SegmentButtonOptions.capsule({
    buttons: [{ text: '文档' }, { text: '导图' }, { text: '大纲' }, { text: '卡片墙' }],
    multiply: false,
    selectedFontColor: Colors.textPrimary,
    selectedBackgroundColor: Colors.bgContent,
    backgroundColor: Colors.bgCanvas
  });
  @State inputText: string = '';
  @State bubbleShow: boolean = false;
  @State bubbleActive: string = 'excerpt';
  @State activeTag: string = '重点';
  private bubbleIcons: string[] = ['file-text', 'git-fork', 'layout-list', 'sparkles'];
  private bubbleIds: string[] = ['excerpt', 'toNode', 'outline', 'ai'];

  private toggleDark(): void {
    this.dark = !this.dark;
    const ctx: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext;
    try {
      ctx.getApplicationContext().setColorMode(this.dark ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK :
      ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT);
    } catch (e) {
      this.dark = !this.dark;
    }
  }

  @Builder
  sectionTitle(title: string, sub: string) {
    Row({ space: 10 }) {
      Text(title).fontSize(TypeScale.uiTitle).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
      Text(sub).fontSize(12).fontWeight(FontWeight.Medium).fontColor(Colors.textTertiary).letterSpacing(0.5)
    }
    .margin({ top: Space.s48, bottom: Space.s16 })
    .alignSelf(ItemAlign.Start)
  }

  @Builder
  subTitle(title: string) {
    Text(title)
      .fontSize(14)
      .fontWeight(FontWeight.Medium)
      .fontColor(Colors.textSecondary)
      .margin({ top: Space.s20, bottom: 10 })
      .alignSelf(ItemAlign.Start)
  }

  /** 卡片：白底、1px 线、圆角 14、内边距 16（调研：描边 + 极弱阴影） */
  @Styles
  cardStyle() {
    .padding(Space.s16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .flexGrow(1)
    .flexBasis(320)
    .constraintSize({ minWidth: 280 })
    .margin({ right: Space.s16, bottom: Space.s16 })
  }

  // ---------- 1. 颜色 ----------
  @Builder
  colors() {
    this.subTitle('基础与强调（浅 / 深）')
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(BASE_SWATCHES, (s: Swatch) => {
        Column() {
          Blank()
          Text(s.name).fontSize(11).fontColor(s.darkText ? Colors.textPrimary : Color.White)
          Text(s.hex).fontSize(10).opacity(0.85).fontColor(s.darkText ? Colors.textPrimary : Color.White)
        }
        .alignItems(HorizontalAlign.Start)
        .width(132)
        .height(84)
        .padding(10)
        .borderRadius(12)
        .backgroundColor(s.color)
        .border({ width: 1, color: '#0F000000', radius: 12 })
        .margin({ right: 10, bottom: 10 })
      }, (s: Swatch) => s.name)
    }
    this.subTitle('语义色（高亮 / 标签 / 导图分支共用）')
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(SEMANTICS, (sem: Semantic, index: number) => {
        Column({ space: 6 }) {
          Column().width('100%').height(44).borderRadius(10).backgroundColor(SemanticColors.main(sem))
          Column().width('100%').height(24).borderRadius(8).backgroundColor(SemanticColors.soft(sem))
          Text(SEMANTIC_NAMES[index]).fontSize(11).fontColor(Colors.textSecondary)
        }
        .width(120)
        .margin({ right: 10, bottom: 10 })
      }, (sem: Semantic): string => sem.toString())
    }
  }

  // ---------- 2. 浮层材质（系统 backgroundBlurStyle 三档） ----------
  @Builder
  blurCard(title: string, sub: string, style: BlurStyle) {
    Column({ space: 4 }) {
      Text(title).fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
      Text(sub).fontSize(12).fontColor(Colors.textSecondary)
    }
    .padding(Space.s16)
    .alignItems(HorizontalAlign.Start)
    .width(180)
    .borderRadius(Radius.lg)
    .backgroundBlurStyle(style, { colorMode: ThemeColorMode.SYSTEM, adaptiveColor: AdaptiveColor.DEFAULT })
    .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.lg })
    .shadow(ShadowStyle.OUTER_DEFAULT_SM)
  }

  @Builder
  blurDemo() {
    Stack({ alignContent: Alignment.TopStart }) {
      // 背景：模拟"内容"（彩色块 + 文字），用来看模糊效果
      Column({ space: 8 }) {
        Row({ space: 8 }) {
          Column().width(120).height(80).borderRadius(16).backgroundColor(Colors.accent)
          Column().width(90).height(80).borderRadius(16).backgroundColor($r('app.color.mint'))
          Column().width(140).height(80).borderRadius(16).backgroundColor($r('app.color.rose'))
          Column().width(100).height(80).borderRadius(16).backgroundColor($r('app.color.lemon'))
        }
        Text('第一百三十七条　以对话方式作出的意思表示，相对人知道其内容时生效。以非对话方式作出的意思表示，到达相对人时生效。')
          .fontSize(15)
          .fontColor(Colors.textPrimary)
          .lineHeight(26)
      }
      .padding(20)
      .alignItems(HorizontalAlign.Start)

      Row({ space: Space.s16 }) {
        this.blurCard('固定面板', 'COMPONENT_THICK · 侧栏 / 顶栏', BlurStyle.COMPONENT_THICK)
        this.blurCard('浮动控件', 'COMPONENT_REGULAR · 笔栏 / 底栏', BlurStyle.COMPONENT_REGULAR)
        this.blurCard('弹出层', 'COMPONENT_ULTRA_THICK · 气泡 / 菜单', BlurStyle.COMPONENT_ULTRA_THICK)
        Column({ space: 4 }) {
          Text('半模态 / 对话框').fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
          Text('不透明 bg.content（bindSheet）').fontSize(12).fontColor(Colors.textSecondary)
        }
        .padding(Space.s16)
        .alignItems(HorizontalAlign.Start)
        .width(180)
        .borderRadius(Radius.lg)
        .backgroundColor(Colors.bgContent)
        .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.lg })
        .shadow(ShadowStyle.OUTER_DEFAULT_SM)
      }
      .margin({ top: 56, left: 40 })
    }
    .width('100%')
    .height(220)
    .borderRadius(Radius.lg)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.lg })
    .clip(true)
  }

  /** 图标墙：素材/图标 的前 120 个（15 × 8），核对 Path 描边渲染（1.5、圆头圆角） */
  @Builder
  iconWall() {
    Grid() {
      ForEach(Object.keys(ICON_PATHS).slice(0, 120), (name: string) => {
        GridItem() {
          Column({ space: 4 }) {
            MotuIcon({ name: name, iconSize: 24, color: Colors.textPrimary })
            Text(name)
              .fontSize(8)
              .fontColor(Colors.textTertiary)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
          .width('100%')
          .alignItems(HorizontalAlign.Center)
        }
      }, (name: string) => name)
    }
    .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr')
    .rowsGap(12)
    .columnsGap(4)
    .width('100%')
    .height(8 * 52)
    .padding(Space.s16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
  }

  // ---------- 3. 字体 ----------
  @Builder
  typeScale() {
    Column() {
      ForEach(TYPE_ROWS, (r: TypeRow) => {
        Row({ space: Space.s16 }) {
          Text(`${r.token} · ${r.size} / ${r.weight}`)
            .fontSize(11)
            .fontColor(Colors.textTertiary)
            .width(150)
          Text(r.sample)
            .fontSize(r.size)
            .fontWeight(r.weight)
            .fontColor(Colors.textPrimary)
            .layoutWeight(1)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('100%')
        .padding({ top: 6, bottom: 6 })
        .border({ width: { bottom: 1 }, color: Colors.lineSubtle, style: BorderStyle.Dashed })
      }, (r: TypeRow) => r.token)
    }
    .padding(Space.s16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
  }

  // ---------- 4. 组件 ----------
  @Builder
  basicControls() {
    this.subTitle('按钮')
    Row({ space: Space.s8 }) {
      MButton({ label: '摘录到导图', kind: ButtonKind.Primary })
      MButton({ label: '取消', kind: ButtonKind.Secondary })
      MButton({ label: '查看原文', kind: ButtonKind.Text })
      IconButton({ icon: 'ellipsis', glassy: true, visualSize: 34 })
    }
    Row({ space: Space.s8 }) {
      MButton({ label: '新建思维导图', kind: ButtonKind.Primary, btnSize: ButtonSize.Large, icon: 'plus' })
      MButton({ label: '导入 PDF', kind: ButtonKind.Secondary, btnSize: ButtonSize.Large, icon: 'book-open' })
    }
    .margin({ top: 10 })
    this.subTitle('分段控件（高级组件 SegmentButton）')
    SegmentButton({ options: this.segOptions, selectedIndexes: $segIdx })
      .width(320)
    this.subTitle('搜索框 / 输入框（系统 Search / TextInput）')
    Search({ placeholder: '搜索卡片、笔记、原文…' })
      .width('100%')
      .height(40)
      .placeholderColor(Colors.textTertiary)
    TextInput({ placeholder: '标题', text: this.inputText })
      .width('100%')
      .height(Dims.hitTouch)
      .fontSize(TypeScale.uiBody)
      .fontColor(Colors.textPrimary)
      .placeholderColor(Colors.textTertiary)
      .caretColor(Colors.accent)
      .borderRadius(Radius.sm)
      .backgroundColor(Colors.bgCanvas)
      .margin({ top: Space.s8 })
      .onChange((v: string) => {
        this.inputText = v;
      })
    this.subTitle('标签（高级组件 Chip，柔和底 + 语义色字）')
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(TAGS, (t: TagDef) => {
        Column() {
          Chip({
            label: {
              text: t.label,
              fontColor: SemanticColors.main(t.semantic),
              activatedFontColor: Colors.onAccent
            },
            backgroundColor: SemanticColors.soft(t.semantic),
            activatedBackgroundColor: SemanticColors.main(t.semantic),
            activated: this.activeTag === t.label,
            size: ChipSize.SMALL,
            onClicked: () => {
              this.activeTag = t.label;
            }
          })
        }
        .margin({ right: 6, bottom: 6 })
      }, (t: TagDef) => t.label)
    }
  }

  /** 选区气泡：系统 bindPopup 自定义内容（弹出层材质 COMPONENT_ULTRA_THICK，箭头指向目标） */
  @Builder
  bubble() {
    Row({ space: 2 }) {
      ForEach(['#EAC54F', '#3B82F6', '#F0586A'], (c: string) => {
        Stack() {
          Circle().width(14).height(14).fill(c)
        }
        .width(36)
        .height(36)
        .onClick(() => {
          this.bubbleShow = false;
        })
      }, (c: string) => c)
      Column()
        .width(1)
        .height(20)
        .backgroundColor(Colors.lineSubtle)
        .margin({ left: 4, right: 4 })
      ForEach(this.bubbleIcons, (icon: string, index: number) => {
        IconButton({
          icon: icon,
          selected: this.bubbleIds[index] === this.bubbleActive,
          visualSize: 36,
          onTap: () => {
            this.bubbleActive = this.bubbleIds[index];
          }
        })
      }, (icon: string) => icon)
      IconButton({ icon: 'ellipsis', visualSize: 36 })
    }
    .padding(6)
  }

  @Builder
  overlayControls() {
    this.subTitle('选区气泡（bindPopup 自定义内容；富文本页用 SelectionMenu）')
    MButton({
      label: '弹出气泡',
      kind: ButtonKind.Secondary,
      onTap: () => {
        this.bubbleShow = !this.bubbleShow;
      }
    })
      .bindPopup(this.bubbleShow, {
        builder: this.bubble(),
        placement: Placement.Top,
        enableArrow: true,
        radius: Radius.md,
        backgroundBlurStyle: BlurStyle.COMPONENT_ULTRA_THICK,
        shadow: ShadowStyle.OUTER_DEFAULT_MD,
        transition: TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
          .animation({ duration: Motion.baseMs, curve: Motion.base() }),
        onStateChange: (e) => {
          if (!e.isVisible) {
            this.bubbleShow = false;
          }
        }
      })
    this.subTitle('空状态插画（素材/图片/空状态，深浅各一版）')
    Column() {
      EmptyState({ kind: 'notes', text: '这里还没有笔记', hint: '点右下角 + 新建', compact: true })
    }
    .width('100%')
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgCanvas)
    this.subTitle('浮动工具栏 / 笔刷盘')
    Text('已下线：手写页用 Pen Kit 自带工具栏，导图 / 画布页用 design/InkToolbar.ets（可吸附四边）')
      .fontSize(13)
      .fontColor(Colors.textTertiary)
  }

  @Builder
  contentMocks() {
    this.subTitle('导图节点（样式参考，实际由引擎绘制）')
    Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center }) {
      MapNodeMock({ title: '民事法律行为', root: true }).margin({ right: 10, bottom: 10 })
      MapNodeMock({ title: '意思表示', branch: Semantic.Sky, badges: ['∑', '✎'] }).margin({ right: 10, bottom: 10 })
      MapNodeMock({ title: '生效要件', branch: Semantic.Mint, selected: true }).margin({ right: 10, bottom: 10 })
      MapNodeMock({ title: '无效与可撤销', branch: Semantic.Rose, badges: ['▣'] }).margin({ right: 10, bottom: 10 })
    }
    this.subTitle('大纲行')
    Column() {
      OutlineRowMock({ title: '意思表示', marker: '▼', branch: Semantic.Sky })
      OutlineRowMock({ title: '对话 / 非对话方式', marker: '▶', depth: 1, branch: Semantic.Sky })
      OutlineRowMock({ title: '公告方式', marker: '·', depth: 1, branch: Semantic.Sky, tag: '重点' })
      OutlineRowMock({ title: '生效要件', marker: '▶', branch: Semantic.Mint })
    }
    .width('100%')
    this.subTitle('摘录卡片')
    ExcerptCardMock({
      title: '意思表示的生效时间',
      excerpt: '以对话方式作出的意思表示，相对人知道其内容时生效。以非对话方式作出的意思表示，到达相对人时生效。',
      source: '民法典 · p.142',
      color: Semantic.Lemon
    })
      .width('100%')
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.bgCanvas)

      Scroll() {
        Column() {
          Row({ space: Space.s12 }) {
            IconButton({
              icon: 'chevron-left',
              onTap: () => {
                this.getUIContext().getRouter().back();
              }
            })
            Column({ space: 4 }) {
              Text('墨图 设计样稿').fontSize(28).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
              Text('实体笔记本书架风格 · ArkUI 系统组件落地').fontSize(14).fontColor(Colors.textSecondary)
            }
            .alignItems(HorizontalAlign.Start)
            Blank()
            MButton({
              label: this.dark ? '浅色' : '深色',
              kind: ButtonKind.Secondary,
              icon: 'moon',
              onTap: () => this.toggleDark()
            })
          }
          .width('100%')

          this.sectionTitle('1. 颜色', 'COLOR TOKENS')
          this.colors()
          this.sectionTitle('2. 浮层材质', 'BLUR STYLES')
          this.blurDemo()
          this.sectionTitle('3. 字体', 'TYPOGRAPHY')
          this.typeScale()
          this.sectionTitle('图标墙', 'ICONS · 15 × 8')
          this.iconWall()
          this.sectionTitle('4. 组件', 'COMPONENTS')
          Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Start }) {
            Column() {
              this.basicControls()
            }
            .alignItems(HorizontalAlign.Start)
            .cardStyle()

            Column() {
              this.overlayControls()
            }
            .alignItems(HorizontalAlign.Start)
            .cardStyle()

            Column() {
              this.contentMocks()
            }
            .alignItems(HorizontalAlign.Start)
            .cardStyle()
          }
          .width('100%')
          Row({ space: Space.s8 }) {
            MotuIcon({ name: 'sparkles', iconSize: 16, color: Colors.textTertiary })
            Text('图标：系统 SymbolGlyph 为主，Lucide（ISC）回退').fontSize(12).fontColor(Colors.textTertiary)
          }
          .margin({ top: Space.s24, bottom: 80 })
        }
        .alignItems(HorizontalAlign.Start)
        .padding({ left: Space.s16, right: Space.s16, top: 64 })
        .constraintSize({ maxWidth: 1240 })
      }
      .width('100%')
      .height('100%')
      .align(Alignment.Top)
      .scrollBar(BarState.Auto)
    }
    .width('100%')
    .height('100%')
  }
}
