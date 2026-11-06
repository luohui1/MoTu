/*
 * 主题 / 手写纸张选择面板（L3 玻璃）。
 *   - 主题：列表来自引擎 motu_engine_list_themes()，选中后 motu_engine_set_theme(id, dark)；
 *   - 纸张：读取沙盒 motu-assets/纸张/ 的 SVG（浅 / 深变体按当前深浅色取），选中后下发 set_paper。
 * 数据都来自仓库 素材/，外壳不自带任何主题 / 纸张。
 * 依据：Image 加载沙盒文件 uri：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-image
 *       fileUri.getUriFromPath：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-file-fileuri
 */
import { fileUri } from '@kit.CoreFileKit';
import { AppActions } from '../model/AppActions';
import { AppModel, PickerKind } from '../model/AppModel';
import { PaperInfo, ThemeInfo } from '../engine/AssetCatalog';
import { GlassPanel } from '../design/GlassPanel';
import { MotuIcon } from '../design/MotuIcon';
import { Colors, Dims, GlassLevel, Motion, Radius, TypeScale } from '../design/Tokens';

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

  @Builder
  themeList() {
    List({ space: 4 }) {
      ForEach(this.model.themes, (t: ThemeInfo) => {
        ListItem() {
          Row({ space: 10 }) {
            Column({ space: 2 }) {
              Text(t.name).fontSize(15).fontColor(Colors.textPrimary)
              Text(t.description)
                .fontSize(12)
                .fontColor(Colors.textTertiary)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)
            if (t.id === this.model.themeId) {
              MotuIcon({ name: 'check', iconSize: 18, color: Colors.accent })
            }
          }
          .width('100%')
          .padding({ left: 10, right: 10, top: 8, bottom: 8 })
          .borderRadius(Radius.sm)
          .backgroundColor(t.id === this.model.themeId ? Colors.accentSoft : Color.Transparent)
          .onClick(() => this.actions?.setTheme(t.id))
        }
      }, (t: ThemeInfo) => t.id)
    }
    .width('100%')
    .layoutWeight(1)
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
            Text(p.name).fontSize(12).fontColor(Colors.textSecondary)
          }
          .onClick(() => this.actions?.setPaper(p.id))
        }
      }, (p: PaperInfo) => p.id)
    }
    .columnsTemplate('1fr 1fr 1fr')
    .columnsGap(10)
    .rowsGap(10)
    .width('100%')
    .layoutWeight(1)
  }

  build() {
    if (this.model.picker !== PickerKind.None) {
      Stack() {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor(Colors.scrim)
          .onClick(() => this.actions?.closePicker())
        Column() {
          GlassPanel({ level: GlassLevel.L3, radius: Radius.lg, contentAlign: Alignment.TopStart }) {
            Column({ space: 12 }) {
              Row() {
                Text(this.model.picker === PickerKind.Theme ? '导图主题' : '手写纸张')
                  .fontSize(this.model.isPc() ? TypeScale.pc.title : TypeScale.tablet.title)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(Colors.textPrimary)
                Blank()
                Text('完成')
                  .fontSize(14)
                  .fontColor(Colors.accent)
                  .onClick(() => this.actions?.closePicker())
              }
              .width('100%')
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
            .padding(20)
            .width('100%')
            .height('100%')
          }
        }
        .width('90%')
        .height('75%')
        .constraintSize({ maxWidth: Dims.dialogMaxWidth, maxHeight: 620 })
        .transition(TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
          .animation({ duration: Motion.baseMs, curve: Motion.base() }))
      }
      .width('100%')
      .height('100%')
    }
  }
}
