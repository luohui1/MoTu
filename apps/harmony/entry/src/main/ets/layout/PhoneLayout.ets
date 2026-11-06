/*
 * 手机布局（设计规范 3.3 + style-guide 第 8 节）：
 *   - 单栏 + 底部玻璃 Tab（文档 / 导图 / 复习 / 我的）
 *   - 打开笔记后全屏；学习集可开 Duo：上原文下笔记（上下分栏，把手拖动吸附）
 *   - 导图在手机上只读浏览 + 简单编辑，所以不显示笔刷盘
 */
import { AppActions } from '../model/AppActions';
import { AppModel, PhoneTab } from '../model/AppModel';
import { GlassPanel } from '../design/GlassPanel';
import { IconButton } from '../design/Buttons';
import { MotuIcon } from '../design/MotuIcon';
import { Colors, GlassLevel, GlassSwitch, Radius } from '../design/Tokens';
import { ContentArea } from './ContentArea';
import { NoteList } from './NoteList';
import { moreMenu } from './MoreMenu';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';

class TabDef {
  tab: PhoneTab;
  label: string;
  icon: string;

  constructor(tab: PhoneTab, label: string, icon: string) {
    this.tab = tab;
    this.label = label;
    this.icon = icon;
  }
}

const TABS: TabDef[] = [
  new TabDef(PhoneTab.Docs, '文档', 'file-text'),
  new TabDef(PhoneTab.Maps, '导图', 'network'),
  new TabDef(PhoneTab.Review, '复习', 'repeat'),
  new TabDef(PhoneTab.Me, '我的', 'user')
];

@Component
export struct PhoneLayout {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @StorageLink(GlassSwitch.KEY_BLUR) blurEnabled: boolean = true;

  private title(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? '' : (n.title.length > 0 ? n.title : '未命名');
  }

  // ---------- 编辑器（打开笔记后） ----------
  @Builder
  editor() {
    Stack({ alignContent: Alignment.TopStart }) {
      ContentArea({ actions: this.actions, portrait: true, topInset: this.model.safeTop + 60 })
      Column() {
        GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, fillParent: true }) {
          Row({ space: 4 }) {
            IconButton({ icon: 'chevron-left', onTap: () => this.actions?.closeNote() })
            Text(this.title())
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(Colors.textPrimary)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
            IconButton({ icon: 'undo-2', onTap: () => this.actions?.undo() })
            IconButton({ icon: 'ellipsis' })
              .bindMenu(moreMenu(this.model, this.actions))
          }
          .width('100%')
          .height('100%')
          .padding({ left: 6, right: 6 })
        }
      }
      .height(44)
      .width('100%')
      .padding({ left: 12, right: 12 })
      .position({ x: 0, y: this.model.safeTop + 8 })
    }
    .width('100%')
    .height('100%')
  }

  // ---------- 各 Tab ----------
  @Builder
  header(title: string) {
    Row() {
      Text(title)
        .fontSize(28)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
      Blank()
      IconButton({ icon: 'search', onTap: () => this.actions?.openSearch() })
      IconButton({ icon: 'plus', glassy: true, onTap: () => this.actions?.startNew() })
    }
    .width('100%')
    .padding({ left: 20, right: 16, top: this.model.safeTop + 12, bottom: 8 })
  }

  @Builder
  docsTab() {
    Column() {
      this.header('文档')
      NoteList({ actions: this.actions, filterKind: NoteKind.StudySet })
        .layoutWeight(1)
        .padding({ left: 12, right: 12 })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  mapsTab() {
    Column() {
      this.header('笔记')
      NoteList({ actions: this.actions })
        .layoutWeight(1)
        .padding({ left: 12, right: 12 })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  reviewTab() {
    Column({ space: 12 }) {
      this.header('复习')
      Column({ space: 8 }) {
        MotuIcon({ name: 'calendar-days', iconSize: 40, color: Colors.accent })
        Text('今日复习')
          .fontSize(17)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
        Text('复习调度（FSRS）在内容引擎中实现，接入后显示待复习卡片。')
          .fontSize(13)
          .fontColor(Colors.textSecondary)
          .textAlign(TextAlign.Center)
      }
      .padding(24)
      .margin({ left: 16, right: 16 })
      .borderRadius(Radius.lg)
      .backgroundColor(Colors.bgContent)
      .border({ width: 1, color: Colors.lineSubtle, radius: Radius.lg })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  meRow(icon: string, label: string, onTap: () => void) {
    Row({ space: 12 }) {
      MotuIcon({ name: icon, iconSize: 20 })
      Text(label).fontSize(15).fontColor(Colors.textPrimary).layoutWeight(1)
      MotuIcon({ name: 'chevron-right', iconSize: 16, color: Colors.textTertiary })
    }
    .width('100%')
    .height(52)
    .padding({ left: 16, right: 16 })
    .onClick(onTap)
  }

  @Builder
  meTab() {
    Column({ space: 12 }) {
      this.header('我的')
      Column() {
        Row({ space: 12 }) {
          MotuIcon({ name: 'sparkles', iconSize: 20 })
          Text('玻璃模糊').fontSize(15).fontColor(Colors.textPrimary).layoutWeight(1)
          Toggle({ type: ToggleType.Switch, isOn: this.blurEnabled })
            .selectedColor(Colors.accent)
            .onChange((on: boolean) => {
              this.blurEnabled = on;
            })
        }
        .width('100%')
        .height(52)
        .padding({ left: 16, right: 16 })
        this.meRow('settings', '设置', () => this.actions?.openSettings())
        this.meRow('layout-grid', '控件陈列（设计样稿）', () => this.actions?.openGallery())
        this.meRow('folder', '工作空间', () => this.actions?.reloadNotes())
      }
      .margin({ left: 16, right: 16 })
      .borderRadius(Radius.lg)
      .backgroundColor(Colors.bgContent)
      .border({ width: 1, color: Colors.lineSubtle, radius: Radius.lg })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  tabBar() {
    GlassPanel({ level: GlassLevel.L2, radius: Radius.pill, fillParent: true }) {
      Row() {
        ForEach(TABS, (t: TabDef) => {
          Column({ space: 2 }) {
            MotuIcon({ name: t.icon, iconSize: 22, color: this.model.phoneTab === t.tab ? Colors.accent : Colors.textTertiary })
            Text(t.label)
              .fontSize(10)
              .fontColor(this.model.phoneTab === t.tab ? Colors.accent : Colors.textTertiary)
          }
          .layoutWeight(1)
          .height('100%')
          .justifyContent(FlexAlign.Center)
          .onClick(() => {
            this.model.phoneTab = t.tab;
          })
        }, (t: TabDef) => t.label)
      }
      .width('100%')
      .height('100%')
    }
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      if (this.model.openedNote() !== undefined) {
        this.editor()
      } else {
        Column() {
          if (this.model.phoneTab === PhoneTab.Docs) {
            this.docsTab()
          } else if (this.model.phoneTab === PhoneTab.Review) {
            this.reviewTab()
          } else if (this.model.phoneTab === PhoneTab.Me) {
            this.meTab()
          } else {
            this.mapsTab()
          }
        }
        .width('100%')
        .height('100%')
        .padding({ bottom: 56 + 24 + this.model.safeBottom })

        Column() {
          this.tabBar()
        }
        .width('100%')
        .height(56)
        .padding({ left: 12, right: 12 })
        .margin({ bottom: 12 + this.model.safeBottom })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgCanvas)
  }
}
