/*
 * 内容区：未打开笔记 → 空状态；打开后 → 文档区 + 导图区（有文档时可拖动分栏），或只有引擎视图。
 * 设计规范 3.1：左文档（不透明白纸）右导图（bg.map 点阵）；竖屏上下分栏。
 * 引擎视图（EngineView）在第 5 项接入：导图 / 富文本 / 手写 / 画布全部由 Rust 引擎在 XComponent Surface 上绘制。
 */
import { AppActions } from '../model/AppActions';
import { AppModel, ViewMode } from '../model/AppModel';
import { ButtonKind, ButtonSize, MButton } from '../design/Buttons';
import { MotuIcon } from '../design/MotuIcon';
import { Colors, Radius } from '../design/Tokens';
import { NoteKind, NoteMeta } from '../workspace/NoteMeta';
import { SplitPane } from './SplitPane';
import { EngineView } from '../engine/EngineView';
import { PenKitInkView } from '../engine/PenKitInkView';

@Component
export struct ContentArea {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  /** 竖屏 → 上下分栏 */
  @Prop portrait: boolean = false;
  /** 内容顶部留白（平板顶部浮动条 / 手机顶栏的高度），只作用于文档区，引擎区自己处理遮挡 */
  @Prop topInset: number = 0;

  @Builder
  emptyState() {
    Column({ space: 16 }) {
      MotuIcon({ name: 'network', iconSize: 56, color: Colors.textTertiary, strokeWidth: 1.2 })
      Text('打开或新建一篇笔记')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
      Text('思维导图、富文本、手写、画布，或导入 PDF 建一个学习集')
        .fontSize(14)
        .fontColor(Colors.textSecondary)
      Row({ space: 12 }) {
        MButton({
          label: '新建',
          icon: 'plus',
          kind: ButtonKind.Primary,
          btnSize: ButtonSize.Large,
          onTap: () => this.actions?.startNew()
        })
        MButton({
          label: '导入 PDF',
          icon: 'book-open',
          kind: ButtonKind.Secondary,
          btnSize: ButtonSize.Large,
          onTap: () => this.actions?.importPdf()
        })
      }
      .margin({ top: 8 })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor(Colors.bgCanvas)
  }

  /** 文档区（PDF 由引擎 DocumentView 绘制；PDFium 接入前显示纸面占位） */
  @Builder
  docPane() {
    Column() {
      Column({ space: 10 }) {
        Text(this.docName())
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor('#1C2230')
        Text('PDF 页面由内容引擎（PDFium）绘制，接入后显示在这里。高亮为正片叠底色块，笔迹层在最上。')
          .fontSize(12)
          .fontColor('#5B6474')
          .lineHeight(20)
      }
      .alignItems(HorizontalAlign.Start)
      .width('84%')
      .layoutWeight(1)
      .padding({ left: 26, right: 26, top: 28 })
      .margin({ top: this.topInset + 16 })
      .backgroundColor(Colors.paper)
      .borderRadius({ topLeft: 6, topRight: 6 })
      .shadow({ radius: 6, color: Colors.shadowGlass, offsetX: 0, offsetY: 2 })
    }
    .width('100%')
    .height('100%')
    .alignItems(HorizontalAlign.Center)
    .backgroundColor(Colors.bgCanvas)
    .clip(true)
  }

  private docName(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    if (n === undefined || n.docs.length === 0) {
      return '文档';
    }
    return n.docs[0].name;
  }

  @Builder
  enginePane() {
    if (this.model.openedNote() !== undefined && this.openedKind() === NoteKind.Ink && this.model.inkBackend === 'penkit') {
      PenKitInkView({ filePath: this.actions === undefined ? '' : this.actions.notePath(this.model.openedId) + '.hw' })
    } else if (this.model.openedNote() !== undefined) {
      EngineView({
        noteId: this.model.openedId,
        kind: this.openedKind(),
        title: this.openedTitle(),
        actions: this.actions
      })
    }
  }

  private openedKind(): NoteKind {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? NoteKind.Map : n.kind;
  }

  private openedTitle(): string {
    const n: NoteMeta | undefined = this.model.openedNote();
    return n === undefined ? '' : n.title;
  }

  build() {
    if (this.model.openedNote() === undefined) {
      this.emptyState()
    } else if (this.model.viewMode === ViewMode.Doc && this.model.hasDoc()) {
      this.docPane()
    } else if (this.model.hasDoc()) {
      SplitPane({
        ratio: this.model.splitRatio,
        vertical: this.portrait,
        touch: this.model.touch(),
        first: (): void => {
          this.docPane()
        },
        second: (): void => {
          this.enginePane()
        },
        onRatioChange: (r: number) => this.actions?.setSplit(r)
      })
    } else {
      this.enginePane()
    }
  }
}

/** 未接入引擎时的占位底（导图点阵） */
@Component
export struct MapCanvasBackground {
  build() {
    Column()
      .width('100%')
      .height('100%')
      .backgroundColor(Colors.bgMap)
      .backgroundImage($r('app.media.map_dot_tile'), ImageRepeat.XY)
      .backgroundImageSize({ width: 24, height: 24 })
      .borderRadius(Radius.xs)
  }
}
