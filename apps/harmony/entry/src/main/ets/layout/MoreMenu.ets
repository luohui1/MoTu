/*
 * "⋯"菜单（平板顶部条 / PC 工具条 / 手机顶栏共用）：控件陈列、布局切换（调试）、模糊开关、关闭笔记。
 * 依据：bindMenu https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-menu
 */
import { AppActions } from '../model/AppActions';
import { AppModel, PickerKind } from '../model/AppModel';
import { Breakpoint, LayoutOverride } from './Breakpoint';
import { GlassSwitch } from '../design/Tokens';

function applyOverride(model: AppModel, o: LayoutOverride): void {
  model.layoutOverride = o;
  model.layout = Breakpoint.mode(model.widthVp, o);
}

@Builder
export function moreMenu(model: AppModel, actions: AppActions | undefined) {
  Menu() {
    MenuItem({ content: '导图主题…' })
      .onClick(() => actions?.openPicker(PickerKind.Theme))
    MenuItem({ content: '手写纸张…' })
      .onClick(() => actions?.openPicker(PickerKind.Paper))
    MenuItem({ content: '控件陈列（设计样稿）' })
      .onClick(() => actions?.openGallery())
    MenuItemGroup({ header: '布局（调试用）' }) {
      MenuItem({ content: '自动', labelInfo: model.layoutOverride === LayoutOverride.Auto ? '✓' : '' })
        .onClick(() => applyOverride(model, LayoutOverride.Auto))
      MenuItem({ content: '手机', labelInfo: model.layoutOverride === LayoutOverride.Phone ? '✓' : '' })
        .onClick(() => applyOverride(model, LayoutOverride.Phone))
      MenuItem({ content: '平板', labelInfo: model.layoutOverride === LayoutOverride.Tablet ? '✓' : '' })
        .onClick(() => applyOverride(model, LayoutOverride.Tablet))
      MenuItem({ content: '鸿蒙电脑', labelInfo: model.layoutOverride === LayoutOverride.Desktop ? '✓' : '' })
        .onClick(() => applyOverride(model, LayoutOverride.Desktop))
    }
    MenuItem({ content: AppStorage.get<boolean>(GlassSwitch.KEY_BLUR) === false ? '开启玻璃模糊' : '关闭玻璃模糊（省电）' })
      .onClick(() => {
        const on: boolean = AppStorage.get<boolean>(GlassSwitch.KEY_BLUR) !== false;
        AppStorage.setOrCreate<boolean>(GlassSwitch.KEY_BLUR, !on);
      })
    MenuItem({ content: model.fingerInk ? '手指书写：关' : '手指书写：开' })
      .onClick(() => actions?.setFingerInk(!model.fingerInk))
    MenuItem({ content: model.showStats ? '隐藏帧率' : '显示帧率（实测）' })
      .onClick(() => {
        model.showStats = !model.showStats;
      })
    MenuItem({ content: model.inkBackend === 'penkit' ? '手写：改用自研引擎（实验）' : '手写：改回系统 Pen Kit' })
      .onClick(() => {
        model.inkBackend = model.inkBackend === 'penkit' ? 'engine' : 'penkit';
      })
    if (model.openedId.length > 0) {
      MenuItem({ content: '导出 / 分享…' })
        .onClick(() => actions?.exportNote(model.openedId))
      MenuItem({ content: '加标签…' })
        .onClick(() => actions?.startTagging([model.openedId]))
      MenuItem({ content: '关闭笔记' })
        .onClick(() => actions?.closeNote())
    }
  }
}
