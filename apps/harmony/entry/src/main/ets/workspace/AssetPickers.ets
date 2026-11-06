/*
 * 主题 / 手写纸张选择面板（系统半模态 bindSheet：平板 / 电脑居中，手机底部）。
 *   - 主题：列表来自引擎 motu_engine_list_themes()，选中后 motu_engine_set_theme(id, dark)；
 *   - 纸张：读取沙盒 motu-assets/纸张/ 的 SVG（浅 / 深变体按当前深浅色取），选中后下发 set_paper。
 * 数据都来自仓库 素材/，外壳不自带任何主题 / 纸张。
 * 依据：Image 加载沙盒文件 uri：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-image
 *       fileUri.getUriFromPath：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-file-fileuri
 *       bindSheet / SheetOptions：本机 SDK ets/component/common.d.ts
 */
import { fileUri } from '@kit.CoreFileKit';
import { AppActions } from '../model/AppActions';
import { AppModel, PickerKind } from '../model/AppModel';
import { LayoutMode } from '../layout/Breakpoint';
import { PaperInfo, ThemeInfo } from '../engine/AssetCatalog';
import { Colors, Dims, Radius, Space } from '../design/Tokens';

function uriOf(path: string): string {
  try {
    return fileUri.getUriFromPath(path);
  } catch (e) {
    return '';
  }
}

@Component
export struct AssetPickerOverlay {
  @Consume('app') model: AppModel;
  actions?: AppActions;

  private bodyHeight(): number {
    const h: number = this.model.heightVp > 0 ? this.model.heightVp : 800;
    return Math.min(480, Math.round(h * 0.55));
  }

  @Builder
  themeList() {
    List({ space: 2 }) {
      ForEach(this.model.themes, (t: ThemeInfo) => {
        ListItem() {
          Row({ space: Space.s12 }) {
            Column({ space: 2 }) {
              Text(t.name).fontSize(16).fontColor(Colors.textPrimary)
              Text(t.description)
                .fontSize(13)
                .fontColor(Colors.textTertiary)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)
            if (t.id === this.model.themeId) {
              SymbolGlyph($r('sys.symbol.checkmark'))
                .fontSize(18)
                .fontColor([Colors.accent])
            }
          }
          .width('100%')
          .height(52)
          .padding({ left: Space.s12, right: Space.s12 })
          .borderRadius(Radius.sm)
          .backgroundColor(t.id === this.model.themeId ? Colors.accentSoft : Color.Transparent)
          .onClick(() => this.actions?.setTheme(t.id))
        }
      }, (t: ThemeInfo) => t.id)
    }
    .width('100%')
    .height(this.bodyHeight())
    .scrollBar(BarState.Auto)
  }

  @Builder
  paperGrid() {
    Grid() {
      ForEach(this.model.papers, (p: PaperInfo) => {
        GridItem() {
          Column({ space: 6 }) {
            Image(uriOf(p.lightPath))
              .width('100%')
              .aspectRatio(0.75)
              .objectFit(ImageFit.Cover)
              .borderRadius(Radius.sm)
              .backgroundColor(Colors.bgContent)
              .border({
                width: p.id === this.model.paperId ? 2 : 1,
                color: p.id === this.model.paperId ? Colors.accent : Colors.lineSubtle,
                radius: Radius.sm
              })
            Text(p.name).fontSize(13).fontColor(Colors.textSecondary)
          }
          .onClick(() => this.actions?.setPaper(p.id))
        }
      }, (p: PaperInfo) => p.id)
    }
    .columnsTemplate('1fr 1fr 1fr')
    .columnsGap(Space.s12)
    .rowsGap(Space.s12)
    .width('100%')
    .height(this.bodyHeight())
    .scrollBar(BarState.Auto)
  }

  @Builder
  content() {
    Column({ space: Space.s12 }) {
      if (this.model.picker === PickerKind.Theme) {
        if (this.model.themes.length === 0) {
          Text('没有读到主题（素材未同步，或 Previewer 不加载引擎）')
            .fontSize(13)
            .fontColor(Colors.textTertiary)
        } else {
          this.themeList()
        }
      } else {
        if (this.model.papers.length === 0) {
          Text('没有读到纸张（素材未同步）')
            .fontSize(13)
            .fontColor(Colors.textTertiary)
        } else {
          this.paperGrid()
        }
      }
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ left: Space.s16, right: Space.s16, bottom: Space.s16 })
  }

  private options(): SheetOptions {
    const t: SheetTitleOptions = { title: this.model.picker === PickerKind.Theme ? '导图主题' : '手写纸张' };
    const o: SheetOptions = {
      preferType: this.model.layout === LayoutMode.Phone ? SheetType.BOTTOM : SheetType.CENTER,
      height: SheetSize.FIT_CONTENT,
      detents: [SheetSize.FIT_CONTENT],
      width: this.model.layout === LayoutMode.Phone ? '100%' : Dims.dialogMaxWidth,
      title: t,
      showClose: true,
      backgroundColor: Colors.bgContent,
      scrollSizeMode: ScrollSizeMode.CONTINUOUS,
      shouldDismiss: (sheetDismiss: SheetDismiss) => {
        this.actions?.closePicker();
      }
    };
    return o;
  }

  build() {
    Column()
      .width(0)
      .height(0)
      .hitTestBehavior(HitTestMode.None)
      .bindSheet(this.model.picker !== PickerKind.None, this.content(), this.options())
  }
}
