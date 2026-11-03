/*
 * EngineView：内容区（导图 / 富文本 / 手写 / 画布）。外壳只"摆放 + 转发"：
 *   XComponent（SURFACE）→ surfaceId → NAPI attachSurface → C++ 取 OHNativeWindow，CPU 路径把引擎整帧贴上去；
 *   onTouch / 键盘 / 双指 / 滚轮 → 命令协议 JSON（native/命令协议.md，与 Windows 端同一份）→ NAPI applyCommands。
 * 依据：
 *   XComponent（API 12 XComponentController.onSurfaceCreated / onSurfaceChanged / onSurfaceDestroyed）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-xcomponent
 *   触摸事件 TouchEvent / getHistoricalPoints（API 10）/ sourceTool / pressure / tiltX / tiltY：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-events-touch
 *   捏合 PinchGesture：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-gestures-pinchgesture
 *   鼠标滚轮 onAxisEvent（API 17+，未在最低 API 12 上使用，见 TODO）
 * 已对照 DevEco 6.0.1 SDK 声明文件核对：BaseEvent.pressure/tiltX/tiltY/sourceTool、HistoricalPoint{touchObject,size,force,timestamp}、
 *   SourceTool{Unknown,Finger,Pen,MOUSE,TOUCHPAD,JOYSTICK}、SurfaceRect{surfaceWidth,surfaceHeight}。
 * 未核实：BaseEvent.pressure 的取值范围（文档未写，按 >1 时 ÷65535 归一化，与 HistoricalPoint.force 对齐）。
 */
import nativeEngine from 'libmotu_native.so';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { NoteKind } from '../workspace/NoteMeta';
import { Colors } from '../design/Tokens';
import { Log } from '../common/Log';
import { EngineSink } from './EngineSink';
import { EngineCommands, MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT } from './EngineCommands';
import { InkInput } from './InkInput';
import { hasModifier } from '../layout/Shortcuts';
import { DropHandler, DropItem, DropKind } from '../system/DropHandler';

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

/** XComponentController 子类：把 Surface 生命周期转给 EngineView */
class EngineSurfaceController extends XComponentController {
  onCreated: (surfaceId: string) => void = (surfaceId: string) => {
  };
  onChanged: (surfaceId: string, rect: SurfaceRect) => void = (surfaceId: string, rect: SurfaceRect) => {
  };
  onDestroyed: (surfaceId: string) => void = (surfaceId: string) => {
  };

  onSurfaceCreated(surfaceId: string): void {
    this.onCreated(surfaceId);
  }

  onSurfaceChanged(surfaceId: string, rect: SurfaceRect): void {
    this.onChanged(surfaceId, rect);
  }

  onSurfaceDestroyed(surfaceId: string): void {
    this.onDestroyed(surfaceId);
  }
}

@Component
export struct EngineView {
  @Prop @Watch('onNoteChanged') noteId: string = '';
  @Prop kind: NoteKind = NoteKind.Map;
  @Prop title: string = '';
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private engineInfo: string = '';
  private handle: number = 0;
  private surfaceId: string = '';
  private widthPx: number = 0;
  private heightPx: number = 0;
  private xc: EngineSurfaceController = new EngineSurfaceController();
  private ink: InkInput = new InkInput();
  private sink: EngineSink | undefined = undefined;
  private attached: boolean = false;

  aboutToAppear(): void {
    this.xc.onCreated = (id: string) => {
      this.surfaceId = id;
    };
    this.xc.onChanged = (id: string, rect: SurfaceRect) => {
      this.surfaceId = id;
      this.widthPx = rect.surfaceWidth;
      this.heightPx = rect.surfaceHeight;
      if (this.handle === 0) {
        return;
      }
      const scale: number = this.pxScale();
      if (nativeEngine.attachSurface === undefined) {
        return;
      }
      // onSurfaceChanged 在创建时也会触发一次：首次绑定，之后只改尺寸
      if (!this.attached) {
        this.attached = nativeEngine.attachSurface(this.handle, id, rect.surfaceWidth, rect.surfaceHeight, scale) === 0;
      } else {
        nativeEngine.resize(this.handle, rect.surfaceWidth, rect.surfaceHeight, scale);
      }
    };
    this.xc.onDestroyed = () => {
      if (this.handle !== 0) {
        nativeEngine.detachSurface(this.handle);
      }
      this.attached = false;
    };
    this.openEngine();
  }

  aboutToDisappear(): void {
    this.closeEngine();
  }

  onNoteChanged(): void {
    // 同一个 EngineView 切到另一篇笔记：换引擎实例，Surface 复用
    this.closeEngine();
    this.openEngine();
    if (this.surfaceId.length > 0 && this.widthPx > 0 && this.handle !== 0) {
      this.attached = nativeEngine.attachSurface(this.handle, this.surfaceId, this.widthPx, this.heightPx,
        this.pxScale()) === 0;
    }
  }

  private pxScale(): number {
    return this.getUIContext().vp2px(1);
  }

  private openEngine(): void {
    if (this.actions === undefined || this.noteId.length === 0) {
      return;
    }
    if (nativeEngine === undefined || nativeEngine.engineNew === undefined) {
      Log.w('libmotu_native.so 不可用（Previewer？），显示占位');
      this.engineInfo = 'preview';
      return;
    }
    this.handle = nativeEngine.engineNew(this.actions.assetsRoot());
    if (this.handle === 0) {
      Log.w('engineNew 返回 0（Previewer mock 或引擎创建失败），显示占位');
      this.engineInfo = 'preview';
      return;
    }
    nativeEngine.openNote(this.handle, this.actions.notePath(this.noteId));
    this.actions.initNewNote(this.noteId, this.handle);
    this.engineInfo = nativeEngine.backendInfo();
    const sink: EngineSink = new NativeSink(this.handle);
    this.sink = sink;
    this.actions.registerEngine(this.noteId, sink);
    Log.i(`EngineView 打开 ${this.noteId} ${this.engineInfo}`);
  }

  private closeEngine(): void {
    if (this.handle === 0) {
      return;
    }
    this.actions?.registerEngine(this.noteId, undefined);
    nativeEngine.engineFree(this.handle);
    this.handle = 0;
    this.attached = false;
    this.sink = undefined;
  }

  private send(cmds: string[]): void {
    if (this.handle !== 0 && cmds.length > 0) {
      nativeEngine.applyCommands(this.handle, cmds);
    }
  }

  // ---------------- 触摸 / 笔 ----------------

  private onTouchEvent(event: TouchEvent): void {
    const cmds: string[] = this.ink.translate(event);
    if (this.ink.penDown !== this.model.writing) {
      this.actions?.setWriting(this.ink.penDown);
    }
    this.send(cmds);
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
    const mods: number = this.mods(e);
    if ((mods & MOD_CTRL) !== 0) {
      return false;  // Ctrl 组合键交给外壳（Shortcuts.ets）
    }
    const key: string = EngineCommands.keyName(e.keyCode, (mods & MOD_SHIFT) !== 0);
    if (key.length === 0) {
      return false;
    }
    this.send([EngineCommands.key(e.type === KeyType.Down ? 'down' : 'up', key, '', mods, false)]);
    return true;
  }

  // ---------------- 跨应用拖入（UDMF） ----------------

  private onDropData(event: DragEvent): void {
    const items: DropItem[] = DropHandler.read(event);
    const cmds: string[] = [];
    let images: number = 0;
    for (const it of items) {
      if (it.kind === DropKind.Text && it.text.trim().length > 0) {
        cmds.push(EngineCommands.addChild('$selection', DropHandler.titleOf(it.text)));
      } else if (it.kind === DropKind.Image) {
        images++;
      }
    }
    this.send(cmds);
    if (images > 0) {
      this.actions?.showToast('拖入图片：下一版接入（图片节点）');
    }
    event.setResult(cmds.length > 0 ? DragResult.DRAG_SUCCESSFUL : DragResult.DRAG_FAILED);
  }

  build() {
    Stack() {
      if (this.engineInfo === 'preview') {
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
      } else {
        XComponent({ type: XComponentType.SURFACE, controller: this.xc })
          .width('100%')
          .height('100%')
          .focusable(true)
          .onTouch((event: TouchEvent) => this.onTouchEvent(event))
          .allowDrop(DropHandler.accepted())
          .onDrop((event: DragEvent) => this.onDropData(event))
          .onKeyEvent((e: KeyEvent) => {
            if (this.onKey(e)) {
              e.stopPropagation();
            }
          })
          .gesture(GestureGroup(GestureMode.Parallel,
            PinchGesture({ fingers: 2 })
              .onActionStart((g: GestureEvent) => {
                this.ink.suspendFingers(true);
                this.send([EngineCommands.gesture('pinch', 'begin', g.pinchCenterX, g.pinchCenterY, 1, 0, 0)]);
              })
              .onActionUpdate((g: GestureEvent) => {
                this.send([EngineCommands.gesture('pinch', 'update', g.pinchCenterX, g.pinchCenterY, g.scale, 0, 0)]);
              })
              .onActionEnd(() => {
                this.ink.suspendFingers(false);
                this.send([EngineCommands.gesture('pinch', 'end', 0, 0, 1, 0, 0)]);
              })
              .onActionCancel(() => {
                this.ink.suspendFingers(false);
              }),
            // 三指点按撤销（设计规范 6）
            TapGesture({ fingers: 3 }).onAction(() => {
              this.send([EngineCommands.gesture('undo3', 'end', 0, 0, 1, 0, 0)]);
            })
          ))
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Colors.bgMap)
  }
}
