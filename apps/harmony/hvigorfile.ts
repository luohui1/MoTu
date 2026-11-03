// 工程级 hvigor 任务脚本
// 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-hvigor-plugin
import { appTasks } from '@ohos/hvigor-ohos-plugin';

export default {
  system: appTasks, /* 内置插件，不可修改 */
  plugins: []       /* 自定义插件，预留 */
}
