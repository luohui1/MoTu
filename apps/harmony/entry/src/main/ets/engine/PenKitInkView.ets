/*
 * 手写方案 B（降级备选，见 apps/harmony/手写方案.md 第 1 节）：系统 Pen Kit 手写套件。
 * 只在"手写笔记"且 AppModel.inkBackend = 'penkit' 时使用；笔迹由系统绘制并存为 notes/<id>/handwrite.hw，
 * **Windows 端打不开**，所以默认关闭，仅当路径 A（引擎）延迟不达标时临时启用。
 * 依据（已对照 DevEco 6.0.1 SDK @hms.stylus.HandwriteComponent.d.ets 核对，均为 5.0.0(12) 起）：
 *   HandwriteComponent { handwriteController, onInit, onScale }、HandwriteController.load(path) / save(path)
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-handwritecomponent
 */
import { HandwriteComponent, HandwriteController } from '@kit.Penkit';
import { BusinessError } from '@kit.BasicServicesKit';
import { Log } from '../common/Log';

@Component
export struct PenKitInkView {
  /** 手写文件路径（沙盒） */
  @Prop filePath: string = '';
  private controller: HandwriteController = new HandwriteController();

  aboutToDisappear(): void {
    this.controller.save(this.filePath).catch((e: BusinessError) => {
      Log.e(`Pen Kit 保存失败 ${e.code} ${e.message}`);
    });
  }

  build() {
    HandwriteComponent({
      handwriteController: this.controller,
      onInit: () => {
        // 文件不存在时套件会新建
        try {
          this.controller.load(this.filePath);
        } catch (e) {
          Log.e(`Pen Kit 加载失败 ${(e as BusinessError).message}`);
        }
      }
    })
  }
}
