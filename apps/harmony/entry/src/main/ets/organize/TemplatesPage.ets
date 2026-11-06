/*
 * 模板中心（文档/04 2.9；06 计划 C6；2026-11-06 砍掉富文本后只剩手写 + 导图）：Tabs 两页。
 *   - 手写纸张：沙盒 motu-assets/纸张/ 的 SVG（model.papers，AssetCatalog.listPapers），"使用" = 新建手写笔记并把纸张 id
 *     存进 NoteMeta.paper（与 pen-strokes 约定）。手写页画纸张底纹要等 DevEco 6.1（API 23）的 Pen Kit 滚动接口（A2），
 *     页签上写明"纸张背景即将支持"。
 *   - 导图模板：引擎 motu_engine_list_templates()（model.templates，已按分类分组），"使用"走现有新建流程（chooseTemplate → 标题对话框）。
 * 预览：纸张直接显示 SVG；导图模板素材库还没有 preview.png，用分类色块 + 图标占位。
 * 依据：Tabs https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-tabs
 */
import { fileUri } from '@kit.CoreFileKit';
import { SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Radius } from '../design/Tokens';
import { PaperInfo, TemplateGroup, TemplateInfo } from '../engine/AssetCatalog';

/** 卡片最小宽 / 间距：每排几张按内容区宽度算 */
const CARD_MIN_W: number = 180;
const CARD_GAP: number = 16;

/** 分类 → 语义色（导图模板占位色块） */
function categoryColor(category: string): string {
  switch (category) {
    case '学习方法':
      return 'sky';
    case '阅读':
      return 'mint';
    case '科研':
    case '学术':
      return 'violet';
    case '考试':
    case '备考':
    case '法考/公考':
      return 'rose';
    case '工作':
    case '计划与复盘':
      return 'amber';
    case '语言':
      return 'teal';
    case '医学':
      return 'pink';
    case '理科':
    case '财会/CPA':
      return 'lemon';
    default:
      return 'sky';
  }
}

function uriOf(path: string): string {
  try {
    return fileUri.getUriFromPath(path);
  } catch (e) {
    return '';
  }
}

/** 一张导图模板卡：占位色块（分类色 + 图标）+ 名称 + 说明 + "使用" */
@Component
struct TemplateCard {
  @Prop name: string = '';
  @Prop description: string = '';
  @Prop category: string = '';
  @Prop cardW: number = CARD_MIN_W;
  onUse: () => void = () => {
  };

  build() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.Center }) {
        Column()
          .width('100%')
          .height('100%')
          .linearGradient({
            angle: 160,
            colors: [[namedColor(categoryColor(this.category)).soft, 0], ['#FFFFFF', 1]]
          })
        SymbolGlyph($r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath'))
          .fontSize(40)
          .fontColor([namedColor(categoryColor(this.category)).hex])
        Text(this.category)
          .fontSize(10)
          .fontColor(namedColor(categoryColor(this.category)).hex)
          .padding({ left: 8, right: 8, top: 2, bottom: 2 })
          .backgroundColor('#CCFFFFFF')
          .borderRadius(8)
          .position({ x: 8, y: 8 })
      }
      .width('100%')
      .height(Math.round(this.cardW * 0.62))
      Column({ space: 4 }) {
        Text(this.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.description)
          .fontSize(11)
          .fontColor(Colors.textTertiary)
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .lineHeight(15)
          .height(30)
        Button('使用', { type: ButtonType.Capsule, stateEffect: true })
          .height(28)
          .fontSize(12)
          .fontColor(Colors.accent)
          .backgroundColor(Colors.accentSoft)
          .margin({ top: 4 })
          .onClick(() => this.onUse())
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding({ left: 12, right: 12, top: 10, bottom: 10 })
    }
    .width(this.cardW)
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .onClick(() => this.onUse())
  }
}

/** 一张纸张卡：SVG 预览 + 名称 + "使用" */
@Component
struct PaperCard {
  @Prop paper: PaperInfo = new PaperInfo();
  @Prop cardW: number = CARD_MIN_W;
  onUse: () => void = () => {
  };

  build() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.Center }) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor(Colors.paper)
        Image(uriOf(this.paper.lightPath))
          .width('100%')
          .height('100%')
          .objectFit(ImageFit.Cover)
          .draggable(false)
      }
      .width('100%')
      .height(Math.round(this.cardW * 0.62))
      .clip(true)
      Row({ space: 8 }) {
        Text(this.paper.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Button('使用', { type: ButtonType.Capsule, stateEffect: true })
          .height(28)
          .fontSize(12)
          .fontColor(Colors.accent)
          .backgroundColor(Colors.accentSoft)
          .onClick(() => this.onUse())
      }
      .width('100%')
      .padding({ left: 12, right: 12, top: 10, bottom: 10 })
    }
    .width(this.cardW)
    .margin({ right: CARD_GAP, bottom: CARD_GAP })
    .borderRadius(Radius.md)
    .clip(true)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.md })
    .onClick(() => this.onUse())
  }
}

@Component
export struct TemplatesPage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private areaW: number = 0;
  @State private tab: number = 0;

  private cardW(): number {
    const w: number = (this.areaW > 0 ? this.areaW : 800) - 16;
    const cols: number = Math.max(2, Math.floor(w / (CARD_MIN_W + CARD_GAP)));
    return Math.floor(w / cols) - CARD_GAP;
  }

  private mapCount(): number {
    let n: number = 0;
    for (const g of this.model.templates) {
      n += g.items.length;
    }
    return n;
  }

  @Builder
  barItem(label: string, index: number) {
    Column({ space: 4 }) {
      Text(label)
        .fontSize(15)
        .fontWeight(this.tab === index ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.tab === index ? Colors.accent : Colors.textSecondary)
      Row()
        .width(24)
        .height(3)
        .borderRadius(2)
        .backgroundColor(this.tab === index ? Colors.accent : Color.Transparent)
    }
    .height(44)
    .justifyContent(FlexAlign.Center)
  }

  @Builder
  empty(text: string) {
    Column({ space: 8 }) {
      SymbolGlyph($r('sys.symbol.doc_plaintext_and_pencil'))
        .fontSize(40)
        .fontColor([Colors.textTertiary])
      Text(text)
        .fontSize(14)
        .fontColor(Colors.textTertiary)
    }
    .width('100%')
    .padding({ top: 48, bottom: 48 })
  }

  @Builder
  paperTab() {
    Scroll() {
      Column() {
        SubHeader({ primaryTitle: '手写纸张', secondaryTitle: `${this.model.papers.length} 种` })
        // A2 受限：Pen Kit 长画布跟随滚动的底纹要 API 23 的接口，本机 SDK 是 API 21（见 06 计划 A2）
        Row({ space: 8 }) {
          SymbolGlyph($r('sys.symbol.info_circle'))
            .fontSize(16)
            .fontColor([Colors.textTertiary])
          Text('纸张背景即将支持：现在“使用”会新建手写笔记并记住所选纸张，手写页底纹等 DevEco 6.1（API 23）接入后显示')
            .fontSize(12)
            .fontColor(Colors.textTertiary)
            .layoutWeight(1)
        }
        .width('100%')
        .padding({ left: 24, right: 24, bottom: 12 })
        if (this.model.papers.length === 0) {
          this.empty('沙盒里没有纸张（素材未同步？）')
        }
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.model.papers, (p: PaperInfo) => {
            PaperCard({ paper: p, cardW: this.cardW(), onUse: () => this.actions?.newInkWithPaper(p.id) })
          }, (p: PaperInfo) => p.id)
        }
        .width('100%')
        .padding({ left: 16 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding({ top: 4, bottom: 48 })
    }
    .width('100%')
    .height('100%')
    .align(Alignment.Top)
    .scrollBar(BarState.Auto)
    .edgeEffect(EdgeEffect.Spring)
  }

  @Builder
  mapTab() {
    Scroll() {
      Column() {
        if (this.model.templates.length === 0) {
          this.empty('引擎没有列出导图模板')
        }
        ForEach(this.model.templates, (g: TemplateGroup) => {
          SubHeader({ primaryTitle: g.category, secondaryTitle: `${g.items.length}` })
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(g.items, (t: TemplateInfo) => {
              TemplateCard({
                name: t.name, description: t.description, category: g.category, cardW: this.cardW(),
                onUse: () => this.actions?.chooseTemplate(t.id)
              })
            }, (t: TemplateInfo) => t.id)
          }
          .width('100%')
          .padding({ left: 16 })
        }, (g: TemplateGroup) => `${g.category}:${g.items.length}`)
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding({ top: 4, bottom: 48 })
    }
    .width('100%')
    .height('100%')
    .align(Alignment.Top)
    .scrollBar(BarState.Auto)
    .edgeEffect(EdgeEffect.Spring)
  }

  build() {
    Column() {
      Tabs({ barPosition: BarPosition.Start, index: this.tab }) {
        TabContent() {
          this.paperTab()
        }
        .tabBar(this.barItem(`手写纸张 ${this.model.papers.length}`, 0))
        TabContent() {
          this.mapTab()
        }
        .tabBar(this.barItem(`导图模板 ${this.mapCount()}`, 1))
      }
      .barMode(BarMode.Fixed)
      .barWidth(320)
      .barHeight(44)
      .onChange((i: number) => {
        this.tab = i;
      })
      .width('100%')
      .layoutWeight(1)
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
    .onAreaChange((o: Area, n: Area) => {
      this.areaW = Number(n.width);
    })
  }
}
