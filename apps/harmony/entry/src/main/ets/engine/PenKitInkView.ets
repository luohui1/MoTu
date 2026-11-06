/*
 * 手写笔记页：系统 Pen Kit 手写套件（华为笔记同款：系统级低延迟渲染、压感、报点预测、
 * 钢笔 / 圆珠笔 / 铅笔 / 马克笔 / 荧光笔、橡皮、套索、撤销重做、缩放；自带工具栏）。
 * 数据：每篇手写笔记一个套件格式文件 notes/<id>/note.db.hw（HandwriteController.save / load），格式说明见 手写方案.md。
 * 保存时机：加载完成后每 10 秒自动保存；切换 / 关闭笔记、页面隐藏（退到后台）时由 AppController.flushAll 触发；组件销毁时再存一次。
 * 依据（已对照 DevEco 6.0.1 SDK hms/ets/api/@hms.stylus.HandwriteComponent.d.ets 核对）：
 *   HandwriteComponent { handwriteController, onInit, onScale }（5.0.0(12)）
 *   HandwriteController.save(path): Promise<void> / load(path) / onLoad(AsyncCallback<string>)（5.0.0(12)）
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-handwritecomponent
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-handwritecontroller
 * 诊断（手写方案.md 2.x“抬笔后变细”排查）：记录画布缩放（onScale）与组件尺寸变化——Pen Kit 加载时按组件当前宽度
 * 建页（套件日志 loadpage paintWidth），之后组件变宽 / 变窄会把整页按比例重新缩放。
 */
import { HandwriteComponent, HandwriteController } from '@kit.Penkit';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppActions } from '../model/AppActions';
import { Log } from '../common/Log';

const AUTOSAVE_MS: number = 10000;

@Component
export struct PenKitInkView {
  /** 手写文件路径（沙盒）；切换笔记时外层按笔记 id 重建本组件 */
  @Prop filePath: string = '';
  actions?: AppActions;
  private controller: HandwriteController = new HandwriteController();
  private loaded: boolean = false;
  private saving: boolean = false;
  private timer: number = -1;
  private flushKey: string = '';

  aboutToAppear(): void {
    this.flushKey = `penkit:${this.filePath}`;
    try {
      this.controller.onLoad((err: BusinessError, path: string) => {
        // 文档：成功时 err.message 为 "load success"，失败为 "load failed"
        const failed: boolean = err !== undefined && err !== null && err.message === 'load failed';
        if (failed) {
          Log.e(`Pen Kit 加载失败 ${path}`);
          return;
        }
        this.loaded = true;
        Log.i(`Pen Kit 已加载 ${path}`);
      });
    } catch (e) {
      Log.e(`Pen Kit onLoad 注册失败 ${(e as BusinessError).message}`);
    }
    this.actions?.registerFlush(this.flushKey, () => this.save('flush'));
    this.timer = setInterval(() => this.save('auto'), AUTOSAVE_MS);
  }

  aboutToDisappear(): void {
    clearInterval(this.timer);
    this.actions?.registerFlush(this.flushKey, undefined);
    this.save('close');
  }

  private save(reason: string): void {
    if (!this.loaded || this.saving || this.filePath.length === 0) {
      return;
    }
    this.saving = true;
    const t0: number = Date.now();
    this.controller.save(this.filePath).then(() => {
      this.saving = false;
      Log.d(`Pen Kit 已保存（${reason}，${Date.now() - t0} ms）`);
    }).catch((e: BusinessError) => {
      this.saving = false;
      Log.e(`Pen Kit 保存失败 ${e.code} ${e.message}`);
    });
  }

  build() {
    Column() {
      HandwriteComponent({
        handwriteController: this.controller,
        // defaultPenType / defaultPenInfo 为 5.1.0(18) 起；不传：套件自己记住用户在它面板里选的笔和笔宽，
        // 传了每次打开都会被重置。笔宽刻度与导图页笔参数面板一致（PenCatalog.ets）。
        onInit: () => {
          // 画布初始化完成后加载；文件不存在时套件新建一份
          try {
            this.controller.load(this.filePath);
          } catch (e) {
            Log.e(`Pen Kit 加载失败 ${(e as BusinessError).message}`);
          }
        },
        onScale: (scale: number) => {
          Log.d(`Pen Kit 画布缩放 ${scale.toFixed(3)}`);
        }
      })
    }
    .width('100%')
    .height('100%')
    .onAreaChange((oldArea: Area, newArea: Area) => {
      Log.i(`Pen Kit 组件尺寸 ${oldArea.width}x${oldArea.height} → ${newArea.width}x${newArea.height} vp`);
    })
  }
}
