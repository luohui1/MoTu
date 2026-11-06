// entry 模块 hvigor 任务脚本
// 依据：
//   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-hvigor-plugin
//   自定义任务 registerTask（postDependencies：本任务在列出的任务之前执行）：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-hvigor-task
//
// syncMotuAssets：每次构建前把仓库 素材/ 同步进 rawfile/motu-assets，并生成图标资源与 IconData.ets
// （实现见 ../tools/sync-assets.cjs；镜像构建时由 tools/build.ps1 通过 MOTU_ASSETS_SRC 指明素材目录）。
import { hapTasks } from '@ohos/hvigor-ohos-plugin';
import { HvigorNode, HvigorPlugin } from '@ohos/hvigor';

function motuAssetsPlugin(): HvigorPlugin {
  return {
    pluginId: 'motuAssetsPlugin',
    apply(node: HvigorNode) {
      node.registerTask({
        name: 'syncMotuAssets',
        run: () => {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const sync = require('../tools/sync-assets.cjs');
          sync.syncAssets({ moduleDir: node.getNodePath() });
        },
        postDependencies: ['default@PreBuild']
      });
    }
  };
}

export default {
  system: hapTasks, /* 内置插件，不可修改 */
  plugins: [motuAssetsPlugin()]
}
