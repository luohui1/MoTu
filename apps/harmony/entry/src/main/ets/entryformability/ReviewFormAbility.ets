/*
 * 服务卡片"今日复习"（占位）。
 * 依据：
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-app-form-formextensionability
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-ui-widget-lifecycle
 *
 * TODO(卡片)：
 *   1. 复习调度（FSRS）在 Rust 引擎 motu-review；卡片进程拿不到引擎实例，
 *      方案是主进程每次复习结束把 {due, total, studyset} 写进 preferences，卡片这里读取；
 *   2. onFormEvent 处理"开始复习"点击 → postCardAction router 拉起 EntryAbility 并带 motu.noteId；
 *   3. 每日 07:00 定时刷新（form_config.json 的 scheduledUpdateTime）。
 */
import { formBindingData, FormExtensionAbility, formInfo } from '@kit.FormKit';
import { Want } from '@kit.AbilityKit';
import { Log } from '../common/Log';

class ReviewCardData {
  due: number = 0;
  total: number = 0;
  studySet: string = '';
}

export default class ReviewFormAbility extends FormExtensionAbility {
  onAddForm(want: Want): formBindingData.FormBindingData {
    Log.i('ReviewFormAbility onAddForm');
    return formBindingData.createFormBindingData(this.loadData());
  }

  onUpdateForm(formId: string): void {
    Log.i(`ReviewFormAbility onUpdateForm ${formId}`);
    // TODO(卡片)：formProvider.updateForm(formId, formBindingData.createFormBindingData(this.loadData()))
  }

  onFormEvent(formId: string, message: string): void {
    Log.i(`ReviewFormAbility onFormEvent ${formId} ${message}`);
  }

  onRemoveForm(formId: string): void {
    Log.i(`ReviewFormAbility onRemoveForm ${formId}`);
  }

  onAcquireFormState(want: Want): formInfo.FormState {
    return formInfo.FormState.READY;
  }

  private loadData(): ReviewCardData {
    // 占位数据；接入复习调度后改为读取 preferences
    const data: ReviewCardData = new ReviewCardData();
    data.due = 0;
    data.total = 0;
    data.studySet = '';
    return data;
  }
}
