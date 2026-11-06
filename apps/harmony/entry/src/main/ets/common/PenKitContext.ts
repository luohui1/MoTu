/*
 * Pen Kit 手写套件的笔刷引擎从 globalThis._brushEngineContext 读取 UIAbilityContext；
 * 不设置时 new HandwriteController() 直接抛 TypeError（createSystemHspModuleResourceManager of undefined）。
 * 依据：华为官方 Pen Kit 示例（pen-kit_-sample-code_-arkts，EntryAbility.onWindowStageCreate 里设置上下文）。
 * ArkTS 不允许访问 globalThis，所以放在 .ts 文件里。
 */
import { common } from '@kit.AbilityKit';

declare namespace globalThis {
  let _brushEngineContext: common.UIAbilityContext;
}

export class PenKitContext {
  static set(context: common.UIAbilityContext): void {
    globalThis._brushEngineContext = context;
  }
}
