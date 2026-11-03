/*
 * Pen Kit 实验页：与手写页（主包 engine/PenKitInkView.ets）同一个 HandwriteComponent，左侧 / 顶部留白可调，
 * 记录组件尺寸、窗口尺寸、onScale，用来复现“抬笔后笔迹变小 / 变细”。每次启动清空画布文件。
 */
import { HandwriteComponent, HandwriteController } from '@kit.Penkit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { fileIo } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'MoTuPenLab';

@Entry
@Component
struct PenLab {
  @StorageProp('lab.side') side: number = 0;
  @StorageProp('lab.top') top: number = 0;
  @StorageProp('lab.wr') wr: number = -1;
  @StorageProp('lab.hr') hr: number = -1;
  @StorageProp('lab.rev') rev: number = 0;
  private controller: HandwriteController = new HandwriteController();
  private path: string = '';

  aboutToAppear(): void {
    this.path = `${this.getUIContext().getHostContext()?.filesDir}/penlab.hw`;
    try {
      if (fileIo.accessSync(this.path)) {
        fileIo.unlinkSync(this.path);
      }
    } catch (e) {
      hilog.warn(0x0000, TAG, `清空画布文件失败 ${JSON.stringify(e)}`);
    }
  }

  /** 状态变量不能直接传给子组件的普通属性，取一份当前值 */
  private ratio(v: number): number {
    return v >= 0 ? v : 1;
  }

  private onInit(): void {
    try {
      this.controller.load(this.path);
    } catch (e) {
      hilog.error(0x0000, TAG, `load 失败 ${JSON.stringify(e)}`);
    }
  }

  @Builder
  canvas() {
    if (this.wr >= 0 && deviceInfo.sdkApiVersion >= 20) {
      HandwriteComponent({
        handwriteController: this.controller,
        widthRatio: this.ratio(this.wr),
        heightRatio: this.ratio(this.hr),
        onInit: () => this.onInit(),
        onScale: (s: number) => hilog.info(0x0000, TAG, `onScale ${s}`)
      })
    } else {
      HandwriteComponent({
        handwriteController: this.controller,
        onInit: () => this.onInit(),
        onScale: (s: number) => hilog.info(0x0000, TAG, `onScale ${s}`)
      })
    }
  }

  build() {
    Row() {
      Column()
        .width(this.side)
        .height('100%')
        .backgroundColor('#EEF1F6')
      Column() {
        this.canvas()
      }
      .layoutWeight(1)
      .height('100%')
      .padding({ top: this.top })
      .onAreaChange((o: Area, n: Area) => {
        hilog.info(0x0000, TAG, `画布区域 ${n.width}x${n.height} vp @(${n.globalPosition.x},${n.globalPosition.y}) rev=${this.rev}`);
      })
    }
    .width('100%')
    .height('100%')
  }
}
