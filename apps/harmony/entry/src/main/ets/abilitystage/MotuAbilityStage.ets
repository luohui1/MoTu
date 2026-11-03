/*
 * 墨图 AbilityStage：决定 specified 启动模式下复用哪个 UIAbility 实例。
 * 依据：
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-app-ability-abilitystage （onAcceptWant）
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/uiability-launch-type （specified 启动模式）
 *
 * 规则（设计规范 3.2："支持多窗口，每个窗口一个学习集"）：
 *   - 带 motu.noteId 参数 → 实例键 "note:<id>"：同一篇笔记 / 学习集只有一个窗口，再次打开会切到已有窗口；
 *   - 其他（桌面图标、文件管理器"用墨图打开"PDF）→ "main"：复用主窗口，在 onNewWant 里处理。
 */
import { AbilityStage, Want } from '@kit.AbilityKit';
import { WantKeys } from '../common/WantKeys';
import { Log } from '../common/Log';

export default class MotuAbilityStage extends AbilityStage {
  onCreate(): void {
    Log.i('AbilityStage onCreate');
  }

  onAcceptWant(want: Want): string {
    const params: Record<string, Object> | undefined = want.parameters;
    if (params !== undefined) {
      const raw: Object | undefined = params[WantKeys.NOTE_ID];
      if (raw !== undefined) {
        const noteId: string = raw.toString();
        if (noteId.length > 0) {
          return 'note:' + noteId;
        }
      }
    }
    return 'main';
  }
}
