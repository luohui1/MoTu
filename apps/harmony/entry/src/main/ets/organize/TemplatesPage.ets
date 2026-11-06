/*
 * 模板中心（文档/04 2.9；06 计划 C6）：Tabs 按类型（笔记 / 导图），网格预览 + "使用"。
 *   - 笔记模板：沙盒 motu-assets/笔记模板/index.json（30 个，素材库唯一来源，经 sync-assets 同步）；
 *   - 导图模板：引擎 motu_engine_list_templates()（model.templates，已按分类分组）。
 * 预览图：素材库还没有 preview.png，先用模板分类的语义色块 + 图标占位，缺图清单见 06 文档 C6 行。
 * "使用"：导图走现有新建流程（chooseTemplate → 标题对话框）；笔记模板建富文本笔记（标题取模板名；内容填充待 B7）。
 * 依据：Tabs https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-tabs
 */
import { fileIo as fs } from '@kit.CoreFileKit';
import { SubHeader } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { namedColor } from '../design/Palette';
import { Colors, Radius } from '../design/Tokens';
import { Log } from '../common/Log';
import { TemplateGroup, TemplateInfo } from '../engine/AssetCatalog';

/** 卡片最小宽 / 间距：每排几张按内容区宽度算 */
const CARD_MIN_W: number = 180;
const CARD_GAP: number = 16;

/** 笔记模板索引（素材/笔记模板/index.json，motu.note-template-index/1） */
class NoteTemplate {
  id: string = '';
  name: string = '';
  category: string = '';
  description: string = '';
  icon: string = '';
  paper: string = '';
}

class NoteTemplateIndex {
  templates?: NoteTemplate[];
}

class NoteTemplateGroup {
  category: string = '';
  items: NoteTemplate[] = [];
}

/** 分类 → 语义色（占位色块；导图 / 笔记共用这张表） */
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

/** 一张模板卡：占位色块（分类色 + 图标）+ 名称 + 说明 + "使用" */
@Component
struct TemplateCard {
  @Prop name: string = '';
  @Prop description: string = '';
  @Prop category: string = '';
  @Prop icon: string = '';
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
        // 系统 Symbol：笔记模板用文档图标，导图模板用导图图标（Lucide 图标名只在 MotuIcon 有映射的才显示得好，这里统一用 Symbol）
        SymbolGlyph(this.icon === 'network' ? $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath') :
          $r('sys.symbol.doc_text'))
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

@Component
export struct TemplatesPage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private noteGroups: NoteTemplateGroup[] = [];
  @State private areaW: number = 0;
  @State private tab: number = 0;

  aboutToAppear(): void {
    this.noteGroups = this.loadNoteTemplates();
  }

  /** 读沙盒里的笔记模板索引，按分类分组 */
  private loadNoteTemplates(): NoteTemplateGroup[] {
    const groups: NoteTemplateGroup[] = [];
    const root: string = this.actions === undefined ? '' : this.actions.assetsRoot();
    if (root.length === 0) {
      return groups;
    }
    const path: string = `${root}/笔记模板/index.json`;
    try {
      if (!fs.accessSync(path)) {
        Log.w(`模板中心：没有 ${path}`);
        return groups;
      }
      const idx: NoteTemplateIndex = JSON.parse(fs.readTextSync(path)) as NoteTemplateIndex;
      for (const raw of idx.templates ?? []) {
        const t: NoteTemplate = new NoteTemplate();
        t.id = raw.id ?? '';
        t.name = raw.name ?? '';
        t.category = raw.category ?? '通用';
        t.description = raw.description ?? '';
        t.icon = raw.icon ?? '';
        t.paper = raw.paper ?? '';
        let g: NoteTemplateGroup | undefined = undefined;
        for (const x of groups) {
          if (x.category === t.category) {
            g = x;
          }
        }
        if (g === undefined) {
          g = new NoteTemplateGroup();
          g.category = t.category;
          groups.push(g);
        }
        g.items.push(t);
      }
    } catch (e) {
      Log.w(`模板中心：读 ${path} 失败 ${JSON.stringify(e)}`);
    }
    return groups;
  }

  private cardW(): number {
    const w: number = (this.areaW > 0 ? this.areaW : 800) - 16;
    const cols: number = Math.max(2, Math.floor(w / (CARD_MIN_W + CARD_GAP)));
    return Math.floor(w / cols) - CARD_GAP;
  }

  private noteCount(): number {
    let n: number = 0;
    for (const g of this.noteGroups) {
      n += g.items.length;
    }
    return n;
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
  noteTab() {
    Scroll() {
      Column() {
        if (this.noteGroups.length === 0) {
          this.empty('沙盒里没有笔记模板（素材未同步？）')
        }
        ForEach(this.noteGroups, (g: NoteTemplateGroup) => {
          SubHeader({ primaryTitle: g.category, secondaryTitle: `${g.items.length}` })
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(g.items, (t: NoteTemplate) => {
              TemplateCard({
                name: t.name, description: t.description, category: t.category, icon: t.icon, cardW: this.cardW(),
                onUse: () => this.actions?.useNoteTemplate(t.id, t.name)
              })
            }, (t: NoteTemplate) => t.id)
          }
          .width('100%')
          .padding({ left: 16 })
        }, (g: NoteTemplateGroup) => `${g.category}:${g.items.length}`)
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
                name: t.name, description: t.description, category: g.category, icon: 'network', cardW: this.cardW(),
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
          this.noteTab()
        }
        .tabBar(this.barItem(`笔记模板 ${this.noteCount()}`, 0))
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
