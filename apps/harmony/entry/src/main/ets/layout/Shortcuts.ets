/*
 * 全局键盘快捷键（鸿蒙电脑键鼠、平板键盘皮套）。
 * 内容区快捷键（Tab 加子节点、Enter 加同级、Space 折叠等）由 EngineView 把按键转成命令交给引擎处理，
 * 这里只管外壳级动作。返回 true 表示已消费。
 * 依据：
 *   onKeyEvent / KeyEvent.getModifierKeyState（API 12）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-events-key
 *   KeyCode：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-keycode
 */
import { KeyCode } from '@kit.InputKit';
import { AppActions } from '../model/AppActions';
import { AppModel, NewFlowStage, ViewMode } from '../model/AppModel';

export function hasModifier(e: KeyEvent, key: string): boolean {
  // getModifierKeyState 在声明里是可选方法（API 12+）；不存在时调用会抛错，按"未按下"处理
  try {
    return e.getModifierKeyState!([key]);
  } catch (err) {
    return false;
  }
}

export function handleGlobalShortcut(e: KeyEvent, model: AppModel, actions: AppActions): boolean {
  if (e.type !== KeyType.Down) {
    return false;
  }
  if (e.keyCode === KeyCode.KEYCODE_ESCAPE) {
    if (model.newFlow !== NewFlowStage.Closed) {
      actions.cancelNew();
      return true;
    }
    if (model.sidebarOpen) {
      model.sidebarOpen = false;
      return true;
    }
    return false;
  }
  const ctrl: boolean = hasModifier(e, 'Ctrl');
  if (!ctrl) {
    return false;
  }
  const shift: boolean = hasModifier(e, 'Shift');
  switch (e.keyCode) {
    case KeyCode.KEYCODE_N:
      actions.startNew();
      return true;
    case KeyCode.KEYCODE_O:
      actions.importPdf();
      return true;
    case KeyCode.KEYCODE_W:
      actions.closeNote();
      return true;
    case KeyCode.KEYCODE_Z:
      if (shift) {
        actions.redo();
      } else {
        actions.undo();
      }
      return true;
    case KeyCode.KEYCODE_Y:
      actions.redo();
      return true;
    case KeyCode.KEYCODE_1:
      actions.setView(ViewMode.Doc);
      return true;
    case KeyCode.KEYCODE_2:
      actions.setView(ViewMode.Map);
      return true;
    case KeyCode.KEYCODE_3:
      actions.setView(ViewMode.Outline);
      return true;
    case KeyCode.KEYCODE_4:
      actions.setView(ViewMode.Cards);
      return true;
    case KeyCode.KEYCODE_BACKSLASH:
      model.listColumnOpen = !model.listColumnOpen;
      return true;
    default:
      return false;
  }
}
