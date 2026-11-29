/*
 * 模板中心（2026-11 全面重设计）：
 *   - 首屏默认展示立即可用的【导图模板】，其次为【手写纸张】；
 *   - 切换器采用系统胶囊 SegmentButton，模板卡用微缩导图分支示意装饰，点击一步直达创建画布。
 */
import { fileUri } from '@kit.CoreFileKit';
import { SegmentButton, SegmentButtonOptions, SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Radius } from '../design/Tokens';
import { PaperInfo, TemplateGroup, TemplateInfo } from '../engine/AssetCatalog';

const CARD_MIN_W: number = 192;
const CARD_GAP: number = 16;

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

@Component
struct TemplateCard {
  @Prop name: string = '';
  @Prop description: string = '';
  @Prop category: string = '';
  @Prop cardW: number = CARD_MIN_W;
  onUse: () => void = () => {
  };

  private accentHex(): string {
    return namedColor(categoryColor(this.category)).hex;
  }

  build() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.TopStart }) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor(`#14${this.accentHex().substring(1)}`)

        // 微缩导图分支示意图
        Row({ space: 10 }) {
          Row() {
            Row().width(3).height(14).borderRadius(1.5).backgroundColor(this.accentHex())
            Row().width(22).height(4).borderRadius(2).backgroundColor(`#66${this.accentHex().substring(1)}`).margin({ left: 6 })
          }
          .padding({ left: 6, right: 8, top: 6, bottom: 6 })
          .borderRadius(6)
          .backgroundColor(Colors.bgContent)
          .border({ width: 0.8, color: `#44${this.accentHex().substring(1)}`, radius: 6 })

          Column({ space: 7 }) {
            Row() {
              Row().width(30).height(4).borderRadius(2).backgroundColor(`#77${this.accentHex().substring(1)}`)
            }
            .padding({ left: 8, right: 8, top: 5, bottom: 5 })
            .borderRadius(6)
            .backgroundColor(Colors.bgContent)
            .border({ width: 0.8, color: `#33${this.accentHex().substring(1)}`, radius: 6 })

            Row() {
              Row().width(24).height(4).borderRadius(2).backgroundColor(`#55${this.accentHex().substring(1)}`)
            }
            .padding({ left: 8, right: 8, top: 5, bottom: 5 })
            .borderRadius(6)
            .backgroundColor(Colors.bgContent)
            .border({ width: 0.8, color: `#33${this.accentHex().substring(1)}`, radius: 6 })
          }
          .alignItems(HorizontalAlign.Start)
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)

        Text(this.category)
          .fontSize(10)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.accentHex())
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .backgroundColor('#D9FFFFFF')
          .borderRadius(Radius.pill)
          .margin({ left: 8, top: 8 })
      }
      .width('100%')
      .height(Math.round(this.cardW * 0.56))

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
        Row() {
          Blank()
          Button('使用模板', { type: ButtonType.Capsule, stateEffect: true })
            .height(28)
            .fontSize(12)
            .fontColor(Colors.accent)
            .backgroundColor(Colors.accentSoft)
            .onClick(() => this.onUse())
        }
        .width('100%')
        .margin({ top: 4 })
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
    .shadow({ radius: 6, color: '#0C0F172A', offsetX: 0, offsetY: 2 })
    .onClick(() => this.onUse())
  }
}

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
      .height(Math.round(this.cardW * 0.56))
      .clip(true)

      Row({ space: 8 }) {
        Text(this.paper.name)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Button('新建笔记', { type: ButtonType.Capsule, stateEffect: true })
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
    .shadow({ radius: 6, color: '#0C0F172A', offsetX: 0, offsetY: 2 })
    .onClick(() => this.onUse())
  }
}

@Component
export struct TemplatesPage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private areaW: number = 0;
  @State private segIdx: number[] = [0];
  @State private segOptions: SegmentButtonOptions = SegmentButtonOptions.capsule({
    buttons: [{ text: '导图模板' }, { text: '手写纸张' }],
    multiply: false,
    fontSize: 13,
    selectedFontSize: 13,
    selectedFontWeight: FontWeight.Medium,
    selectedFontColor: Colors.textPrimary,
    selectedBackgroundColor: Colors.bgContent,
    backgroundColor: Colors.lineSubtle
  });

  private isPaperTab(): boolean {
    return this.segIdx.length > 0 && this.segIdx[0] === 1;
  }

  private cardW(): number {
    const w: number = (this.areaW > 0 ? this.areaW : 800) - 24;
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
  mapTab() {
    Scroll() {
      Column() {
        SubHeader({ primaryTitle: '导图模板', secondaryTitle: `${this.mapCount()} 套` })
        if (this.model.templates.length === 0) {
          this.empty('引擎没有列出导图模板')
        }
        ForEach(this.model.templates, (g: TemplateGroup) => {
          SubHeader({ primaryTitle: g.category, secondaryTitle: `${g.items.length}` })
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(g.items, (t: TemplateInfo) => {
              TemplateCard({
                name: t.name,
                description: t.description,
                category: g.category,
                cardW: this.cardW(),
                onUse: () => this.actions?.chooseTemplate(t.id)
              })
            }, (t: TemplateInfo) => t.id)
          }
          .width('100%')
          .padding({ left: 20, right: 4 })
        }, (g: TemplateGroup) => `${g.category}:${g.items.length}`)
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding({ top: 4, bottom: 48 })
    }
    .width('100%')
    .layoutWeight(1)
    .align(Alignment.Top)
    .scrollBar(BarState.Auto)
    .edgeEffect(EdgeEffect.Spring)
  }

  @Builder
  paperTab() {
    Scroll() {
      Column() {
        SubHeader({ primaryTitle: '手写纸张', secondaryTitle: `${this.model.papers.length} 种` })
        Row({ space: 8 }) {
          SymbolGlyph($r('sys.symbol.info_circle'))
            .fontSize(16)
            .fontColor([Colors.textTertiary])
          Text('选择纸张后会直接创建手写笔记并保存纸张属性（手写页实时底纹待系统 API 23 支持）')
            .fontSize(12)
            .fontColor(Colors.textTertiary)
            .layoutWeight(1)
        }
        .width('100%')
        .padding({ left: 20, right: 20, bottom: 12 })
        if (this.model.papers.length === 0) {
          this.empty('沙盒里没有纸张（素材未同步？）')
        }
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.model.papers, (p: PaperInfo) => {
            PaperCard({ paper: p, cardW: this.cardW(), onUse: () => this.actions?.newInkWithPaper(p.id) })
          }, (p: PaperInfo) => p.id)
        }
        .width('100%')
        .padding({ left: 20, right: 4 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding({ top: 4, bottom: 48 })
    }
    .width('100%')
    .layoutWeight(1)
    .align(Alignment.Top)
    .scrollBar(BarState.Auto)
    .edgeEffect(EdgeEffect.Spring)
  }

  build() {
    Column({ space: 6 }) {
      Row() {
        Column() {
          SegmentButton({ options: this.segOptions, selectedIndexes: $segIdx })
        }
        .width(240)
      }
      .width('100%')
      .justifyContent(FlexAlign.Center)
      .padding({ top: 6, bottom: 2 })

      if (this.isPaperTab()) {
        this.paperTab()
      } else {
        this.mapTab()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
    .onAreaChange((o: Area, n: Area) => {
      this.areaW = Number(n.width);
    })
  }
}
