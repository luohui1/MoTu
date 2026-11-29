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
import { AppModel, ViewMode } from '../model/AppModel';
import { LayoutMode } from '../layout/Breakpoint';
import { OutlinePanel } from './OutlinePanel';
import { NoteKind } from '../workspace/NoteMeta';
import { Colors, Motion, Radius } from '../design/Tokens';
import { InkToolbar, PEN_BAR_DEFAULT_DOCK, PenBarDock, penBarEdges, penBarShift } from '../design/InkToolbar';
import { MapTool } from '../design/MapToolbar';
import { CardStylePanel, MapContextBar, NoteToolbar } from '../design/CardToolbar';
import { CanvasState, CardInfo, NeededImage, NodeRectInfo, RichRun, SelInfo, TextSelInfo } from './CanvasState';
import { FormulaImage, FormulaPixels, FormulaService } from './FormulaService';
import { FormulaEditor } from './FormulaEditor';
import { HandwritePanel, MODE_MATH, MODE_TEXT } from './HandwritePanel';
import { stepFontSize, TextStyles } from './TextStyles';
import { TOOL_HAND, TOOL_SELECT } from '../design/PenDock';
import { Log } from '../common/Log';
import { EngineSink } from './EngineSink';
import { EngineCommands, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT } from './EngineCommands';
import { hasModifier } from '../layout/Shortcuts';
import { DropHandler, DropItem, DropKind } from '../system/DropHandler';
import { ImportedImage, RichImages } from './RichImages';
import { fileUri } from '@kit.CoreFileKit';

/** 卡片图片：默认显示宽（逻辑像素）、交给引擎的像素长边 */
const CARD_IMG_W: number = 240;
const CARD_IMG_EDGE: number = 1024;

let viewSeq: number = 0;

/** 一段正文占几个位置（文字按 UTF-16，公式算 1；与引擎、系统排版一致） */
function runLen(r: RichRun): number {
  return r.t === 'math' ? 1 : (r.s ?? '').length;
}

function copyRun(r: RichRun): RichRun {
  return JSON.parse(JSON.stringify(r)) as RichRun;
}

function bodyLen(runs: RichRun[]): number {
  let n: number = 0;
  for (const r of runs) {
    n += runLen(r);
  }
  return n;
}

/** 在正文第 idx 位切开（必要时把一段文字拆成两段），返回切点之后第一段的下标 */
function splitRuns(runs: RichRun[], idx: number): number {
  let pos: number = 0;
  for (let i = 0; i < runs.length; i++) {
    if (idx <= pos) {
      return i;
    }
    const n: number = runLen(runs[i]);
    if (idx < pos + n && runs[i].t !== 'math') {
      const s: string = runs[i].s ?? '';
      const a: RichRun = copyRun(runs[i]);
      const b: RichRun = copyRun(runs[i]);
      a.s = s.substring(0, idx - pos);
      b.s = s.substring(idx - pos);
      runs.splice(i, 1, a, b);
      return i + 1;
    }
    pos += n;
  }
  return runs.length;
}

/** 光标前一个字占几个 UTF-16 位（四字节字是 2） */
function charBefore(s: string, at: number): number {
  if (at >= 2) {
    const lo: number = s.charCodeAt(at - 1);
    const hi: number = s.charCodeAt(at - 2);
    if (lo >= 0xDC00 && lo <= 0xDFFF && hi >= 0xD800 && hi <= 0xDBFF) {
      return 2;
    }
  }
  return at >= 1 ? 1 : 0;
}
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
  /** 笔栏停在哪（底部 / 左 / 右，笔栏自己拖动改，PersistentStorage 记住） */
  @StorageLink('motu.penBar.dock') @Watch('pushMinimapInset') penBarDock: number = PEN_BAR_DEFAULT_DOCK;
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
  @State private canvasDragging: boolean = false;
  @State private styleSheet: boolean = false;
  private switchingToInk: boolean = false;
  @State private gridOn: boolean = true;
  @State private downstreamOn: boolean = false;
  @State private minimapOn: boolean = false;
  @State private annotationsOn: boolean = true;
  /** 导图页笔的设置条：默认折叠，再点工具栏的“笔”展开（手写页常显） */
  @State private inkBarOpen: boolean = false;
  @State private canvasW: number = 800;
  @State private canvasH: number = 800;
  // 手写面板（双击卡片 / 工具栏“手写”“公式”）：从画布下方升起，写的字识别后直接进卡片（引擎画，没有悬浮编辑框）
  @State private inking: boolean = false;
  @State private inkMode: number = MODE_TEXT;
  /** 每换一张卡片 +1：面板丢掉板上还没识别完的、属于上一张卡片的字 */
  @State private inkSession: number = 0;
  private inkNode: string = '';
  private inkOpenedAt: number = 0;
  /** 本次编辑的卡片内容（标题 + 正文段）；正在识别、还没定下来的一行在 inkPending */
  private inkTitle: string = '';
  private inkRuns: RichRun[] = [];
  /** 光标：在 title / body 的第几位（UTF-16，公式算 1）；识别的字、空格、换行、公式都插在这里 */
  private inkCaretPart: string = 'body';
  private inkCaret: number = 0;
  private inkPending: string = '';
  /** 新写的字沿用的样式（正文最后一段文字的） */
  private inkStyle: RichRun = new RichRun();
  /** 标题的样式（标题并进正文时带上，看起来不变） */
  private inkTitleStyle: RichRun = new RichRun();
  /** 选中的字（在卡片文字上拖出来）：part + [A, B)；B <= A = 没选 */
  private inkSelPart: string = 'body';
  private inkSelA: number = -1;
  private inkSelB: number = -1;
  private lastTsRev: number = 0;
  @State private hasTextSel: boolean = false;
  @State private textSelStyle: RichRun = new RichRun();
  /** 每新选中一次 +1：工具栏据此自动弹出文字样式面板 */
  @State private textSelRev: number = 0;
  /** 打开手写面板时从“笔”切到了“选择”（在卡片上拖要能选字），收起时切回 */
  private inkRestorePen: boolean = false;
  private fontsAsked: boolean = false;
  /** 工具栏“连线”：起点卡片 id；非空时下一次点中的另一张卡片就是终点（四边连接点已不能拖着拉线） */
  @State private linkFrom: string = '';
  // 卡片公式面板（文档/04 3.2）
  @State private formulaSheet: boolean = false;
  @State private formulaInit: string = '';
  private formulaNode: string = '';
  /** 公式面板给谁用：card = 旧版卡片公式块；append = 加到正文末尾 */
  private formulaTarget: string = 'card';
  /** 已在渲染 / 已交给引擎的公式图 key（images_needed 去重） */
  private imagesSent: Set<string> = new Set<string>();
  /** 全屏看大图（空 = 关） */
  @State private viewUri: string = '';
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
    // 手写面板开着就先把识别好的字交给原来的笔记
    this.closeInk();
    this.lastEditRev = 0;
    this.lastToastRev = 0;
    this.selKey = '';
    this.lastState = undefined;
    this.sel = new SelInfo();
    this.formulaSheet = false;
    this.styleSheet = false;
    this.linkFrom = '';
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
      // 默认导图模式：手指与触控笔均可直接点选卡片、按住拖动、点 ＋ 建卡，避免误触划墨；切到“批注”再拿起笔
      this.lastPenTool = this.model.penTool < this.model.penSlots.length ? this.model.penTool : 0;
      this.chooseSelect();
      this.inkBarOpen = false;
      this.send(EngineCommands.setFingerInk(this.model.fingerInk));
      this.send(EngineCommands.setMinimap(false));
      this.pushMinimapInset();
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

  /**
   * 引擎请求编辑（双击 / 再点已选中的卡片）：
   *   - 点中图片 → 全屏看大图；点中旧公式块 → 公式面板；
   *   - 点中正文公式（math >= 0）或手写面板已开启 → 手写面板；
   *   - 默认走轻量原地输入框（keyboard / M-Pencil 随手写直达，不强弹半屏面板）。
   */
  private beginEditPart(nodeId: string, part: string, index: number = -1, math: number = -1): void {
    const onSel: boolean = this.sel.kind === 'card' && this.sel.id === nodeId;
    if (part === 'image' && onSel && (this.sel.image ?? '').length > 0) {
      this.closeInk();
      this.viewUri = fileUri.getUriFromPath(`${this.imagesDir()}/${this.sel.image}`);
      return;
    }
    if (part === 'formula' && onSel && (this.sel.formula ?? '').length > 0) {
      this.closeInk();
      this.openFormula();
      return;
    }
    if (math >= 0 || this.inking) {
      this.openInk(nodeId, this.inking ? this.inkMode : (part === 'formula' ? MODE_MATH : MODE_TEXT), part, index);
      if (math >= 0 && this.inking && this.inkNode === nodeId) {
        this.selectInk('body', math, math + 1);
      }
      return;
    }
    this.beginEdit(nodeId, false);
  }

  /** 卡片或容器（"frame:<id>"）原地直接编辑；空白卡片不塞默认字样 */
  private beginEdit(nodeId: string, fresh: boolean = false): void {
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
      this.closeInk();
      this.switchingToInk = false;
      this.editNode = r.id;
      this.editLabel = false;
      this.editText = fresh ? '' : r.title;
      this.editPlaceholder = nodeId.startsWith('frame:') ? '容器名称' : '输入内容…';
      this.editW = Math.max(r.rect[2], 188);
      this.editH = Math.max(r.title_h > 0 ? r.title_h : r.rect[3], 42);
      this.editX = Math.max(8, Math.min(Math.max(8, this.canvasW - this.editW - 52), r.rect[0]));
      this.editY = Math.max(8, Math.min(Math.max(8, this.canvasH - this.editH - 12), r.rect[1]));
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
    if (this.switchingToInk) {
      this.switchingToInk = false;
      return;
    }
    const text: string = this.editText.trim();
    const node: string = this.editNode;
    this.editing = false;
    if (this.editLabel) {
      this.send(EngineCommands.setLinkLabel(node, text));  // 空串 = 去掉标签
    } else if (node.startsWith('frame:')) {
      if (text.length > 0) {
        this.send(EngineCommands.setFrameTitle(node.substring('frame:'.length), text));
      }
    } else {
      // 卡片允许保存空串，彻底不再塞默认占位字
      this.send(EngineCommands.setTitle(node, text));
      const nodes: NodeRectInfo[] = this.lastState?.nodes ?? [];
      const isRoot: boolean = nodes.length > 0 && nodes[0].id === node;
      const untitled: boolean = this.title.length === 0 || this.title === '未命名' || this.title === '未命名导图';
      if (isRoot && text.length > 0 && untitled) {
        this.actions?.renameNote(this.noteId, text);
      }
    }
  }

  /** 从原地编辑平滑切到手写 / 公式识别面板 */
  private switchEditorToInk(): void {
    const node: string = this.editNode;
    const text: string = this.editText.trim();
    this.switchingToInk = true;
    this.editing = false;
    if (node.length > 0 && !node.startsWith('frame:') && !this.editLabel) {
      this.send(EngineCommands.setTitle(node, text));
      this.openInk(node, MODE_TEXT);
    }
    this.switchingToInk = false;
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
    if (this.editing || this.inking || this.handle === 0) {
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

  /** 拿起笔：切回上次用的笔（笔刷、颜色、粗细在独立笔栏 InkToolbar 里改） */
  private choosePen(): void {
    if (this.mapTool() === MapTool.Pen) {
      return;
    }
    this.actions?.selectTool(this.lastPenTool);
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

  /** 卡片工具栏与悬浮栏新建：独立新卡片直接进原地输入；子级 / 同级保持空白并选中，方便连续搭树 */
  private addAndEdit(kind: string): void {
    if (kind === 'card') {
      this.addCardAndEdit();
      return;
    }
    this.send(kind === 'child' ? EngineCommands.addChild('$selection', '') :
      EngineCommands.addSibling('$selection', ''));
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
    this.minimapOn = st.minimap === true;
    this.annotationsOn = st.annotations !== false;
    this.canUndo = st.can_undo === true;
    this.canRedo = st.can_redo === true;
    this.canvasDragging = st.dragging === true;
    if (!this.preview && this.noteId === this.model.openedId) {
      if (this.model.canUndo !== this.canUndo) {
        this.model.canUndo = this.canUndo;
      }
      if (this.model.canRedo !== this.canRedo) {
        this.model.canRedo = this.canRedo;
      }
    }
    if (st.toast !== undefined && st.toast.rev !== this.lastToastRev) {
      this.lastToastRev = st.toast.rev;
      if (st.toast.text.length > 0) {
        this.actions?.showToast(st.toast.text);
      }
    }
    const s: SelInfo = st.sel !== undefined ? st.sel : new SelInfo();
    const key: string = `${s.kind}|${s.id}|${s.count}|${s.color}|${s.density}|${s.collapsed}|${s.has_children}|` +
      `${s.has_parent}|${s.link_kind}|${s.arrow}|${s.label}|${s.frame_title}|${s.body}|${s.formula}|${s.font_size}|` +
      `${s.title_color}|${s.title_font}|${s.title_bold}|${s.shape}|${s.fill}|${s.border}|${s.line_dash}|${s.line_w}|` +
      `${JSON.stringify(s.rect ?? [])}|${JSON.stringify(s.rich ?? [])}`;
    // 只有内容或位置变了才更新 @State，保证近场悬浮条跟随视图且不拖慢无变动帧
    if (key !== this.selKey) {
      if (s.kind !== this.sel.kind || s.id !== this.sel.id) {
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
        if (s.kind !== 'card' && s.kind !== 'cards') {
          this.styleSheet = false;
        }
      }
      this.selKey = key;
      this.sel = s;
    }
    // 手写面板开着：点了另一张卡片 = 接着写那一张；点空白 / 连线 / 容器 = 收起。刚打开时的旧状态不算
    if (this.inking && Date.now() - this.inkOpenedAt > 400 && (s.kind !== 'card' || s.id !== this.inkNode)) {
      if (s.kind === 'card') {
        this.openInk(s.id, this.inkMode);
      } else {
        this.closeInk();
      }
    }
    this.selRect = s.rect;
    if (st.text_sel !== undefined && st.text_sel.rev !== this.lastTsRev) {
      const ts: TextSelInfo = st.text_sel;
      this.lastTsRev = ts.rev;
      if (this.inking && ts.id === this.inkNode && ts.start >= 0) {
        this.onEngineTextSel(ts);
      }
    }
    if (st.edit_req !== undefined && st.edit_req.rev !== this.lastEditRev) {
      this.lastEditRev = st.edit_req.rev;
      if (st.edit_req.fresh === true) {
        this.editing = false;
        this.closeInk();
      } else {
        this.beginEditPart(st.edit_req.id, st.edit_req.part, st.edit_req.index ?? -1, st.edit_req.math ?? -1);
      }
    } else if (this.editing) {
      this.followEditor(st);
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
    if (need.file !== undefined && need.file.length > 0) {
      // 卡片图片：读笔记目录 images/ 里的文件
      const px: FormulaPixels | undefined = await RichImages.pixels(`${this.imagesDir()}/${need.file}`, CARD_IMG_EDGE);
      if (px !== undefined && this.handle !== 0) {
        nativeEngine.setImage(this.handle, need.key, px.buf, px.w, px.h);
      }
      return;
    }
    const r: FormulaImage = await FormulaService.render(need.tex ?? '');
    if (!r.ok || r.key !== need.key || this.handle === 0) {
      return;
    }
    const px: FormulaPixels | undefined = await FormulaService.pixels(r);
    if (px !== undefined && this.handle !== 0) {
      nativeEngine.setImage(this.handle, r.key, px.buf, px.w, px.h);
    }
  }

  /** 缩略图避开笔栏：笔栏停右侧时右边让出笔栏宽，停底部时下边让出（真机：停右侧时把缩略图盖住了一半） */
  pushMinimapInset(): void {
    if (this.handle === 0 || !this.isMap()) {
      return;
    }
    const right: number = this.penBarDock === PenBarDock.Right ? 92 : 0;
    const bottom: number = this.penBarDock === PenBarDock.Bottom ? 88 : 0;
    this.send(EngineCommands.setMinimapInset(right, bottom));
  }

  // ---------------- 卡片图片（文档/06 D1） ----------------

  /** 笔记目录 images/（与富文本同一处） */
  private imagesDir(): string {
    const base: string = this.actions === undefined ? '' : this.actions.notePath(this.noteId);
    const slash: number = base.lastIndexOf('/');
    return slash > 0 ? `${base.substring(0, slash)}/images` : '';
  }

  /** 选中的卡片放一张图（第一张）：入库 → 解码交给引擎 → 卡片记下文件名与显示尺寸 */
  private async insertCardImage(uris: string[]): Promise<void> {
    if (uris.length === 0) {
      return;
    }
    if (this.sel.kind !== 'card' || this.handle === 0) {
      this.actions?.showToast('先选中一张卡片，再放图片');
      return;
    }
    const node: string = this.sel.id;
    const dir: string = this.imagesDir();
    if (dir.length === 0) {
      return;
    }
    const imp: ImportedImage | undefined = await RichImages.importImage(uris[0], dir);
    if (imp === undefined) {
      this.actions?.showToast('图片读取失败');
      return;
    }
    const px: FormulaPixels | undefined = await RichImages.pixels(`${dir}/${imp.name}`, CARD_IMG_EDGE);
    if (px === undefined || this.handle === 0) {
      return;
    }
    const key: string = `img:${imp.name}`;
    nativeEngine.setImage(this.handle, key, px.buf, px.w, px.h);
    this.imagesSent.add(key);
    const ui: UIContext = this.getUIContext();
    const w: number = Math.min(CARD_IMG_W, ui.px2vp(imp.w));
    this.send(EngineCommands.setCardImage(node, imp.name, w, w * imp.h / Math.max(1, imp.w)));
  }

  @Builder
  imageViewer() {
    Stack({ alignContent: Alignment.TopEnd }) {
      // 看大图：系统图像分析（长按选字、抠主体）
      Image(this.viewUri)
        .width('100%')
        .height('100%')
        .objectFit(ImageFit.Contain)
        .enableAnalyzer(true)
      Button({ type: ButtonType.Circle }) {
        SymbolGlyph($r('sys.symbol.xmark'))
          .fontSize(20)
          .fontColor([Color.White])
      }
      .width(44)
      .height(44)
      .margin({ top: this.model.safeTop + 12, right: 16 })
      .backgroundColor('#66000000')
      .accessibilityText('关闭')
      .onClick(() => {
        this.viewUri = '';
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Color.Black)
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

  /** 插入 / 更新：先把图交给引擎，再给卡片挂上 LaTeX + 图键 + 尺寸 */
  private async applyFormula(tex: string, r: FormulaImage): Promise<void> {
    this.formulaSheet = false;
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
   * 打开手写面板写这张卡片（双击 / 工具栏“手写”“公式” / 新建卡片）。画布不缩放；卡片被面板挡住时才往上平移。
   * part / index：光标放在点中的字位；没给时新卡片放标题、否则放正文末尾。已经在写这张卡片：只切页 / 挪光标。
   */
  private openInk(id: string, mode: number, part: string = '', index: number = -1): void {
    if (this.handle === 0 || id.length === 0) {
      return;
    }
    if (this.inking && this.inkNode === id) {
      this.inkMode = mode;
      if (index >= 0 && (part === 'title' || part === 'body')) {
        this.finishInkLine();
        this.clearInkSel();
        this.setInkCaret(part, index);
        this.pushCaret();
      }
      return;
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
    if (this.inking) {
      this.finishInkLine();
      this.clearInkSel();
    } else if (this.mapTool() === MapTool.Pen) {
      // 编辑时在卡片文字上拖是选字：笔工具下拖会变成写字，先切到“选择”，收起时切回
      this.inkRestorePen = true;
      this.chooseSelect();
    }
    this.editing = false;
    this.inkNode = info.id.length > 0 ? info.id : id;
    this.loadInk(info);
    if (index >= 0 && (part === 'title' || part === 'body')) {
      this.setInkCaret(part, index);
    } else if (this.inkTitle.trim().length === 0) {
      this.setInkCaret('title', this.inkTitle.length);
    } else {
      this.setInkCaret('body', bodyLen(this.inkRuns));
    }
    this.inkOpenedAt = Date.now();
    this.inkSession++;
    this.inkMode = mode;
    if (!(this.sel.kind === 'card' && this.sel.id === this.inkNode)) {
      this.send(EngineCommands.select(this.inkNode));
    }
    this.pushCaret();
    if (!this.inking) {
      this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
        this.inking = true;
      });
    }
    setTimeout(() => this.ensureInkVisible(), 80);
  }

  /** 从 get_card 读本次编辑的内容（标题、正文段、默认新字样式） */
  private loadInk(info: CardInfo): void {
    this.inkTitle = info.title ?? '';
    this.inkRuns = JSON.parse(JSON.stringify(info.rich ?? [])) as RichRun[];
    this.inkPending = '';
    const st: RichRun = new RichRun();
    for (let i = this.inkRuns.length - 1; i >= 0; i--) {
      const r: RichRun = this.inkRuns[i];
      if (r.t === 'text') {
        st.size = r.size;
        st.color = r.color;
        st.font = r.font;
        st.bold = r.bold;
        st.italic = r.italic;
        st.underline = r.underline;
        break;
      }
    }
    this.inkStyle = st;
    const ts: RichRun = new RichRun();
    ts.t = 'text';
    ts.size = info.font_size ?? 15;
    ts.color = (info.title_color ?? '').length > 0 ? info.title_color : undefined;
    ts.font = (info.title_font ?? '').length > 0 ? info.title_font : undefined;
    ts.bold = info.title_bold === true ? true : undefined;
    this.inkTitleStyle = ts;
  }

  private setInkCaret(part: string, index: number): void {
    let idx: number = index;
    this.inkCaretPart = part === 'title' ? 'title' : 'body';
    if (this.inkCaretPart === 'title' && this.inkTitle.length === 0 && bodyLen(this.inkRuns) > 0) {
      // 标题空着、有正文：引擎不画标题行，第一行就是正文
      this.inkCaretPart = 'body';
      idx = 0;
    }
    const max: number = this.inkCaretPart === 'title' ? this.inkTitle.length : bodyLen(this.inkRuns);
    this.inkCaret = Math.max(0, Math.min(max, idx));
  }

  /** 只挪光标（内容没变）：交给引擎画 */
  private pushCaret(): void {
    if (this.inkNode.length > 0) {
      this.send(EngineCommands.setCaret(this.inkNode, this.inkCaretPart, this.inkCaret + this.inkPending.length));
    }
  }

  private inkPanelH(): number {
    return Math.round(Math.min(260, Math.max(220, this.canvasH * 0.30)));
  }

  /** 卡片被手写面板挡住 / 在屏幕外时平移到看得见（只在需要时动） */
  private ensureInkVisible(): void {
    if (!this.inking || this.inkNode.length === 0) {
      return;
    }
    const r: number[] = this.rectOf(this.inkNode);
    if (r.length < 4) {
      return;
    }
    const lo: number = 12;
    const hi: number = this.canvasH - this.inkPanelH() - 12;
    let dy: number = 0;
    if (r[1] + r[3] > hi) {
      dy = Math.max(hi - r[1] - r[3], lo - r[1]);  // 太高放不下时以顶边为准
    } else if (r[1] < lo) {
      dy = Math.min(lo - r[1], Math.max(0, hi - r[1] - r[3]));
    }
    let dx: number = 0;
    if (r[0] + r[2] > this.canvasW - 12) {
      dx = Math.max(this.canvasW - 12 - r[0] - r[2], 12 - r[0]);
    } else if (r[0] < 12) {
      dx = 12 - r[0];
    }
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      this.send(EngineCommands.panBy(dx, dy));
    }
  }

  /** 新字的样式：沿用光标前一段文字的（没有就后一段、再没有用正文默认） */
  private styledRun(s: string, runs: RichRun[], at: number): RichRun {
    let ref: RichRun = this.inkStyle;
    if (at > 0 && runs[at - 1].t === 'text') {
      ref = runs[at - 1];
    } else if (at < runs.length && runs[at].t === 'text') {
      ref = runs[at];
    }
    const r: RichRun = new RichRun();
    r.t = 'text';
    r.s = s;
    r.size = ref.size;
    r.color = ref.color;
    r.font = ref.font;
    r.bold = ref.bold;
    r.italic = ref.italic;
    r.underline = ref.underline;
    return r;
  }

  /** 在光标处插入文字（选中了字就替换掉），光标挪到它后面 */
  private insertInk(s: string): void {
    if (s.length === 0) {
      return;
    }
    this.deleteInkSel();
    if (this.inkCaretPart === 'title') {
      this.inkTitle = this.inkTitle.substring(0, this.inkCaret) + s + this.inkTitle.substring(this.inkCaret);
    } else {
      const at: number = splitRuns(this.inkRuns, this.inkCaret);
      this.inkRuns.splice(at, 0, this.styledRun(s, this.inkRuns, at));
    }
    this.inkCaret += s.length;
  }

  /** 把当前内容（含正在识别的一行，插在光标处）实时交给引擎画，光标一起；一次编辑里连续发只算一步撤销 */
  private pushInk(): void {
    if (this.inkNode.length === 0) {
      return;
    }
    const runs: RichRun[] = this.inkRuns.map((r: RichRun) => copyRun(r));
    let title: string = this.inkTitle;
    const p: string = this.inkPending;
    if (p.length > 0) {
      if (this.inkCaretPart === 'title') {
        title = title.substring(0, this.inkCaret) + p + title.substring(this.inkCaret);
      } else {
        const at: number = splitRuns(runs, this.inkCaret);
        runs.splice(at, 0, this.styledRun(p, runs, at));
      }
    }
    this.send(EngineCommands.setCardLive(this.inkNode, title, runs, this.inkCaretPart, this.inkCaret + p.length));
  }

  /** 正在识别的一行按现在的结果定下来 */
  private finishInkLine(): void {
    if (this.inkPending.length > 0) {
      const p: string = this.inkPending;
      this.inkPending = '';
      this.insertInk(p);
      this.pushInk();
    }
  }

  /** 面板交来整行识别结果：final = 已定下来（板已清） */
  private onInkText(s: string, final: boolean): void {
    if (this.inkNode.length === 0) {
      return;
    }
    if (final) {
      this.inkPending = '';
      this.insertInk(s);
    } else {
      this.inkPending = s;
    }
    this.pushInk();
  }

  /**
   * 退格：删光标前一个字 / 公式。正文开头退格 = 和标题那一行合并（Word 的合并段落）：
   * 第一行全是文字就接到标题后面；有公式（标题放不了公式）就反过来，把标题带着标题样式并进正文，
   * 标题留空（引擎不再画空标题行），看起来就是一行
   */
  private inkBackspace(): void {
    if (this.deleteInkSel()) {
      return;  // 选中了字：退格 = 删掉选中的
    }
    if (this.inkCaretPart === 'title') {
      const k: number = charBefore(this.inkTitle, this.inkCaret);
      if (k > 0) {
        this.inkTitle = this.inkTitle.substring(0, this.inkCaret - k) + this.inkTitle.substring(this.inkCaret);
        this.inkCaret -= k;
      }
      return;
    }
    if (this.inkCaret > 0) {
      const at: number = splitRuns(this.inkRuns, this.inkCaret);
      const prev: RichRun = this.inkRuns[at - 1];
      if (prev.t === 'math') {
        this.inkRuns.splice(at - 1, 1);
        this.inkCaret -= 1;
        return;
      }
      const s: string = prev.s ?? '';
      const k: number = Math.max(1, charBefore(s, s.length));
      prev.s = s.substring(0, s.length - k);
      if (prev.s.length === 0) {
        this.inkRuns.splice(at - 1, 1);
      }
      this.inkCaret -= k;
      return;
    }
    let text: string = '';
    let take: number = 0;
    let ok: boolean = true;
    for (const r of this.inkRuns) {
      if (r.t === 'math') {
        ok = false;
        break;
      }
      const s: string = r.s ?? '';
      const nl: number = s.indexOf('\n');
      if (nl >= 0) {
        text += s.substring(0, nl);
        take += nl + 1;
        break;
      }
      text += s;
      take += s.length;
    }
    const join: number = this.inkTitle.length;
    if (join === 0) {
      return;  // 没有标题可并
    }
    if (ok) {
      if (take > 0) {
        const at: number = splitRuns(this.inkRuns, take);
        this.inkRuns.splice(0, at);
        this.inkTitle += text;
      }
      this.inkCaretPart = 'title';
      this.inkCaret = join;
      return;
    }
    const tr: RichRun = copyRun(this.inkTitleStyle);
    tr.s = this.inkTitle;
    this.inkRuns.splice(0, 0, tr);
    this.inkTitle = '';
    this.inkCaretPart = 'body';
    this.inkCaret = join;
  }

  /** 回车：标题里 = 光标后面的字挪到正文第一行（光标跟过去）；正文里 = 插入换行 */
  private inkEnter(): void {
    this.deleteInkSel();
    if (this.inkCaretPart !== 'title') {
      this.insertInk('\n');
      return;
    }
    const tail: string = this.inkTitle.substring(this.inkCaret);
    this.inkTitle = this.inkTitle.substring(0, this.inkCaret);
    const ins: string = tail + (bodyLen(this.inkRuns) > 0 ? '\n' : '');
    if (ins.length > 0) {
      const at: number = splitRuns(this.inkRuns, 0);
      this.inkRuns.splice(at, 0, this.styledRun(ins, this.inkRuns, at));
    }
    this.inkCaretPart = 'body';
    this.inkCaret = 0;
  }

  private onInkKey(k: string): void {
    if (this.inkNode.length === 0) {
      return;
    }
    if (k === 'done') {
      this.closeInk();
      return;
    }
    if (k === 'backspace') {
      this.inkBackspace();
    } else if (k === 'space') {
      this.insertInk(' ');
    } else if (k === 'enter') {
      this.inkEnter();
    }
    this.pushInk();
  }

  /** 面板公式页“插入”：先把公式图交给引擎，再作为行内公式插在光标处（光标在标题里时放到正文开头：标题放不了公式） */
  private async insertInkFormula(tex: string): Promise<void> {
    const node: string = this.inkNode;
    const r: FormulaImage = await FormulaService.render(tex);
    if (!r.ok) {
      this.actions?.showToast('公式图生成失败');
      return;
    }
    const px: FormulaPixels | undefined = await FormulaService.pixels(r);
    if (px === undefined || this.handle === 0) {
      this.actions?.showToast('公式图生成失败');
      return;
    }
    nativeEngine.setImage(this.handle, r.key, px.buf, px.w, px.h);
    this.imagesSent.add(r.key);
    if (node.length === 0 || node !== this.inkNode) {
      return;
    }
    this.finishInkLine();
    this.deleteInkSel();
    const m: RichRun = new RichRun();
    m.t = 'math';
    m.tex = tex;
    m.key = r.key;
    m.w = r.w;
    m.h = r.h;
    if (this.inkCaretPart === 'title') {
      this.inkCaretPart = 'body';
      this.inkCaret = 0;
    }
    const at: number = splitRuns(this.inkRuns, this.inkCaret);
    this.inkRuns.splice(at, 0, m);
    this.inkCaret += 1;
    this.pushInk();
  }

  /** 引擎交来拖出的选区：起止相同 = 只挪光标 */
  private onEngineTextSel(ts: TextSelInfo): void {
    this.finishInkLine();
    const part: string = ts.part === 'title' ? 'title' : 'body';
    if (ts.end > ts.start) {
      this.selectInk(part, ts.start, ts.end, false);
    } else {
      this.clearInkSel();
      this.setInkCaret(part, ts.start);
      this.pushCaret();
    }
  }

  /** 选中 [a, b)：光标放在末尾，引擎画高亮，工具栏自动弹出文字样式面板 */
  private selectInk(part: string, a: number, b: number, tellEngine: boolean = true): void {
    this.inkSelPart = part === 'title' ? 'title' : 'body';
    this.inkSelA = a;
    this.inkSelB = b;
    this.setInkCaret(this.inkSelPart, b);
    this.hasTextSel = true;
    this.textSelStyle = this.selStyleOf();
    if (tellEngine) {
      this.send(EngineCommands.setTextSel(this.inkNode, this.inkSelPart, a, b));
    }
    this.pushCaret();
    this.textSelRev++;
  }

  /**
   * 行内公式没设字号时跟着前面那段文字的字号走（引擎排版规则）。改字号前先把每个公式现在的大小固定下来，
   * 改文字时公式就不跟着变（用户：改文字大小公式也跟着改了）
   */
  private pinMathSizes(): void {
    let last: number = 13;
    for (const r of this.inkRuns) {
      if (r.t === 'text') {
        last = r.size ?? 13;
      } else if (r.size === undefined) {
        r.size = last;
      }
    }
  }

  /** 选区里第一段文字的样式（标题选区 = 标题样式），给工具栏“文字”显示 */
  private selStyleOf(): RichRun {
    if (this.inkSelPart === 'title') {
      return copyRun(this.inkTitleStyle);
    }
    let pos: number = 0;
    let last: number = 13;
    for (const r of this.inkRuns) {
      const n: number = runLen(r);
      if (pos + n > this.inkSelA && pos < this.inkSelB) {
        const st: RichRun = copyRun(r);
        st.size = r.size ?? last;  // 没设字号的公式按前面文字的字号显示
        return st;
      }
      if (r.t === 'text') {
        last = r.size ?? 13;
      }
      pos += n;
    }
    return copyRun(this.inkStyle);
  }

  /** 取消选区（引擎的高亮一起收起） */
  private clearInkSel(): void {
    if (this.inkSelA >= 0 || this.hasTextSel) {
      this.inkSelA = -1;
      this.inkSelB = -1;
      this.hasTextSel = false;
      if (this.inkNode.length > 0) {
        this.send(EngineCommands.setTextSel('', 'body', -1, -1));
      }
    }
  }

  /** 删掉选中的字，光标放到原来的开头；没选返回 false */
  private deleteInkSel(): boolean {
    if (!this.hasTextSel || this.inkSelB <= this.inkSelA) {
      return false;
    }
    const a: number = this.inkSelA;
    const b: number = this.inkSelB;
    if (this.inkSelPart === 'title') {
      this.inkTitle = this.inkTitle.substring(0, a) + this.inkTitle.substring(b);
      this.inkCaretPart = 'title';
    } else {
      const i0: number = splitRuns(this.inkRuns, a);
      const i1: number = splitRuns(this.inkRuns, b);
      this.inkRuns.splice(i0, i1 - i0);
      this.inkCaretPart = 'body';
    }
    this.inkCaret = a;
    this.clearInkSel();
    return true;
  }

  /** 字号：op size = 相邻档（value ±1），size_to = 直接跳到 value（07 M6 下拉） */
  private stepSize(cur: number, dir: number): number {
    return stepFontSize(cur, dir);
  }

  private sizeFor(op: string, cur: number, value: number): number {
    return op === 'size_to' ? Math.max(10, Math.min(48, value)) : this.stepSize(cur, value);
  }

  /**
   * “文字”改选中的字：正文选区按段改样式（切开首尾两段）；标题只有一种样式，标题选区改整个标题
   * （斜体 / 下划线标题不支持）
   */
  private styleInkSel(op: string, value: string | number | boolean): void {
    if (this.inkSelPart === 'title') {
      const ts: RichRun = this.inkTitleStyle;
      if (op === 'size' || op === 'size_to') {
        ts.size = this.sizeFor(op, ts.size ?? 15, Number(value));
        this.send(EngineCommands.setCardFontSize(this.inkNode, ts.size));
      } else if (op === 'color' || op === 'font' || op === 'bold') {
        if (op === 'color') {
          ts.color = String(value).length > 0 ? String(value) : undefined;
        } else if (op === 'font') {
          ts.font = String(value).length > 0 ? String(value) : undefined;
        } else {
          ts.bold = value === true ? true : undefined;
        }
        this.send(EngineCommands.setCardTitleStyle(this.inkNode, op === 'color' ? String(value) : undefined,
          op === 'font' ? String(value) : undefined, op === 'bold' ? value === true : undefined));
      } else {
        this.actions?.showToast('标题不支持斜体 / 下划线，可以换行后写在正文里');
        return;
      }
      this.textSelStyle = copyRun(ts);
      return;
    }
    if (op === 'size' || op === 'size_to') {
      this.pinMathSizes();
    }
    const i0: number = splitRuns(this.inkRuns, this.inkSelA);
    const i1: number = splitRuns(this.inkRuns, this.inkSelB);
    for (let i = i0; i < i1; i++) {
      const r: RichRun = this.inkRuns[i];
      if (op === 'size' || op === 'size_to') {
        if (r.t === 'math') {
          r.size = this.sizeFor(op, r.size ?? 13, Number(value));
        } else {
          const ns: number = this.sizeFor(op, r.size ?? 13, Number(value));
          r.size = Math.abs(ns - 13) < 0.01 ? undefined : ns;
        }
        continue;
      }
      if (r.t !== 'text') {
        continue;
      }
      if (op === 'color') {
        r.color = String(value).length > 0 ? String(value) : undefined;
      } else if (op === 'font') {
        r.font = String(value).length > 0 ? String(value) : undefined;
      } else if (op === 'bold') {
        r.bold = value === true ? true : undefined;
      } else if (op === 'italic') {
        r.italic = value === true ? true : undefined;
      } else if (op === 'underline') {
        r.underline = value === true ? true : undefined;
      }
    }
    this.pushInk();
    this.textSelStyle = this.selStyleOf();
  }

  /** 收起手写面板：正在识别的一行按现在的结果定下来，收起光标 */
  private closeInk(): void {
    if (this.inkNode.length > 0) {
      this.finishInkLine();
      this.clearInkSel();
      this.send(EngineCommands.setCaret('', 'body', -1));
    }
    this.inkNode = '';
    if (this.inkRestorePen) {
      this.inkRestorePen = false;
      this.actions?.selectTool(this.lastPenTool);
    }
    if (this.inking) {
      this.getUIContext().animateTo({ duration: Motion.fastMs, curve: Motion.fast() }, () => {
        this.inking = false;
      });
    }
  }

  /** 工具栏“文字”：整张卡片的文字样式。手写中先把识别好的字定下来，改完重新读回（免得下一次实时更新盖掉样式） */
  private onTextStyle(op: string, value: string | number | boolean): void {
    if (this.sel.kind !== 'card' && this.sel.kind !== 'cards') {
      return;
    }
    if (this.inking && this.inkNode.length > 0) {
      this.finishInkLine();
      if (this.hasTextSel) {
        this.styleInkSel(op, value);
        return;
      }
    }
    this.send(EngineCommands.cardStyle(op, value));
    if (this.inking && this.inkNode.length > 0) {
      try {
        const info: CardInfo = JSON.parse(this.send(EngineCommands.getCard(this.inkNode))) as CardInfo;
        if (info.ok) {
          const part: string = this.inkCaretPart;
          const idx: number = this.inkCaret;
          this.loadInk(info);
          this.setInkCaret(part, idx);
          this.pushCaret();
        }
      } catch (e) {
        Log.w('改样式后读回卡片失败');
      }
    }
  }

  /**
   * 笔栏（Pen Kit 同款形式，笔刷单独一条，可拖到底部 / 左侧 / 右侧）。自身按停靠边定位（底部：left 50% 再左移半个自身宽；
   * 左右：top 50% 再上移半个自身高），不用整行透明包裹：透明包裹会让点工具栏的触摸同时落到下面的画布上
   * （真机：点“下游”前选中先被画布取消了）。
   */
  @Builder
  inkToolbar() {
    InkToolbar({ actions: this.actions, onFit: () => this.send(EngineCommands.fit(0, 0)) })
      .position(penBarEdges(this.penBarDock, this.isMap() ? 12 : 16 + this.model.safeBottom))
      .translate(penBarShift(this.penBarDock))
      .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }

  /** 笔记工具栏：导图只有这一条，贴在标题栏下面（原来的底部工具条已并进来） */
  @Builder
  noteBar() {
    NoteToolbar({
      actions: this.actions,
      sel: this.sel,
      tool: this.mapTool(),
      gridOn: this.gridOn,
      downstreamOn: this.downstreamOn,
      minimapOn: this.minimapOn,
      annotationsOn: this.annotationsOn,
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      linking: this.linkFrom.length > 0,
      inking: this.inking,
      inkMode: this.inkMode,
      textSel: this.hasTextSel,
      selStyle: this.textSelStyle,
      selRev: this.textSelRev,
      send: (json: string) => {
        this.send(json);
      },
      onSelect: () => this.chooseSelect(),
      onPen: () => this.choosePen(),
      onInsertImage: () => {
        RichImages.pickPhotos(1).then((uris: string[]) => this.insertCardImage(uris));
      },
      onUndo: () => {
        this.closeInk();
        this.actions?.undo();
      },
      onRedo: () => {
        this.closeInk();
        this.actions?.redo();
      },
      onAdd: (kind: string) => this.addAndEdit(kind),
      onAddFrame: () => {
        this.send(EngineCommands.addFrame());
      },
      onLink: () => this.toggleLink(),
      onInk: (mode: number) => {
        if (this.sel.kind === 'card') {
          this.openInk(this.sel.id, mode);
        }
      },
      onEdit: () => this.editSelection(),
      onFit: () => {
        this.send(EngineCommands.fit(0, 0));
      },
      onExport: () => this.actions?.exportNote(this.noteId),
      onFonts: () => this.askFonts(),
      onTextStyle: (op: string, value: string | number | boolean) => this.onTextStyle(op, value)
    })
      .margin({ top: this.topInset })
  }

  /** 手写面板：居中悬浮大圆角卡片，左右下留出呼吸边距，底部避开系统手势条 */
  @Builder
  inkPanel() {
    Column() {
      HandwritePanel({
        panelH: this.inkPanelH(),
        mode: this.inkMode,
        session: this.inkSession,
        onText: (s: string, final: boolean) => this.onInkText(s, final),
        onFormula: (tex: string) => {
          this.insertInkFormula(tex);
        },
        onKey: (k: string) => this.onInkKey(k),
        onMode: (m: number) => {
          this.inkMode = m;
        }
      })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .padding({ left: 12, right: 12, bottom: this.model.safeBottom + 12 })
    .position({ left: 0, bottom: 0 })
    .hitTestBehavior(HitTestMode.Transparent)
    .transition(TransitionEffect.move(TransitionEdge.BOTTOM).animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
  }

  @Builder
  styleSheetContent() {
    CardStylePanel({
      sel: this.sel,
      textSel: this.hasTextSel,
      selStyle: this.textSelStyle,
      send: (json: string) => {
        this.send(json);
      },
      onTextStyle: (op: string, value: string | number | boolean) => this.onTextStyle(op, value)
    })
  }

  // ---------------- 跨应用拖入（UDMF） ----------------

  private onDropData(event: DragEvent): void {
    const items: DropItem[] = DropHandler.read(event);
    let added: number = 0;
    const images: string[] = [];
    for (const it of items) {
      if (it.kind === DropKind.Text && it.text.trim().length > 0) {
        nativeEngine.applyCommand(this.handle, EngineCommands.addChild('$selection', DropHandler.titleOf(it.text)));
        added++;
      } else if (it.kind === DropKind.Image && it.uri.length > 0) {
        images.push(it.uri);
      }
    }
    if (images.length > 0) {
      // 拖入图片：放进选中的卡片（文档/06 D1）
      this.insertCardImage(images);
      added++;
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
        // 就地编辑：贴在卡片上直接输入，右侧附轻巧的“手写 / 公式”切换钮；平移 / 缩放中暂隐（保焦点）
        Row({ space: 6 }) {
          TextInput({ text: this.editText, placeholder: this.editPlaceholder })
            .id(TITLE_EDITOR_ID)
            .layoutWeight(1)
            .height(this.editH)
            .padding({ left: 14, right: 10 })
            .fontSize(15)
            .fontColor(Colors.textPrimary)
            .placeholderColor(Colors.textTertiary)
            .caretColor(Colors.accent)
            .backgroundColor(Colors.bgContent)
            .borderRadius(12)
            .border({ width: 1.5, color: Colors.accent, radius: 12 })
            .defaultFocus(true)
            .enterKeyType(EnterKeyType.Done)
            .onChange((v: string) => {
              this.editText = v;
            })
            .onSubmit(() => this.commitEdit())
            .onBlur(() => this.commitEdit())
          if (!this.editLabel && !this.editNode.startsWith('frame:')) {
            Button({ type: ButtonType.Circle, stateEffect: true }) {
              SymbolGlyph($r('sys.symbol.hand_draw'))
                .fontSize(18)
                .fontColor([Colors.accent])
            }
            .width(36)
            .height(36)
            .backgroundColor(Colors.bgContent)
            .border({ width: 1, color: Colors.lineSubtle, radius: 18 })
            .shadow(ShadowStyle.OUTER_DEFAULT_XS)
            .accessibilityText('手写或公式识别')
            .onTouch((e: TouchEvent) => {
              if (e.type === TouchType.Down) {
                this.switchingToInk = true;
              }
            })
            .onClick(() => this.switchEditorToInk())
          }
        }
        .width(this.editLabel || this.editNode.startsWith('frame:') ? this.editW : this.editW + 42)
        .height(this.editH)
        .position({ x: this.editX, y: this.editY })
        .opacity(this.panning ? 0 : 1)
        .alignItems(VerticalAlign.Center)
        .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
      }

      // 正在选择连线目标时的顶部引导胶囊
      if (!this.preview && this.isMap() && this.linkFrom.length > 0) {
        Row({ space: 10 }) {
          SymbolGlyph($r('sys.symbol.line_diagonal_arrow'))
            .fontSize(16)
            .fontColor([Colors.onAccent])
          Text('点击另一张卡片建立连线')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor(Colors.onAccent)
          Text('取消')
            .fontSize(12)
            .fontColor(Colors.onAccent)
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .borderRadius(Radius.pill)
            .backgroundColor('#33FFFFFF')
            .onClick(() => {
              this.linkFrom = '';
            })
        }
        .height(36)
        .padding({ left: 14, right: 10 })
        .borderRadius(Radius.pill)
        .backgroundColor(Colors.accent)
        .shadow(ShadowStyle.OUTER_FLOATING_SM)
        .position({ x: '50%', y: 14 })
        .translate({ x: '-50%' })
        .transition(TransitionEffect.OPACITY.animation({ duration: Motion.fastMs, curve: Curve.EaseOut }))
      }

      // 近场悬浮快捷操作条：仅在“导图”模式选中对象且非编辑 / 非拖动 / 非弹窗时出现
      if (!this.preview && this.isMap() && this.sel.kind !== 'none' && !this.editing && !this.inking &&
        !this.panning && !this.canvasDragging && !this.styleSheet && this.mapTool() === MapTool.Select &&
        this.linkFrom.length === 0) {
        MapContextBar({
          sel: this.sel,
          canvasW: this.canvasW,
          canvasH: this.canvasH,
          linking: this.linkFrom.length > 0,
          send: (json: string) => {
            this.send(json);
          },
          onEdit: () => this.editSelection(),
          onOpenStyle: () => {
            this.styleSheet = true;
          },
          onAdd: (kind: string) => this.addAndEdit(kind),
          onAddFrame: () => {
            this.send(EngineCommands.addFrame());
          },
          onLink: () => this.toggleLink(),
          onInk: (mode: number) => {
            if (this.sel.kind === 'card') {
              this.openInk(this.sel.id, mode);
            }
          },
          onInsertImage: () => {
            RichImages.pickPhotos(1).then((uris: string[]) => this.insertCardImage(uris));
          }
        })
      }

      // 大纲（文档/06 D4）：左侧一栏，点一行定位到卡片
      if (!this.preview && this.isMap() && this.model.viewMode === ViewMode.Outline) {
        OutlinePanel({
          fetch: (): string => this.send(EngineCommands.getOutline()),
          onPick: (id: string) => {
            this.send(EngineCommands.select(id));
            this.send(EngineCommands.focus(id));
          },
          onRename: (id: string, title: string) => {
            this.send(EngineCommands.setTitle(id, title));
          },
          onClose: () => this.actions?.setView(ViewMode.Map)
        })
          .position({ left: 0, top: 0 })
      }

      // 导图：手写面板开着时显示悬浮手写板；切到“批注”模式（MapTool.Pen）才显示笔栏，正常导图操作下完全不挡视野
      if (!this.preview && this.isMap() && this.inking) {
        this.inkPanel()
      } else if (!this.preview && (this.kind === NoteKind.Ink || (this.isMap() && this.mapTool() === MapTool.Pen))) {
        this.inkToolbar()
      }

      if (this.statsText.length > 0) {
        Text(this.statsText)
          .fontSize(11)
          .fontColor(Colors.textSecondary)
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .borderRadius(Radius.pill)
          .backgroundColor(Colors.glassFillStrong)
          .position({ left: 12, bottom: 12 })
          .hitTestBehavior(HitTestMode.Transparent)
      }
    }
    .width('100%')
    .layoutWeight(1)
    .backgroundColor(Colors.bgMap)
  }

  build() {
    Column() {
      if (!this.preview && this.isMap()) {
        this.noteBar()
      }
      this.canvasArea()
      // 样式与文字半模态独立挂载点，避免和公式面板的 bindSheet 冲突
      Column()
        .width(0)
        .height(0)
        .bindSheet(this.styleSheet, this.styleSheetContent(), {
          preferType: this.model.layout === LayoutMode.Phone ? SheetType.BOTTOM : SheetType.CENTER,
          height: SheetSize.FIT_CONTENT,
          detents: [SheetSize.FIT_CONTENT],
          width: this.model.layout === LayoutMode.Phone ? '100%' : 480,
          title: { title: '卡片样式与文字' },
          showClose: true,
          backgroundColor: Colors.bgContent,
          onDisappear: () => {
            this.styleSheet = false;
          }
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgContent)
    // 公式面板（只剩旧版的卡片公式块用；新写的公式走手写面板的公式页）
    .bindSheet(this.formulaSheet, this.formulaSheetContent(), {
      height: this.formulaSheetHeight(),
      title: { title: '公式' },
      onDisappear: () => {
        this.formulaSheet = false;
      }
    })
    .bindContentCover(this.viewUri.length > 0, this.imageViewer(), {
      modalTransition: ModalTransition.DEFAULT,
      onDisappear: () => {
        this.viewUri = '';
      }
    })
  }
}
