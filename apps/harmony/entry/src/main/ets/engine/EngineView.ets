/*
 * EngineView：内容区（导图 / 手写 / 富文本 / 画布）。外壳只"摆放 + 转发语义事件"：
 *   - XComponent（SURFACE，libraryname = motu_native）由 C++ 接管：触摸 / 笔在 C 层收点，GPU 线程按 VSync 出帧，
 *     引擎调用在工作线程串行执行（见 cpp/view/native_view.cpp、gl_renderer.cpp）；
 *   - ArkTS 只处理键盘、捏合 / 三指手势、UDMF 拖入，以及原生层回调的事件（书写中、请求编辑节点标题）。
 * 依据：
 *   XComponent（API 12 构造 {id, type, libraryname}）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-xcomponent
 *   捏合 PinchGesture：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pinchgesture
 */
import nativeEngine from 'libmotu_native.so';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { NoteKind } from '../workspace/NoteMeta';
import { Colors, Motion, Radius } from '../design/Tokens';
import { TOOL_ERASER, TOOL_HAND } from '../design/PenDock';
import { Log } from '../common/Log';
import { EngineSink } from './EngineSink';
import { EngineCommands, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT } from './EngineCommands';
import { hasModifier } from '../layout/Shortcuts';
import { DropHandler, DropItem, DropKind } from '../system/DropHandler';

let viewSeq: number = 0;


/** EngineSink 实现（ArkTS 不允许用对象字面量实现带方法的接口） */
class NativeSink implements EngineSink {
  private handle: number;

  constructor(handle: number) {
    this.handle = handle;
  }

  send(json: string): string {
    return nativeEngine.applyCommand(this.handle, json);
  }

  state(): string {
    return nativeEngine.getStateJson(this.handle);
  }

  handleId(): number {
    return this.handle;
  }
}

class ViewEvent {
  event: string = '';
  on: boolean = false;
  node: string = '';
  gpu: boolean = false;
}

class NodeRectInfo {
  id: string = '';
  title: string = '';
  rect: number[] = [];
}

class AddResult {
  ok: boolean = false;
  node: string = '';
}

class RenderStatsInfo {
  gpu: boolean = false;
  fps: number = 0;
  frameAvgMs: number = 0;
  frameMaxMs: number = 0;
  inputLatencyAvgMs: number = 0;
  inputLatencyMaxMs: number = 0;
}

@Component
export struct EngineView {
  @Prop @Watch('onNoteChanged') noteId: string = '';
  @Prop kind: NoteKind = NoteKind.Map;
  @Prop title: string = '';
  /** 顶部被浮动顶栏遮住的高度（导图工具条放在它下面） */
  @Prop topInset: number = 0;
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private preview: boolean = false;
  @State private gpu: boolean = true;
  // 节点标题编辑框（浮在节点位置上，用系统输入法）
  @State private editing: boolean = false;
  @State private editNode: string = '';
  @State private editText: string = '';
  @State private editX: number = 0;
  @State private editY: number = 0;
  @State private editW: number = 160;
  @State private editH: number = 36;
  @State private statsText: string = '';
  // 导图浮动工具（右下，缩略图上方）
  @State private focusMode: boolean = false;
  @State private minimap: boolean = true;
  /** 导图输入工具：hand（浏览）| pen | eraser */
  @State private mapTool: string = 'hand';
  private handle: number = 0;
  private viewId: string = '';
  private statsTimer: number = -1;

  aboutToAppear(): void {
    viewSeq++;
    this.viewId = `motu-view-${viewSeq}`;
    this.openEngine();
    this.statsTimer = setInterval(() => this.pollStats(), 1000);
  }

  aboutToDisappear(): void {
    clearInterval(this.statsTimer);
    this.closeEngine();
    if (nativeEngine !== undefined && nativeEngine.unbindView !== undefined) {
      nativeEngine.unbindView(this.viewId);
    }
  }

  onNoteChanged(): void {
    // 同一个 EngineView 切到另一篇笔记：换引擎实例，XComponent / GPU 渲染线程复用
    this.editing = false;
    this.focusMode = false;
    this.minimap = true;
    this.closeEngine();
    this.openEngine();
  }

  private openEngine(): void {
    if (this.actions === undefined || this.noteId.length === 0) {
      return;
    }
    if (nativeEngine === undefined || nativeEngine.engineNew === undefined) {
      this.preview = true;
      return;
    }
    this.handle = nativeEngine.engineNew(this.actions.assetsRoot());
    if (this.handle === 0) {
      Log.w('engineNew 返回 0（Previewer mock 或引擎创建失败），显示占位');
      this.preview = true;
      return;
    }
    nativeEngine.openNote(this.handle, this.actions.notePath(this.noteId));
    this.actions.initNewNote(this.noteId, this.handle);
    nativeEngine.bindView(this.handle, this.viewId, this.getUIContext().vp2px(1));
    nativeEngine.setViewListener(this.viewId, (json: string) => this.onViewEvent(json));
    this.actions.registerEngine(this.noteId, new NativeSink(this.handle));
    if (this.isMap()) {
      // 默认浏览；缩略图默认关（界面只保留底部一条工具）
      this.mapTool = 'hand';
      this.actions.selectTool(TOOL_HAND);
      this.minimap = false;
      this.send(EngineCommands.setMinimap(false));
    }
    Log.i(`EngineView 打开 ${this.noteId} ${nativeEngine.backendInfo()}`);
  }

  private isMap(): boolean {
    return this.kind === NoteKind.Map || this.kind === NoteKind.StudySet;
  }

  private closeEngine(): void {
    if (this.handle === 0) {
      return;
    }
    this.actions?.registerEngine(this.noteId, undefined);
    nativeEngine.engineFree(this.handle);
    this.handle = 0;
  }

  // ---------------- 原生层事件 ----------------

  private onViewEvent(json: string): void {
    let ev: ViewEvent;
    try {
      ev = JSON.parse(json) as ViewEvent;
    } catch (e) {
      return;
    }
    // 'writing'（落笔 / 抬笔）事件不触发任何界面刷新：书写时界面不得变灰、变淡、闪动
    if (ev.event === 'edit') {
      this.beginEdit(ev.node);
    } else if (ev.event === 'render') {
      this.gpu = ev.gpu;
    }
  }

  private pollStats(): void {
    if (!this.model.showStats || this.preview) {
      this.statsText = '';
      return;
    }
    try {
      const s: RenderStatsInfo = JSON.parse(nativeEngine.renderStats(this.viewId)) as RenderStatsInfo;
      this.statsText = `${s.gpu ? 'GPU' : 'CPU'} ${s.fps.toFixed(0)} fps · 帧 ${s.frameAvgMs.toFixed(1)}/` +
        `${s.frameMaxMs.toFixed(1)} ms · 落笔→上屏 ${s.inputLatencyAvgMs.toFixed(1)}/${s.inputLatencyMaxMs.toFixed(1)} ms`;
    } catch (e) {
      this.statsText = '';
    }
  }

  // ---------------- 节点标题编辑 ----------------

  private beginEdit(nodeId: string): void {
    if (this.handle === 0 || nodeId.length === 0) {
      return;
    }
    const raw: string = nativeEngine.nodeRect(this.handle, nodeId);
    if (raw.length === 0) {
      return;
    }
    try {
      const r: NodeRectInfo = JSON.parse(raw) as NodeRectInfo;
      if (r.rect.length < 4) {
        return;
      }
      this.editNode = r.id;
      this.editText = r.title;
      this.editX = r.rect[0];
      this.editY = r.rect[1];
      this.editW = Math.max(r.rect[2] + 24, 160);
      this.editH = Math.max(r.rect[3], 36);
      this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
        this.editing = true;
      });
    } catch (e) {
      Log.w(`nodeRect 解析失败 ${raw}`);
    }
  }

  private commitEdit(): void {
    if (!this.editing) {
      return;
    }
    const title: string = this.editText.trim();
    if (title.length > 0) {
      nativeEngine.applyCommand(this.handle, EngineCommands.setTitle(this.editNode, title));
    }
    this.editing = false;
  }

  // ---------------- 键盘 ----------------

  private mods(e: KeyEvent): number {
    let m: number = 0;
    if (hasModifier(e, 'Shift')) {
      m |= MOD_SHIFT;
    }
    if (hasModifier(e, 'Ctrl')) {
      m |= MOD_CTRL;
    }
    if (hasModifier(e, 'Alt')) {
      m |= MOD_ALT;
    }
    if (hasModifier(e, 'Meta')) {
      m |= MOD_META;
    }
    return m;
  }

  private onKey(e: KeyEvent): boolean {
    if (this.editing || this.handle === 0) {
      return false;
    }
    const mods: number = this.mods(e);
    if ((mods & MOD_CTRL) !== 0) {
      return false;  // Ctrl 组合键交给外壳（Shortcuts.ets）
    }
    const key: string = EngineCommands.keyName(e.keyCode, (mods & MOD_SHIFT) !== 0);
    if (key.length === 0) {
      return false;
    }
    if (key === 'F2' && e.type === KeyType.Down) {
      this.editSelection();
      return true;
    }
    const result: string = nativeEngine.applyCommand(this.handle,
      EngineCommands.key(e.type === KeyType.Down ? 'down' : 'up', key, '', mods, false));
    // Tab / Enter 新建节点后直接进入标题编辑
    if (e.type === KeyType.Down && (key === 'Tab' || key === 'Enter')) {
      try {
        const r: AddResult = JSON.parse(result) as AddResult;
        if (r.ok && r.node !== undefined && r.node.length > 0) {
          this.beginEdit(r.node);
        }
      } catch (err) {
        Log.w(`解析 ${result} 失败`);
      }
    }
    return true;
  }

  private editSelection(): void {
    try {
      const st: Record<string, Object> = JSON.parse(nativeEngine.getStateJson(this.handle)) as Record<string, Object>;
      const sel: Object | undefined = st['selection'];
      if (sel !== undefined && sel !== null) {
        this.beginEdit(sel.toString());
      }
    } catch (e) {
      Log.w('读取选中节点失败');
    }
  }

  // ---------------- 导图浮动工具 ----------------

  private send(json: string): string {
    if (this.handle === 0) {
      return '';
    }
    return nativeEngine.applyCommand(this.handle, json);
  }

  private addChildAndEdit(): void {
    const result: string = this.send(EngineCommands.addChild('$selection', '新主题'));
    try {
      const r: AddResult = JSON.parse(result) as AddResult;
      if (r.ok && r.node !== undefined && r.node.length > 0) {
        this.beginEdit(r.node);
      }
    } catch (err) {
      Log.w(`解析 ${result} 失败`);
    }
  }

  private addSiblingAndEdit(): void {
    const result: string = this.send(EngineCommands.addSibling('$selection', '新主题'));
    try {
      const r: AddResult = JSON.parse(result) as AddResult;
      if (r.ok && r.node !== undefined && r.node.length > 0) {
        this.beginEdit(r.node);
      }
    } catch (err) {
      Log.w(`解析 ${result} 失败`);
    }
  }

  /** 底部工具：钢笔 / 橡皮是开关，都不开就是“浏览”（笔和手指一样：点选、拖动节点、平移画布） */
  private setMapTool(tool: string): void {
    this.mapTool = this.mapTool === tool ? 'hand' : tool;
    this.actions?.selectTool(this.mapTool === 'pen' ? 0 : (this.mapTool === 'eraser' ? TOOL_ERASER : TOOL_HAND));
  }

  @Builder
  dockButton(icon: Resource, on: boolean, onTap: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      SymbolGlyph(icon)
        .fontSize(24)
        .fontColor([on ? Colors.accent : Colors.textPrimary])
    }
    .width(44)
    .height(44)
    .backgroundColor(on ? Colors.accentSoft : Color.Transparent)
    .onClick(onTap)
  }

  /**
   * 导图底部工具条：与 Pen Kit 手写页同一种形式（底部居中、白色圆角浮层、一行图标），界面上只有这一处工具。
   * 撤销 / 重做 | 子主题 / 同级主题 / 删除 | 钢笔 / 橡皮 | 适应全图
   */
  @Builder
  mapDock() {
    // 外层整行只负责定位（position 与 offset 同时设置时 offset 不生效），自身不拦截触摸
    Row() {
      this.mapDockBar()
    }
    .width('100%')
    .justifyContent(FlexAlign.Center)
    .position({ left: 0, bottom: 20 + this.model.safeBottom })
    .hitTestBehavior(HitTestMode.Transparent)
  }

  @Builder
  mapDockBar() {
    Row({ space: 4 }) {
      this.dockButton($r('sys.symbol.undo'), false, () => this.send(EngineCommands.undo()))
      this.dockButton($r('sys.symbol.redo'), false, () => this.send(EngineCommands.redo()))
      Divider().vertical(true).height(24).color(Colors.lineSubtle).margin({ left: 6, right: 6 })
      this.dockButton($r('sys.symbol.plus'), false, () => this.addChildAndEdit())
      this.dockButton($r('sys.symbol.plus_circle'), false, () => this.addSiblingAndEdit())
      this.dockButton($r('sys.symbol.trash'), false, () => this.send(EngineCommands.deleteNode('$selection')))
      Divider().vertical(true).height(24).color(Colors.lineSubtle).margin({ left: 6, right: 6 })
      this.dockButton($r('sys.symbol.ballpointpen_tip'), this.mapTool === 'pen', () => this.setMapTool('pen'))
      this.dockButton($r('sys.symbol.eraser_line'), this.mapTool === 'eraser', () => this.setMapTool('eraser'))
      Divider().vertical(true).height(24).color(Colors.lineSubtle).margin({ left: 6, right: 6 })
      this.dockButton($r('sys.symbol.fullscreen'), false, () => this.send(EngineCommands.fit(0, 0)))
    }
    .height(64)
    .padding({ left: 14, right: 14 })
    .borderRadius(32)
    .backgroundColor(Colors.bgContent)
    .shadow(ShadowStyle.OUTER_FLOATING_SM)
  }

  // ---------------- 跨应用拖入（UDMF） ----------------

  private onDropData(event: DragEvent): void {
    const items: DropItem[] = DropHandler.read(event);
    let added: number = 0;
    let images: number = 0;
    for (const it of items) {
      if (it.kind === DropKind.Text && it.text.trim().length > 0) {
        nativeEngine.applyCommand(this.handle, EngineCommands.addChild('$selection', DropHandler.titleOf(it.text)));
        added++;
      } else if (it.kind === DropKind.Image) {
        images++;
      }
    }
    if (images > 0) {
      this.actions?.showToast('拖入图片：下一版接入（图片节点）');
    }
    event.setResult(added > 0 ? DragResult.DRAG_SUCCESSFUL : DragResult.DRAG_FAILED);
  }

  @Builder
  placeholder() {
    Column() {
      Text(`内容引擎视图 · ${this.title}`)
        .fontSize(14)
        .fontColor(Colors.textTertiary)
      Text('Previewer 不加载 NAPI 模块，真机 / 模拟器上由引擎绘制')
        .fontSize(12)
        .fontColor(Colors.textTertiary)
        .margin({ top: 6 })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor(Colors.bgMap)
    .backgroundImage($r('app.media.map_dot_tile'), ImageRepeat.XY)
    .backgroundImageSize({ width: 24, height: 24 })
  }

  @Builder
  canvasArea() {
    Stack({ alignContent: Alignment.TopStart }) {
      if (this.preview) {
        this.placeholder()
      } else {
        XComponent({ id: this.viewId, type: XComponentType.SURFACE, libraryname: 'motu_native' })
          .width('100%')
          .height('100%')
          .focusable(true)
          .defaultFocus(true)
          .onKeyEvent((e: KeyEvent) => {
            if (this.onKey(e)) {
              e.stopPropagation();
            }
          })
          .allowDrop(DropHandler.accepted())
          .onDrop((event: DragEvent) => this.onDropData(event))
          .gesture(GestureGroup(GestureMode.Parallel,
            PinchGesture({ fingers: 2 })
              .onActionStart((g: GestureEvent) => {
                nativeEngine.applyCommand(this.handle,
                  EngineCommands.gesture('pinch', 'begin', g.pinchCenterX, g.pinchCenterY, 1, 0, 0));
              })
              .onActionUpdate((g: GestureEvent) => {
                nativeEngine.applyCommand(this.handle,
                  EngineCommands.gesture('pinch', 'update', g.pinchCenterX, g.pinchCenterY, g.scale, 0, 0));
              })
              .onActionEnd(() => {
                nativeEngine.applyCommand(this.handle, EngineCommands.gesture('pinch', 'end', 0, 0, 1, 0, 0));
              })
              .onActionCancel(() => {
                nativeEngine.applyCommand(this.handle, EngineCommands.gesture('pinch', 'cancel', 0, 0, 1, 0, 0));
              }),
            // 三指点按撤销（设计规范 6）
            TapGesture({ fingers: 3 }).onAction(() => {
              nativeEngine.applyCommand(this.handle, EngineCommands.gesture('undo3', 'end', 0, 0, 1, 0, 0));
            })
          ))
      }

      if (this.editing) {
        TextInput({ text: this.editText })
          .position({ x: this.editX - 4, y: this.editY })
          .width(this.editW)
          .height(this.editH)
          .fontSize(15)
          .fontColor(Colors.textPrimary)
          .caretColor(Colors.accent)
          .backgroundColor(Colors.bgContent)
          .borderRadius(Radius.md)
          .border({ width: 2, color: Colors.accent, radius: Radius.md })
          .shadow({ radius: 8, color: Colors.shadowPop, offsetX: 0, offsetY: 4 })
          .defaultFocus(true)
          .enterKeyType(EnterKeyType.Done)
          .onChange((v: string) => {
            this.editText = v;
          })
          .onSubmit(() => this.commitEdit())
          .onBlur(() => this.commitEdit())
          .transition(TransitionEffect.OPACITY.combine(TransitionEffect.scale({ x: 0.96, y: 0.96 }))
            .animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
      }

      if (!this.preview && this.isMap()) {
        this.mapDock()
      }

      if (this.statsText.length > 0) {
        Text(this.statsText)
          .fontSize(11)
          .fontColor(Colors.textSecondary)
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.glassFillStrong)
          .position({ x: 12, y: this.topInset + 12 })
          .hitTestBehavior(HitTestMode.Transparent)
      }
    }
    .width('100%')
    .layoutWeight(1)
    .backgroundColor(Colors.bgMap)
  }

  build() {
    Column() {
      this.canvasArea()
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgContent)
  }
}
