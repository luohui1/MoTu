/*
 * GalleryPage：设计系统控件陈列（对照 设计/style-guide.html 第 1–4 节）。
 * 入口：首页"⋯ → 控件陈列"，或 Previewer 直接打开本文件。
 * 依据：
 *   @Preview：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-previewer-arkts
 *   深浅色 setColorMode：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-inner-application-applicationcontext
 */
import { common, ConfigurationConstant } from '@kit.AbilityKit';
import { BarEdge, FloatingBar } from '../design/FloatingBar';
import { ButtonKind, ButtonSize, IconButton, MButton } from '../design/Buttons';
import { Chip } from '../design/Chip';
import { BubbleAction, ContextBubble } from '../design/ContextBubble';
import { ExcerptCardMock, MapNodeMock, OutlineRowMock } from '../design/ContentMocks';
import { GlassInput } from '../design/GlassInput';
import { GlassPanel } from '../design/GlassPanel';
import { MotuIcon } from '../design/MotuIcon';
import { ICON_PATHS } from '../design/IconData';
import { defaultPenSlots, PenDock, PenSlot } from '../design/PenDock';
import { SegmentedControl } from '../design/SegmentedControl';
import { Colors, GlassLevel, GlassSwitch, Radius, Semantic, SemanticColors, Space, TypeScale } from '../design/Tokens';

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

const BASE_SWATCHES: Swatch[] = [
  new Swatch('bg.canvas', Colors.bgCanvas, '#F4F6FA', true),
  new Swatch('bg.content', Colors.bgContent, '#FFFFFF', true),
  new Swatch('bg.map', Colors.bgMap, '#F7F8FB', true),
  new Swatch('text.primary', Colors.textPrimary, '#0F172A', false),
  new Swatch('text.secondary', Colors.textSecondary, '#475569', false),
  new Swatch('text.tertiary', Colors.textTertiary, '#94A3B8', false),
  new Swatch('line.subtle', Colors.lineSubtle, '#E2E8F0', true),
  new Swatch('accent', Colors.accent, '#2F80ED', false),
  new Swatch('accent.soft', Colors.accentSoft, '#E8F1FD', true),
  new Swatch('accent.ink', Colors.accentInk, '#1B5FC1', false)
];

const SEMANTICS: Semantic[] = [
  Semantic.Rose, Semantic.Amber, Semantic.Lemon, Semantic.Mint, Semantic.Teal, Semantic.Sky, Semantic.Violet, Semantic.Pink
];

const SEMANTIC_NAMES: string[] = ['红 Rose', '橙 Amber', '黄 Lemon', '绿 Mint', '青 Teal', '蓝 Sky', '紫 Violet', '粉 Pink'];

const TYPE_ROWS: TypeRow[] = [
  new TypeRow('display', TypeScale.tablet.display, 600, '墨图 MoTu'),
  new TypeRow('title', TypeScale.tablet.title, 600, '第三章 民事法律行为'),
  new TypeRow('heading', TypeScale.tablet.heading, 600, '意思表示的生效时间'),
  new TypeRow('body', TypeScale.tablet.body, 400, '以对话方式作出的意思表示，相对人知道其内容时生效。'),
  new TypeRow('body.note', TypeScale.tablet.bodyNote, 400, '我的理解：把"求面积"变成"求原函数再相减"。'),
  new TypeRow('caption', TypeScale.tablet.caption, 400, '民法典 · p.142'),
  new TypeRow('micro', TypeScale.tablet.micro, 500, '待整理 3')
];

@Entry
@Preview({ title: 'MatePad 横屏', deviceType: 'tablet' })
@Component
struct GalleryPage {
  @StorageLink(GlassSwitch.KEY_BLUR) blurEnabled: boolean = true;
  @State dark: boolean = false;
  @State segIndex: number = 1;
  @State fbarTool: number = 0;
  @State penTool: number = 0;
  @State penColor: string = '#2C2F36';
  @State penSlots: PenSlot[] = defaultPenSlots();
  @State writing: boolean = false;
  @State inputText: string = '';
  private bubbleActions: BubbleAction[] = [
    new BubbleAction('excerpt', 'file-text', '摘录'),
    new BubbleAction('toNode', 'git-fork', '摘录到当前节点'),
    new BubbleAction('outline', 'layout-list', '加入大纲'),
    new BubbleAction('ai', 'sparkles', 'AI 解释')
  ];
  private fbarIcons: string[] = ['pen-line', 'highlighter', 'square', 'spline', 'layout-list', 'type', 'rotate-ccw'];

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
      Text(title).fontSize(20).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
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

  /** style-guide .card：白底、1px 线、圆角 14、内边距 16 */
  @Styles
  cardStyle() {
    .padding(16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .flexGrow(1)
    .flexBasis(320)
    .constraintSize({ minWidth: 280 })
    .margin({ right: 16, bottom: 16 })
  }

  // ---------- 1. 颜色 ----------
  @Builder
  colors() {
    this.subTitle('基础与强调')
    Flex({ wrap: FlexWrap.Wrap }) {
      ForEach(BASE_SWATCHES, (s: Swatch) => {
        Column() {
          Blank()
          Text(s.name).fontSize(11).fontColor(s.darkText ? Colors.textPrimary : Color.White)
          Text(s.hex).fontSize(11).opacity(0.85).fontColor(s.darkText ? Colors.textPrimary : Color.White)
        }
        .alignItems(HorizontalAlign.Start)
        .width(120)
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

  // ---------- 2. 玻璃 ----------
  @Builder
  glassDemo() {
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

      Row({ space: 16 }) {
        GlassPanel({ level: GlassLevel.L1, radius: Radius.lg }) {
          Column({ space: 4 }) {
            Text('L1 固定面板').fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
            Text('fill.strong · 模糊 12').fontSize(12).fontColor(Colors.textSecondary)
          }
          .padding(16)
          .alignItems(HorizontalAlign.Start)
          .width(180)
        }
        GlassPanel({ level: GlassLevel.L2, radius: Radius.lg }) {
          Column({ space: 4 }) {
            Text('L2 浮动控件').fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
            Text('fill · 模糊 24 · 饱和 1.4').fontSize(12).fontColor(Colors.textSecondary)
          }
          .padding(16)
          .alignItems(HorizontalAlign.Start)
          .width(180)
        }
        GlassPanel({ level: GlassLevel.L3, radius: Radius.md }) {
          Column({ space: 4 }) {
            Text('L3 弹出层').fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
            Text('fill.strong · 模糊 28 · 深投影').fontSize(12).fontColor(Colors.textSecondary)
          }
          .padding(16)
          .alignItems(HorizontalAlign.Start)
          .width(180)
        }
        GlassPanel({ level: GlassLevel.L2, radius: Radius.lg, degrade: true }) {
          Column({ space: 4 }) {
            Text('降级（书写中）').fontSize(14).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
            Text('无模糊 · 半透明纯色').fontSize(12).fontColor(Colors.textSecondary)
          }
          .padding(16)
          .alignItems(HorizontalAlign.Start)
          .width(180)
        }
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

  /** 两种玻璃实现并排（真机上看模糊是否真的生效） */
  @Builder
  materialCompare() {
    Stack({ alignContent: Alignment.TopStart }) {
      Row({ space: 10 }) {
        Column().width(90).height(90).borderRadius(18).backgroundColor(Colors.accent)
        Column().width(70).height(90).borderRadius(18).backgroundColor($r('app.color.rose'))
        Column().width(110).height(90).borderRadius(18).backgroundColor($r('app.color.mint'))
        Column().width(80).height(90).borderRadius(18).backgroundColor($r('app.color.lemon'))
        Column().width(90).height(90).borderRadius(18).backgroundColor($r('app.color.violet'))
      }
      .padding(20)
      Row({ space: 16 }) {
        GlassPanel({ level: GlassLevel.L2, radius: Radius.lg, material: 'blurStyle' }) {
          Text('系统材质 backgroundBlurStyle').fontSize(13).fontColor(Colors.textPrimary).padding(16).width(220)
        }
        GlassPanel({ level: GlassLevel.L2, radius: Radius.lg, material: 'effect' }) {
          Text('backgroundEffect 24/1.4').fontSize(13).fontColor(Colors.textPrimary).padding(16).width(220)
        }
      }
      .margin({ top: 50, left: 40 })
    }
    .width('100%')
    .height(150)
    .borderRadius(Radius.lg)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.lg })
    .clip(true)
    .margin({ top: 12 })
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
    .padding(16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
  }

  // ---------- 3. 字体 ----------
  @Builder
  typeScale() {
    Column() {
      ForEach(TYPE_ROWS, (r: TypeRow) => {
        Row({ space: 16 }) {
          Text(`${r.token} · ${r.size} / ${r.weight}`)
            .fontSize(11)
            .fontColor(Colors.textTertiary)
            .width(140)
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
    .padding(16)
    .borderRadius(Radius.md)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
  }

  // ---------- 4. 组件 ----------
  @Builder
  basicControls() {
    this.subTitle('按钮')
    Row({ space: 8 }) {
      MButton({ label: '摘录到导图', kind: ButtonKind.Primary })
      MButton({ label: '取消', kind: ButtonKind.Secondary })
      MButton({ label: '查看原文', kind: ButtonKind.Text })
      IconButton({ icon: 'ellipsis', glassy: true, visualSize: 34 })
    }
    Row({ space: 8 }) {
      MButton({ label: '新建思维导图', kind: ButtonKind.Primary, btnSize: ButtonSize.Large, icon: 'plus' })
      MButton({ label: '导入 PDF', kind: ButtonKind.Secondary, btnSize: ButtonSize.Large, icon: 'book-open' })
    }
    .margin({ top: 10 })
    this.subTitle('分段控件')
    SegmentedControl({
      items: ['文档', '导图', '大纲', '卡片墙'],
      selected: this.segIndex,
      onChange: (i: number) => {
        this.segIndex = i;
      }
    })
    this.subTitle('输入框')
    GlassInput({
      placeholder: '搜索卡片、笔记、原文…',
      icon: 'search',
      onChange: (v: string) => {
        this.inputText = v;
      }
    })
      .width('100%')
    this.subTitle('标签')
    Row({ space: 6 }) {
      Chip({ label: '重点', semantic: Semantic.Rose })
      Chip({ label: '定义', semantic: Semantic.Sky })
      Chip({ label: '已掌握', semantic: Semantic.Mint })
      Chip({ label: '易错', semantic: Semantic.Violet })
      Chip({ label: '+ 标签', semantic: Semantic.Accent })
    }
  }

  @Builder
  floatingControls() {
    this.subTitle('浮动工具栏 L2')
    FloatingBar({ writing: this.writing }) {
      ForEach(this.fbarIcons, (icon: string, index: number) => {
        IconButton({
          icon: icon,
          selected: this.fbarTool === index,
          onTap: () => {
            this.fbarTool = index;
          }
        })
      }, (icon: string) => icon)
    }
    this.subTitle('笔刷盘 PenDock')
    PenDock({
      slots: this.penSlots,
      selectedTool: this.penTool,
      selectedColor: this.penColor,
      writing: this.writing,
      onSelectTool: (t: number) => {
        this.penTool = t;
      },
      onSelectColor: (c: string) => {
        this.penColor = c;
      }
    })
    Row({ space: 8 }) {
      Text('模拟书写中（工具栏淡出到 0.35）').fontSize(12).fontColor(Colors.textTertiary)
      Toggle({ type: ToggleType.Switch, isOn: this.writing })
        .selectedColor(Colors.accent)
        .onChange((on: boolean) => {
          this.writing = on;
        })
    }
    .margin({ top: 12 })
    this.subTitle('选区气泡 L3')
    ContextBubble({ actions: this.bubbleActions, activeId: 'excerpt' })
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
      // style-guide body 背景：两团极淡的径向光
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(Colors.bgCanvas)
      Column()
        .width(900)
        .height(500)
        .position({ x: -200, y: -150 })
        .radialGradient({ center: ['50%', '50%'], radius: 450, colors: [['#2E4CA1FF', 0], ['#004CA1FF', 1]] })
      Column()
        .width(700)
        .height(400)
        .position({ x: '70%', y: -100 })
        .radialGradient({ center: ['50%', '50%'], radius: 350, colors: [['#1F2DB47C', 0], ['#002DB47C', 1]] })

      Scroll() {
        Column() {
          Row({ space: 12 }) {
            IconButton({
              icon: 'chevron-left',
              onTap: () => {
                this.getUIContext().getRouter().back();
              }
            })
            Column({ space: 4 }) {
              Text('墨图 设计样稿').fontSize(28).fontWeight(FontWeight.Medium).fontColor(Colors.textPrimary)
              Text('清新液态玻璃 · ArkUI 落地对照 style-guide.html').fontSize(14).fontColor(Colors.textSecondary)
            }
            .alignItems(HorizontalAlign.Start)
            Blank()
            Text('模糊').fontSize(13).fontColor(Colors.textSecondary)
            Toggle({ type: ToggleType.Switch, isOn: this.blurEnabled })
              .selectedColor(Colors.accent)
              .onChange((on: boolean) => {
                this.blurEnabled = on;
              })
            MButton({
              label: this.dark ? '浅色' : '深色',
              kind: ButtonKind.Secondary,
              icon: 'sparkles',
              onTap: () => this.toggleDark()
            })
          }
          .width('100%')

          this.sectionTitle('1. 颜色', 'COLOR TOKENS')
          this.colors()
          this.sectionTitle('2. 玻璃材质', 'LIQUID GLASS')
          this.glassDemo()
          this.materialCompare()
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
              this.floatingControls()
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
          Row({ space: 8 }) {
            MotuIcon({ name: 'sparkles', iconSize: 16, color: Colors.textTertiary })
            Text('图标：Lucide（ISC），1.5px 描边，24 网格').fontSize(12).fontColor(Colors.textTertiary)
          }
          .margin({ top: 24, bottom: 80 })
        }
        .alignItems(HorizontalAlign.Start)
        .padding({ left: 16, right: 16, top: 64 })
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
