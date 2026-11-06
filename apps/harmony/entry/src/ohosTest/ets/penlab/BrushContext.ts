/*
 * Pen Kit 笔刷引擎从 globalThis._brushEngineContext 读 UIAbilityContext（与主包 common/PenKitContext.ts 相同，
 * 测试模块单独编译，这里复制一份）。ArkTS 不允许访问 globalThis，所以放在 .ts 文件里。
 */
import { common } from '@kit.AbilityKit';

declare namespace globalThis {
  let _brushEngineContext: common.UIAbilityContext;
}

export class BrushContext {
  static set(context: common.UIAbilityContext): void {
    globalThis._brushEngineContext = context;
  }
}
