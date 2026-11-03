/*
 * 统一日志：hilog，domain 0xA0F0，tag "MoTu"（与 C++ 侧 napi_init.cpp 一致）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-hilog
 * 过滤：hdc hilog | Select-String MoTu
 */
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0xA0F0;
const TAG: string = 'MoTu';

export class Log {
  static d(msg: string): void {
    hilog.debug(DOMAIN, TAG, '%{public}s', msg);
  }

  static i(msg: string): void {
    hilog.info(DOMAIN, TAG, '%{public}s', msg);
  }

  static w(msg: string): void {
    hilog.warn(DOMAIN, TAG, '%{public}s', msg);
  }

  static e(msg: string): void {
    hilog.error(DOMAIN, TAG, '%{public}s', msg);
  }
}
