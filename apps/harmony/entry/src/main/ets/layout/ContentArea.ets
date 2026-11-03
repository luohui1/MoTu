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

  /** 富文本 / 画布：引擎尚未实现，显示占位（不是空白） */
  @Builder
  pendingEngine(kind: NoteKind) {
    Column({ space: 14 }) {
      MotuIcon({ name: kind === NoteKind.Rich ? 'notebook-pen' : 'shapes', iconSize: 44, color: Colors.accent })
      Text(kind === NoteKind.Rich ? '富文本编辑器 · 引擎接入中' : '自由画布 · 引擎接入中')
        .fontSize(18)
        .fontWeight(FontWeight.Medium)
        .fontColor(Colors.textPrimary)
      Text(kind === NoteKind.Rich ? '块式编辑（段落 / 标题 / 列表 / 公式 / 手写块 / 画布块）由 Rust 内容引擎实现，接入后在这里编辑。' :
        '图形、连线、手绘、文本框由 Rust 内容引擎实现，接入后在这里绘制。')
        .fontSize(13)
        .fontColor(Colors.textSecondary)
        .textAlign(TextAlign.Center)
        .constraintSize({ maxWidth: 420 })
      Text('现在可以用：思维导图笔记（含模板）、手写笔记')
        .fontSize(12)
        .fontColor(Colors.textTertiary)
    }
    .padding(32)
    .borderRadius(Radius.lg)
    .backgroundColor(Colors.bgContent)
    .border({ width: 1, color: Colors.lineSubtle, radius: Radius.lg })
  }

  @Builder
  enginePane() {
    if (this.openedKind() === NoteKind.Rich || this.openedKind() === NoteKind.Canvas) {
      Column() {
        this.pendingEngine(this.openedKind())
      }
      .width('100%')
      .height('100%')
      .justifyContent(FlexAlign.Center)
      .backgroundColor(Colors.bgCanvas)
    } else if (this.model.penKitInkOpened()) {
      // 按笔记 id 重建：换笔记时旧组件先保存再销毁，新组件重新 load
      Column() {
        ForEach([this.model.openedId], (id: string) => {
          PenKitInkView({ filePath: this.actions === undefined ? '' : this.actions.notePath(id) + '.hw', actions: this.actions })
        }, (id: string) => id)
      }
      .width('100%')
      .height('100%')
      .padding({ top: this.topInset })
      .backgroundColor(Colors.bgContent)
    } else if (this.model.mapOpened()) {
      this.mapWithInk()
    } else if (this.model.openedNote() !== undefined) {
      EngineView({
        noteId: this.model.openedId,
        kind: this.openedKind(),
        title: this.openedTitle(),
        topInset: this.topInset,
        actions: this.actions
      })
    }
  }

  /**
   * 导图笔记：同一张画布上两层——下层导图（节点可编辑），上层 Pen Kit 手写（与手写笔记页同一个组件、同款工具栏）。
   * 顶栏“手写”打开时上层接收输入；关上时只显示导图。导图组件不在 if 里，开关手写层不会重建导图。
   */
  @Builder
  mapWithInk() {
    Stack() {
      EngineView({
        noteId: this.model.openedId,
        kind: this.openedKind(),
        title: this.openedTitle(),
        topInset: this.topInset,
        actions: this.actions
      })
      if (this.model.inkPaneOpen) {
        Column() {
          ForEach([this.model.openedId], (id: string) => {
            PenKitInkView({ filePath: this.actions === undefined ? '' : this.actions.notePath(id) + '.hw', actions: this.actions })
          }, (id: string) => id)
        }
        .width('100%')
        .height('100%')
      }
    }
    .width('100%')
    .height('100%')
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
