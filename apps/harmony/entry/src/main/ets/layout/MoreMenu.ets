/*
 * "⋯"菜单：noteMenu = 平板编辑页顶栏（07 R1）；moreMenu = 手机 / 电脑布局（主题 / 纸张、手指书写、导出、加标签、关闭）。
 * 控件陈列、布局切换、显示帧率、手写后端等调试项按 07 R7 移到“设置 → 关于 → 连点版本号 7 次 → 开发者”。
 * 依据：bindMenu https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-menu
 */
import { AppActions } from '../model/AppActions';
import { AppModel, PickerKind } from '../model/AppModel';

/** 编辑页顶栏 ⋯（07 R1）：主题 / 纸张、加标签、移动到、删除；开发用的东西不放这里（R7） */
@Builder
export function noteMenu(model: AppModel, actions: AppActions | undefined, isInk: boolean) {
  Menu() {
    if (isInk) {
      MenuItem({ content: '纸张…' })
        .onClick(() => actions?.openPicker(PickerKind.Paper))
    } else {
      MenuItem({ content: '导图主题…' })
        .onClick(() => actions?.openPicker(PickerKind.Theme))
    }
    MenuItem({ content: '加标签…' })
      .onClick(() => actions?.startTagging([model.openedId]))
    MenuItem({ content: '移动到…' })
      .onClick(() => actions?.startMove(model.openedId))
    MenuItem({ content: '删除笔记' })
      .onClick(() => actions?.deleteNote(model.openedId))
  }
}

@Builder
export function moreMenu(model: AppModel, actions: AppActions | undefined) {
  Menu() {
    MenuItem({ content: '导图主题…' })
      .onClick(() => actions?.openPicker(PickerKind.Theme))
    MenuItem({ content: '手写纸张…' })
      .onClick(() => actions?.openPicker(PickerKind.Paper))
    MenuItem({ content: model.fingerInk ? '手指书写：关' : '手指书写：开' })
      .onClick(() => actions?.setFingerInk(!model.fingerInk))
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
