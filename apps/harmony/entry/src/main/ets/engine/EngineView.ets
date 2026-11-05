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
import { KeyboardAvoidMode } from '@kit.ArkUI';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { NoteKind } from '../workspace/NoteMeta';
import { Colors, Motion, Radius } from '../design/Tokens';
import { InkToolbar } from '../design/InkToolbar';
import { MapTool, MapToolbar } from '../design/MapToolbar';
import { NoteToolbar, RIBBON_TOP_GAP } from '../design/CardToolbar';
import { CanvasState, CardInfo, NeededImage, NodeRectInfo, RichRun, SelInfo, zoomOf } from './CanvasState';
import { FormulaImage, FormulaPixels, FormulaService } from './FormulaService';
import { FormulaEditor } from './FormulaEditor';
import { CARD_EDITOR_ID, CardText, CardTextEditor, CardTextSession, InlineFormula, TextFormat } from './CardTextEditor';
import { BODY_DEFAULT_SIZE, TextStyles } from './TextStyles';
import { TOOL_HAND, TOOL_SELECT } from '../design/PenDock';
import { Log } from '../common/Log';
import { EngineSink } from './EngineSink';
import { EngineCommands, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT } from './EngineCommands';
import { hasModifier } from '../layout/Shortcuts';
import { DropHandler, DropItem, DropKind } from '../system/DropHandler';

let viewSeq: number = 0;
const TITLE_EDITOR_ID: string = 'motuTitleEditor';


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
  /** state 事件附带的引擎状态（原生层画完一帧时的快照） */
  state?: CanvasState;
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
  /** 新建的节点：编辑框为空、占位显示默认标题，提交空串则保留默认标题 */
  @State private editPlaceholder: string = '';
  @State private editX: number = 0;
  @State private editY: number = 0;
  @State private editW: number = 160;
  @State private editH: number = 36;
  /** 编辑的是连线标签（editNode 为连线 id）；容器标题的 editNode 为 "frame:<id>" */
  @State private editLabel: boolean = false;
  @State private statsText: string = '';
  // 卡片工具栏：当前选中（卡片 / 多选 / 连线 / 容器）与开关
  @State private sel: SelInfo = new SelInfo();
  @State private canUndo: boolean = false;
  @State private canRedo: boolean = false;
  /** 手指平移 / 捏合中：标题编辑框先隐去（不失焦），停下后挪到卡片新位置 */
  @State private panning: boolean = false;
  @State private gridOn: boolean = true;
  @State private downstreamOn: boolean = false;
  @State private annotationsOn: boolean = true;
  /** 导图页的手写工具栏：默认折叠，点底部"笔"展开（手写页常显） */
  @State private inkBarOpen: boolean = false;
  /** 笔工具下选中了卡片又接着在空白处写：卡片工具栏先让给手写，选中变了再出来 */
  @State private cardBarDismissed: boolean = false;
  @State private canvasW: number = 800;
  // 卡片就地编辑：标题 + 正文一个 RichEditor，盖在 100% 缩放的卡片上；默认书写板代替键盘
  @State private cardEditing: boolean = false;
  @State private cardX: number = 0;
  @State private cardY: number = 0;
  @State private cardZoom: number = 1;
  @State private cardW: number = 280;
  @State private cardMinH: number = 44;
  /** 编辑时光标处的格式（通用工具栏“开始”显示） */
  @State private fmtSize: number = BODY_DEFAULT_SIZE;
  @State private fmtColor: string = '';
  @State private fmtFont: string = '';
  @State private fmtBold: boolean = false;
  @State private fmtItalic: boolean = false;
  @State private fmtUnderline: boolean = false;
  @State private canvasH: number = 800;
  /** 通用工具栏拖到的纵向位置（与 NoteToolbar 共用同一个持久化键）和实际高度：编辑卡片时据此避开它 */
  @StorageLink('motuRibbonDY') ribbonDY: number = 0;
  private ribbonH: number = 44;
  private cardSession: CardTextSession = new CardTextSession();
  private cardNode: string = '';
  /** 打开编辑框的时间：刚打开的一小会儿不因为旧状态里的选中而收起 */
  private cardOpenedAt: number = 0;
  private fontsAsked: boolean = false;
  /** 工具栏“连线”：起点卡片 id；非空时下一次点中的另一张卡片就是终点（四边连接点已不能拖着拉线） */
  @State private linkFrom: string = '';
  // 卡片公式面板（文档/04 3.2）
  @State private formulaSheet: boolean = false;
  @State private formulaInit: string = '';
  private formulaNode: string = '';
  /** 公式面板给谁用：card = 卡片公式块；inline = 正文就地编辑里的行内公式（formulaUri 非空 = 改那一个） */
  private formulaTarget: string = 'card';
  private formulaUri: string = '';
  /** 已在渲染 / 已交给引擎的公式图 key（images_needed 去重） */
  private imagesSent: Set<string> = new Set<string>();
  private selKey: string = '';
  /** 选中的最新位置（不放进 @State，免得拖动时每帧刷新工具栏） */
  private selRect: number[] = [];
  /** 最近一次引擎状态（平移结束等没有附带状态的时机用它） */
  private lastState?: CanvasState;
  private lastEditRev: number = 0;
  private lastToastRev: number = 0;
  /** 切到"选择"前用的笔刷槽，点"笔"时回到它 */
  private lastPenTool: number = 0;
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
    // 卡片就地编辑开着就先把内容交给原来的笔记
    this.commitCard();
    this.lastEditRev = 0;
    this.lastToastRev = 0;
    this.selKey = '';
    this.lastState = undefined;
    this.sel = new SelInfo();
    this.formulaSheet = false;
    this.imagesSent.clear();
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
      // 画布上默认用笔写（手写工具栏折叠）；手指平移 / 缩放 / 点选 / 拖卡片，笔点一下卡片即选中
      this.lastPenTool = this.model.penTool < this.model.penSlots.length ? this.model.penTool : 0;
      this.actions.selectTool(this.lastPenTool);
      this.inkBarOpen = false;
      this.send(EngineCommands.setFingerInk(this.model.fingerInk));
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
    if (ev.event === 'state') {
      this.refreshCanvasState(ev.state);
    } else if (ev.event === 'pan') {
      this.panning = ev.on;
      if (!ev.on) {
        this.refreshCanvasState(undefined);
      }
    } else if (ev.event === 'writing') {
      // 笔工具下开始在空白处写：卡片工具栏让回手写（直到再选中别的）
      if (ev.on && this.mapTool() === MapTool.Pen && this.sel.kind !== 'none') {
        this.cardBarDismissed = true;
      }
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

  // ---------------- 卡片标题 / 容器标题 / 连线标签编辑 ----------------

  /** 引擎请求编辑（双击 / 再点已选中的卡片）：点中标题 → 贴卡片的标题框；正文 / 公式 → 对应面板 */
  private beginEditPart(nodeId: string, part: string): void {
    const onSel: boolean = this.sel.kind === 'card' && this.sel.id === nodeId;
    if (part === 'formula' && onSel) {
      if (this.cardEditing) {
        this.commitCard();
      }
      this.openFormula();
    } else {
      this.openCardEditor(nodeId, part === 'body' ? 'body' : 'title');
    }
  }

  /** 卡片或容器（"frame:<id>"）标题；标题为空的新卡片编辑框留空、占位提示 */
  private beginEdit(nodeId: string, fresh: boolean = false): void {
    if (this.handle === 0 || nodeId.length === 0) {
      return;
    }
    if (!nodeId.startsWith('frame:')) {
      // 卡片：标题 + 正文就地编辑（容器标题、连线标签仍用下面的输入框）
      this.openCardEditor(nodeId, 'title');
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
      const blank: boolean = fresh || r.title.length === 0;
      this.editNode = r.id;
      this.editLabel = false;
      this.editText = blank ? '' : r.title;
      this.editPlaceholder = blank ? (r.title.length > 0 ? r.title : '输入标题') : '';
      // 编辑框正好盖在卡片标题行（容器为标题栏）上，不挡正文和公式；之后随状态跟着卡片走（followEditor）
      this.editX = r.rect[0];
      this.editY = r.rect[1];
      this.editW = Math.max(r.rect[2], 160);
      this.editH = Math.max(r.title_h > 0 ? r.title_h : r.rect[3], 36);
      this.showEditor();
    } catch (e) {
      Log.w(`nodeRect 解析失败 ${raw}`);
    }
  }

  /** 连线标签：编辑框放在曲线中点 */
  private beginLabelEdit(): void {
    if (this.sel.kind !== 'link' || this.selRect.length < 2) {
      return;
    }
    this.editNode = this.sel.id;
    this.editLabel = true;
    this.editText = this.sel.label;
    this.editPlaceholder = this.sel.label.length > 0 ? '' : '输入标签';
    this.editW = 200;
    this.editH = 36;
    this.editX = this.selRect[0] - this.editW / 2;
    this.editY = this.selRect[1] - this.editH / 2;
    this.showEditor();
  }

  private showEditor(): void {
    this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.editing = true;
    });
    // defaultFocus 只在页面首次渲染时生效：编辑框挂上树后主动要焦点，弹出就能直接输入（不用再点一下）
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(TITLE_EDITOR_ID);
      } catch (e) {
        Log.w('标题编辑框获取焦点失败');
      }
    }, 30);
  }

  private commitEdit(): void {
    if (!this.editing) {
      return;
    }
    const text: string = this.editText.trim();
    if (this.editLabel) {
      this.send(EngineCommands.setLinkLabel(this.editNode, text));  // 空串 = 去掉标签
    } else if (text.length > 0 && this.editNode.startsWith('frame:')) {
      this.send(EngineCommands.setFrameTitle(this.editNode.substring('frame:'.length), text));
    } else if (text.length > 0) {
      this.send(EngineCommands.setTitle(this.editNode, text));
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
    if (this.editing || this.cardEditing || this.handle === 0) {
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
          this.beginEdit(r.node, true);
        }
      } catch (err) {
        Log.w(`解析 ${result} 失败`);
      }
    }
    return true;
  }

  /** F2：编辑当前选中的卡片标题 / 容器标题 / 连线标签 */
  private editSelection(): void {
    if (this.sel.kind === 'card') {
      this.beginEdit(this.sel.id);
    } else if (this.sel.kind === 'frame') {
      this.beginEdit(`frame:${this.sel.id}`);
    } else if (this.sel.kind === 'link') {
      this.beginLabelEdit();
    }
  }

  private send(json: string): string {
    if (this.handle === 0) {
      return '';
    }
    return nativeEngine.applyCommand(this.handle, json);
  }

  // ---------------- 底部工具条（选择 · 卡片 · 容器 · 笔 · 更多） ----------------

  private mapTool(): MapTool {
    return this.model.penTool === TOOL_SELECT || this.model.penTool === TOOL_HAND ? MapTool.Select : MapTool.Pen;
  }

  private chooseSelect(): void {
    if (this.model.penTool < this.model.penSlots.length) {
      this.lastPenTool = this.model.penTool;
    }
    this.actions?.selectTool(TOOL_SELECT);
    this.inkBarOpen = false;
  }

  /** 已经在用笔：展开 / 折叠手写工具栏；否则切回上次的笔并展开 */
  private choosePen(): void {
    if (this.mapTool() === MapTool.Pen) {
      this.inkBarOpen = !this.inkBarOpen;
      return;
    }
    this.actions?.selectTool(this.lastPenTool);
    this.inkBarOpen = true;
  }

  /** 视口中央新建卡片，直接进入标题编辑 */
  private addCardAndEdit(): void {
    const result: string = this.send(EngineCommands.addCard(''));
    try {
      const r: AddResult = JSON.parse(result) as AddResult;
      if (r.ok && r.node !== undefined && r.node.length > 0) {
        this.beginEdit(r.node, true);
      }
    } catch (err) {
      Log.w(`解析 ${result} 失败`);
    }
  }

  /** 卡片工具栏的新建：child / sibling 以选中卡片为准，新建后直接编辑标题 */
  private addAndEdit(kind: string): void {
    if (kind === 'card') {
      this.addCardAndEdit();
      return;
    }
    const result: string = this.send(kind === 'child' ? EngineCommands.addChild('$selection', '') :
    EngineCommands.addSibling('$selection', ''));
    try {
      const r: AddResult = JSON.parse(result) as AddResult;
      if (r.ok && r.node !== undefined && r.node.length > 0) {
        this.beginEdit(r.node, true);
      }
    } catch (err) {
      Log.w(`解析 ${result} 失败`);
    }
  }

  // ---------------- 引擎状态 ----------------

  /**
   * 原生层每画完一帧都随 state 事件带来状态（不再调 getStateJson：它要拿引擎锁，会让 UI 线程等工作线程，拖慢触摸）。
   * 这里刷新卡片工具栏的选中，处理引擎发起的编辑请求（拉线建卡、双击空白建卡、再点已选中的卡片）和提示；
   * 标题编辑框跟着卡片走（拖把手移动、平移缩放之后都贴在卡片上）。
   */
  private refreshCanvasState(incoming: CanvasState | undefined): void {
    if (this.handle === 0 || !this.isMap()) {
      return;
    }
    if (incoming !== undefined && incoming !== null) {
      this.lastState = incoming;
    }
    const st: CanvasState | undefined = this.lastState;
    if (st === undefined) {
      return;
    }
    this.gridOn = st.grid !== false;
    this.downstreamOn = st.downstream === true;
    this.annotationsOn = st.annotations !== false;
    this.canUndo = st.can_undo === true;
    this.canRedo = st.can_redo === true;
    if (st.toast !== undefined && st.toast.rev !== this.lastToastRev) {
      this.lastToastRev = st.toast.rev;
      if (st.toast.text.length > 0) {
        this.actions?.showToast(st.toast.text);
      }
    }
    const s: SelInfo = st.sel !== undefined ? st.sel : new SelInfo();
    const key: string = `${s.kind}|${s.id}|${s.count}|${s.color}|${s.density}|${s.collapsed}|${s.has_children}|` +
      `${s.link_kind}|${s.arrow}|${s.label}|${s.frame_title}|${s.body}|${s.formula}|${s.font_size}|` +
      `${s.title_color}|${s.title_font}|${s.title_bold}|${JSON.stringify(s.rich ?? [])}`;
    // 只有内容变了才换 @State（拖动时每帧都来 state，不必每帧刷新工具栏）
    if (key !== this.selKey) {
      if (s.kind !== this.sel.kind || s.id !== this.sel.id) {
        this.cardBarDismissed = false;
        // “连线”选目标：点中另一张卡片就连上；点空白 / 连线 / 容器就取消
        if (this.linkFrom.length > 0) {
          const from: string = this.linkFrom;
          this.linkFrom = '';
          if (s.kind === 'card' && s.id !== from) {
            this.send(EngineCommands.linkCards(from, s.id));
          } else if (s.kind !== 'card') {
            this.actions?.showToast('已取消连线');
          }
        }
      }
      this.selKey = key;
      this.sel = s;
    }
    // 点画布别处（选中离开了正在编辑的卡片）= 完成；刚打开时的旧状态不算
    if (this.cardEditing && (s.kind !== 'card' || s.id !== this.cardNode) && Date.now() - this.cardOpenedAt > 400) {
      this.commitCard();
    }
    this.selRect = s.rect;
    if (st.edit_req !== undefined && st.edit_req.rev !== this.lastEditRev) {
      this.lastEditRev = st.edit_req.rev;
      this.beginEditPart(st.edit_req.id, st.edit_req.part);
    } else if (this.editing) {
      this.followEditor(st);
    }
    if (this.cardEditing) {
      this.followCard(st);
    }
    // 打开笔记 / 复制卡片后引擎还没有的公式图：渲染（多半命中磁盘缓存）后交给引擎
    if (st.images_needed !== undefined) {
      for (const need of st.images_needed) {
        if (!this.imagesSent.has(need.key)) {
          this.imagesSent.add(need.key);
          this.supplyImage(need);
        }
      }
    }
  }

  private async supplyImage(need: NeededImage): Promise<void> {
    const r: FormulaImage = await FormulaService.render(need.tex);
    if (!r.ok || r.key !== need.key || this.handle === 0) {
      return;
    }
    const px: FormulaPixels | undefined = await FormulaService.pixels(r);
    if (px !== undefined && this.handle !== 0) {
      nativeEngine.setImage(this.handle, r.key, px.buf, px.w, px.h);
    }
  }

  // ---------------- 连线（工具栏按钮） ----------------

  private toggleLink(): void {
    if (this.linkFrom.length > 0) {
      this.linkFrom = '';
      this.actions?.showToast('已取消连线');
      return;
    }
    if (this.sel.kind !== 'card') {
      return;
    }
    this.linkFrom = this.sel.id;
    this.actions?.showToast('点要连到的那张卡片');
  }

  // ---------------- 卡片公式 ----------------

  private openFormula(): void {
    if (this.sel.kind !== 'card') {
      return;
    }
    this.formulaTarget = 'card';
    this.formulaNode = this.sel.id;
    this.formulaInit = this.sel.formula ?? '';
    this.formulaSheet = true;
  }

  /** 工具栏“公式”：编辑中插在光标处；选中卡片没在编辑时加在正文末尾（写完手动点“插入”） */
  private onToolbarFormula(): void {
    if (this.cardEditing) {
      this.openInlineFormula('');
      return;
    }
    if (this.sel.kind !== 'card') {
      return;
    }
    this.formulaTarget = 'append';
    this.formulaNode = this.sel.id;
    this.formulaUri = '';
    this.formulaInit = '';
    this.formulaSheet = true;
  }

  /** 正文里点了公式（uri）/ 工具栏“公式”（空串）：弹公式面板，确定后回填到正文 */
  private openInlineFormula(uri: string): void {
    const f: InlineFormula | undefined = uri.length > 0 ? this.cardSession.formulaOf(uri) : undefined;
    this.formulaTarget = 'inline';
    this.formulaUri = f !== undefined ? uri : '';
    this.formulaInit = f !== undefined ? f.tex : '';
    this.formulaSheet = true;
  }

  private refocusCard(): void {
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(CARD_EDITOR_ID);
      } catch (e) {
        Log.w('正文编辑框重新获取焦点失败');
      }
    }, 350);
  }

  /** 插入 / 更新：先把图交给引擎，再给卡片挂上 LaTeX + 图键 + 尺寸 */
  private async applyFormula(tex: string, r: FormulaImage): Promise<void> {
    this.formulaSheet = false;
    if (this.formulaTarget === 'inline') {
      if (this.cardEditing) {
        await this.cardSession.insertFormula(tex, this.formulaUri);
        this.refocusCard();
      }
      return;
    }
    const px: FormulaPixels | undefined = await FormulaService.pixels(r);
    if (px === undefined || this.handle === 0) {
      this.actions?.showToast('公式图生成失败');
      return;
    }
    nativeEngine.setImage(this.handle, r.key, px.buf, px.w, px.h);
    this.imagesSent.add(r.key);
    if (this.formulaTarget === 'append') {
      // 选中卡片时插入：作为行内公式加在正文末尾
      try {
        const info: CardInfo = JSON.parse(this.send(EngineCommands.getCard(this.formulaNode))) as CardInfo;
        const runs: RichRun[] = info.rich ?? [];
        const m: RichRun = new RichRun();
        m.t = 'math';
        m.tex = tex;
        m.key = r.key;
        m.w = r.w;
        m.h = r.h;
        runs.push(m);
        this.send(EngineCommands.setCardRich(this.formulaNode, runs));
      } catch (e) {
        Log.w(`公式加到卡片失败 ${JSON.stringify(e)}`);
      }
      return;
    }
    this.send(EngineCommands.setCardFormula(this.formulaNode, tex, r.key, r.w, r.h));
  }

  private removeFormula(): void {
    this.formulaSheet = false;
    if (this.formulaTarget === 'inline') {
      if (this.cardEditing) {
        this.cardSession.removeFormula(this.formulaUri);
        this.refocusCard();
      }
      return;
    }
    if (this.formulaTarget === 'append') {
      return;
    }
    this.send(EngineCommands.setCardFormula(this.formulaNode, '', '', 0, 0));
  }

  /** 公式面板高度：MathLive 输入框 + 数学虚拟键盘 + 按钮行；横屏时按窗口高度收，免得超出屏幕 */
  private formulaSheetHeight(): number {
    return Math.max(420, Math.min(680, this.model.heightVp - 110));
  }

  @Builder
  formulaSheetContent() {
    FormulaEditor({
      initial: this.formulaInit,
      contentHeight: this.formulaSheetHeight() - 72,  // 减去面板标题栏

      assetsRoot: this.actions === undefined ? '' : this.actions.assetsRoot(),
      onInsert: (tex: string, r: FormulaImage) => {
        this.applyFormula(tex, r);
      },
      onRemove: () => this.removeFormula(),
      onCancel: () => {
        this.formulaSheet = false;
      }
    })
  }

  /** 编辑框贴着正在编辑的卡片 / 容器标题栏 / 连线中点 */
  private followEditor(st: CanvasState): void {
    if (this.editLabel) {
      if (this.selRect.length >= 2) {
        this.editX = this.selRect[0] - this.editW / 2;
        this.editY = this.selRect[1] - this.editH / 2;
      }
      return;
    }
    if (st.nodes === undefined) {
      return;
    }
    for (const n of st.nodes) {
      if (n.id === this.editNode && n.rect.length >= 4) {
        this.editX = n.rect[0];
        this.editY = n.rect[1];
        this.editH = Math.max(n.title_h > 0 ? n.title_h : n.rect[3], 36);
        return;
      }
    }
  }

  // ---------------- 卡片内容（正文）面板 ----------------

  /** 字体菜单只列系统里真有的字体（引擎读系统字体配置） */
  private askFonts(): void {
    if (!this.fontsAsked && this.handle !== 0) {
      this.fontsAsked = true;
      TextStyles.setFamilies(this.send(EngineCommands.fontFamilies()));
    }
  }

  private rectOf(id: string): number[] {
    const raw: string = nativeEngine.nodeRect(this.handle, id);
    try {
      const r: NodeRectInfo = JSON.parse(raw) as NodeRectInfo;
      return r.rect.length >= 4 ? r.rect : [];
    } catch (e) {
      Log.w(`nodeRect 解析失败 ${raw}`);
      return [];
    }
  }

  /**
   * 双击卡片 / 工具栏“编辑” / 新建卡片：视角不动，编辑框按画布缩放盖在卡片上（所见即所得）；
   * 画布缩得太小（< 70%）写不了时，以卡片中心放大到 100%（卡片留在原处）。文字用系统输入法（可切手写键盘）。
   * part：title = 光标放标题末尾；body = 放最后
   */
  private openCardEditor(id: string, part: string): void {
    if (this.handle === 0 || id.length === 0) {
      return;
    }
    if (this.cardEditing) {
      this.commitCard();
    }
    let info: CardInfo;
    try {
      info = JSON.parse(this.send(EngineCommands.getCard(id))) as CardInfo;
    } catch (e) {
      Log.w(`get_card 解析失败 ${id}`);
      return;
    }
    if (!info.ok) {
      return;
    }
    this.editing = false;
    this.askFonts();
    let rect: number[] = this.rectOf(id);
    if (rect.length < 4) {
      return;
    }
    // 缩放在状态的 viewport.zoom 里（读错成顶层 zoom 时一律当 1：编辑框比卡片大、画布也不放大）
    let zoom: number = zoomOf(this.lastState) > 0 ? zoomOf(this.lastState) : 1;
    if (zoom < 0.7) {
      this.send(EngineCommands.zoomAt(rect[0] + rect[2] / 2, rect[1] + rect[3] / 2, 1 / zoom));
      zoom = 1;
      rect = this.rectOf(id);
      if (rect.length < 4) {
        return;
      }
    }
    const session: CardTextSession = new CardTextSession();
    session.info = info;
    session.part = part;
    session.onFormulaTap = (uri: string) => this.openInlineFormula(uri);
    session.onFormat = (f: TextFormat) => {
      this.fmtSize = f.size;
      this.fmtColor = f.color;
      this.fmtFont = f.font;
      this.fmtBold = f.bold;
      this.fmtItalic = f.italic;
      this.fmtUnderline = f.underline;
    };
    this.cardSession = session;
    this.cardNode = id;
    this.cardOpenedAt = Date.now();
    this.cardZoom = zoom;
    this.cardX = rect[0];
    this.cardY = rect[1];
    this.cardW = Math.max(rect[2] / zoom, 200);
    this.cardMinH = rect[3] / zoom;
    // 键盘弹出时画布缩短（RESIZE）：顶部的通用工具栏不动，被拖到下面的也收在键盘上方
    try {
      this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
    } catch (e) {
      Log.w('设置键盘避让失败');
    }
    this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
      this.cardEditing = true;
    });
    this.ensureCardVisible();
  }

  /**
   * 卡片被工具栏或键盘挡住时平移到看得见（只在需要时动，视角尽量不变）。
   * 工具栏在上半屏：卡片顶边要在它下面；在下半屏：卡片底边要在它上面。
   */
  private ensureCardVisible(): void {
    const top: number = this.cardY;
    const bottom: number = this.cardY + this.cardMinH * this.cardZoom;
    const barTop: number = this.topInset + RIBBON_TOP_GAP +
      Math.max(0, Math.min(this.ribbonDY, this.canvasH - this.topInset - RIBBON_TOP_GAP - this.ribbonH - 8));
    const barBottom: number = barTop + this.ribbonH;
    let lo: number = this.topInset + 16;
    let hi: number = this.canvasH - 16;
    if (barTop + this.ribbonH / 2 < this.canvasH / 2) {
      lo = barBottom + 8;
    } else {
      hi = barTop - 8;
    }
    let dy: number = 0;
    if (bottom > hi) {
      dy = Math.max(hi - bottom, lo - top);  // 太高放不下时以顶边为准
    } else if (top < lo) {
      dy = Math.min(lo - top, Math.max(0, hi - bottom));
    }
    if (Math.abs(dy) > 1) {
      this.send(EngineCommands.panBy(0, dy));
    }
  }

  private followCard(st: CanvasState): void {
    if (st.nodes === undefined) {
      return;
    }
    for (const n of st.nodes) {
      if (n.id === this.cardNode && n.rect.length >= 4) {
        this.cardX = n.rect[0];
        this.cardY = n.rect[1];
        if (zoomOf(st) > 0) {
          this.cardZoom = zoomOf(st);
        }
        return;
      }
    }
  }

  /** 完成 / 点别处：读回标题 + 样式 + 正文一次交给引擎（没变不发，免得多一步撤销），收起编辑框 */
  private commitCard(): void {
    const node: string = this.cardNode;
    this.cardNode = '';
    this.cardEditing = false;
    try {
      this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.OFFSET);
    } catch (e) {
      Log.w('恢复键盘避让失败');
    }
    if (node.length === 0 || !this.cardSession.loaded) {
      return;
    }
    try {
      const t: CardText = this.cardSession.collect();
      if (JSON.stringify(t) !== this.cardSession.initialJson) {
        this.send(EngineCommands.setCardText(node, t.title, t.size, t.color, t.font, t.bold, t.runs));
      }
    } catch (e) {
      Log.e(`读回卡片内容失败 ${JSON.stringify(e)}`);
    }
  }

  /**
   * 手写工具栏（Pen Kit 同款形式）。自身居中定位（left 50% 再左移半个自身宽），不用整行透明包裹：
   * 透明包裹会让点工具栏的触摸同时落到下面的画布上（真机：点“下游”前选中先被画布取消了）。
   */
  @Builder
  inkToolbar() {
    InkToolbar({ actions: this.actions, onFit: () => this.send(EngineCommands.fit(0, 0)) })
      .position({ left: '50%', bottom: this.isMap() ? 12 : 16 + this.model.safeBottom })
      .translate({ x: '-50%' })
      .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }

  /** 选择工具下常显；笔工具下选中了卡片 / 连线 / 容器时代替手写工具栏（手写栏自动折起） */
  private showCardBar(): boolean {
    if (this.cardEditing) {
      return true;
    }
    return this.mapTool() === MapTool.Select || (this.sel.kind !== 'none' && !this.cardBarDismissed);
  }

  /** 通用工具栏的“开始”：编辑中改选中 / 接着写的字；没在编辑、选中卡片时改整张卡片 */
  private onFormat(op: string, value: string | number | boolean): void {
    if (this.cardEditing) {
      this.cardSession.format(op, typeof value === 'boolean' ? '' : value as string | number);
      return;
    }
    if (this.sel.kind === 'card' || this.sel.kind === 'cards') {
      this.send(EngineCommands.cardStyle(op, value));
    }
  }

  /** 笔记通用工具栏（选中卡片 / 编辑文字共用一条；可拖动，定位方式同 inkToolbar） */
  @Builder
  cardToolbar() {
    NoteToolbar({
      sel: this.sel,
      gridOn: this.gridOn,
      downstreamOn: this.downstreamOn,
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      maxWidth: Math.min(this.canvasW - 24, 820),
      areaW: this.canvasW,
      areaH: this.canvasH - this.topInset - RIBBON_TOP_GAP,
      linking: this.linkFrom.length > 0,
      editing: this.cardEditing,
      fmtSize: this.fmtSize,
      fmtColor: this.fmtColor,
      fmtFont: this.fmtFont,
      fmtBold: this.fmtBold,
      fmtItalic: this.fmtItalic,
      fmtUnderline: this.fmtUnderline,
      send: (json: string) => {
        this.send(json);
      },
      onUndo: () => this.actions?.undo(),
      onRedo: () => this.actions?.redo(),
      onAdd: (kind: string) => this.addAndEdit(kind),
      onEdit: () => {
        if (this.sel.kind === 'card') {
          this.openCardEditor(this.sel.id, 'body');
        } else {
          this.editSelection();
        }
      },
      onFormula: () => this.onToolbarFormula(),
      onLink: () => this.toggleLink(),
      onFit: () => {
        this.send(EngineCommands.fit(0, 0));
      },
      onFormat: (op: string, value: string | number | boolean) => this.onFormat(op, value),
      onFonts: () => this.askFonts(),
      onDone: () => this.commitCard(),
      onBarSize: (h: number) => {
        this.ribbonH = h;
      }
    })
      .position({ left: '50%', top: this.topInset + RIBBON_TOP_GAP })
      .translate({ x: '-50%' })
      .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }

  @Builder
  mapToolbar() {
    Column() {
      MapToolbar({
        tool: this.mapTool(),
        annotations: this.annotationsOn,
        grid: this.gridOn,
        onSelect: () => this.chooseSelect(),
        onAddCard: () => this.addCardAndEdit(),
        onAddFrame: () => {
          this.send(EngineCommands.addFrame());
        },
        onPen: () => this.choosePen(),
        onTidy: () => {
          this.send(EngineCommands.tidy());
        },
        onAnnotations: (on: boolean) => {
          this.send(EngineCommands.setAnnotations(on));
        },
        onGrid: (on: boolean) => {
          this.send(EngineCommands.setGrid(on));
        },
        onExport: () => this.actions?.showToast('导出：下一版接入（OPML / PNG）')
      })
    }
    .width('100%')
    .padding({ bottom: this.model.safeBottom })
    .backgroundColor($r('sys.color.ohos_id_color_toolbar_bg'))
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
          .onAreaChange((o: Area, n: Area) => {
            this.canvasW = Number(n.width);
            this.canvasH = Number(n.height);
            if (this.cardEditing) {
              this.ensureCardVisible();
            }
          })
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
                this.panning = true;
                nativeEngine.applyCommand(this.handle,
                  EngineCommands.gesture('pinch', 'begin', g.pinchCenterX, g.pinchCenterY, 1, 0, 0));
              })
              .onActionUpdate((g: GestureEvent) => {
                nativeEngine.applyCommand(this.handle,
                  EngineCommands.gesture('pinch', 'update', g.pinchCenterX, g.pinchCenterY, g.scale, 0, 0));
              })
              .onActionEnd(() => {
                nativeEngine.applyCommand(this.handle, EngineCommands.gesture('pinch', 'end', 0, 0, 1, 0, 0));
                this.panning = false;
                this.refreshCanvasState(undefined);
              })
              .onActionCancel(() => {
                nativeEngine.applyCommand(this.handle, EngineCommands.gesture('pinch', 'cancel', 0, 0, 1, 0, 0));
                this.panning = false;
              }),
            // 三指点按撤销（设计规范 6）
            TapGesture({ fingers: 3 }).onAction(() => {
              nativeEngine.applyCommand(this.handle, EngineCommands.gesture('undo3', 'end', 0, 0, 1, 0, 0));
            })
          ))
      }

      if (this.editing) {
        // 就地编辑：正好盖在卡片上（同样的圆角、文字位置），跟着卡片移动；平移 / 缩放中先隐去（保持焦点）
        TextInput({ text: this.editText, placeholder: this.editPlaceholder })
          .id(TITLE_EDITOR_ID)
          .selectAll(this.editPlaceholder.length === 0)
          .position({ x: this.editX, y: this.editY })
          .width(this.editW)
          .height(this.editH)
          .padding({ left: 14, right: 10 })
          .fontSize(15)
          .fontColor(Colors.textPrimary)
          .caretColor(Colors.accent)
          .backgroundColor(Colors.bgContent)
          .borderRadius(10)
          .border({ width: 1.5, color: Colors.accent, radius: 10 })
          .opacity(this.panning ? 0 : 1)
          .defaultFocus(true)
          .enterKeyType(EnterKeyType.Done)
          .onChange((v: string) => {
            this.editText = v;
          })
          .onSubmit(() => this.commitEdit())
          .onBlur(() => this.commitEdit())
          .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
      }

      if (this.cardEditing) {
        // 卡片就地编辑：正好盖在卡片上，跟着卡片走；平移 / 缩放中先隐去（保持焦点）
        CardTextEditor({
          session: this.cardSession,
          zoom: this.cardZoom,
          editorW: this.cardW,
          minH: this.cardMinH
        })
          .position({ x: this.cardX, y: this.cardY })
          .opacity(this.panning ? 0 : 1)
          .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
      }

      if (!this.preview && this.kind === NoteKind.Ink) {
        this.inkToolbar()
      } else if (!this.preview && this.isMap() && this.showCardBar()) {
        this.cardToolbar()
      } else if (!this.preview && this.isMap() && this.inkBarOpen && this.mapTool() === MapTool.Pen) {
        this.inkToolbar()
      }

      if (this.statsText.length > 0) {
        Text(this.statsText)
          .fontSize(11)
          .fontColor(Colors.textSecondary)
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.glassFillStrong)
          .position({ left: 12, bottom: 12 })  // 顶部留给通用工具栏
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
      if (!this.preview && this.isMap()) {
        this.mapToolbar()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgContent)
    // 公式面板（卡片公式块与正文行内公式共用）
    .bindSheet(this.formulaSheet, this.formulaSheetContent(), {
      height: this.formulaSheetHeight(),
      title: { title: '公式' },
      onDisappear: () => {
        this.formulaSheet = false;
      }
    })
  }
}
