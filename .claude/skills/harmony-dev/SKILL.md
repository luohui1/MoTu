---
name: harmony-dev
description: 鸿蒙（HarmonyOS NEXT / ArkTS / ArkUI / Pen Kit / Native Drawing）开发与真机自测流程。写鸿蒙代码、修编译错误、做手写或 UI、装机测试、取帧率截图时使用。
---

# 鸿蒙开发流程

## 1. 先查文档，再写代码
1. `mcp__context7__query-docs`，`libraryId` 用 `/websites/developer_huawei_consumer_cn_doc_harmonyos-references`，问题写具体 API 名（如 `HandwriteComponent HandwriteController save load`、`OH_Drawing_CanvasDrawPath`、`SymbolGlyph symbolEffect`、`SegmentButton`）。
2. 示例查 `/linganmin/harmonyos_samples`；ArkUI 属性查 `/pei0912/arkui_docs`。
3. 对照本机声明文件确认签名（SDK 根 `D:\APPS\DevEco Studio\sdk\default`）：
   - Pen Kit（HMS 侧）：`hms\ets\kits\@kit.Penkit.d.ts`，具体 API 在 `hms\ets\api\@hms.*.d.ts`；
   - ArkUI 系统组件：`openharmony\ets\component\*.d.ts`；高级组件：`openharmony\ets\api\@ohos.arkui.advanced.*.d.ets`（SegmentButton、Chip、ToolBar、TreeView、Dialog、Popup、SplitLayout、SubHeader、ComposeTitleBar、SelectionMenu、Filter、MultiNavigation 等都在）；Kit 聚合在 `openharmony\ets\kits\@kit.ArkUI.d.ts`；
   - C 头文件：`openharmony\native\sysroot\usr\include\native_drawing\`、`ace\xcomponent\`、`native_window\`。
4. 文档查不到、声明文件里也没有的 API 不要用。

## 2. 组件选择顺序
系统组件 → `@kit.ArkUI` 高级组件 → ohpm 社区库（Apache/MIT，登记 `THIRD_PARTY.md`）→ 最后才自写。自写前在汇报里说明为什么前三者不满足。

## 3. 编译
```powershell
pwsh apps/harmony/tools/build.ps1        # 镜像到 D:\motu\harmony 并 assembleHap
```
手动等价：设 `DEVECO_SDK_HOME`、`NODE_HOME`，PATH 加 `tools\node`、`tools\hvigor\bin`、`tools\ohpm\bin`，在 `D:\motu\harmony` 执行 `ohpm install --all && hvigorw assembleHap --mode module -p product=default --no-daemon`。要求 0 错误 0 警告。

## 4. 真机自测（每轮必做）
```powershell
$hdc = "D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe"
& $hdc list targets                                   # 确认设备
& $hdc install -r <hap 路径>                           # 需签名配置，见 build.ps1
& $hdc shell aa start -a EntryAbility -b <bundleName>
& $hdc shell uitest uiInput swipe 600 800 1400 900 200 # 模拟划线（x1 y1 x2 y2 速度）
& $hdc shell uitest uiInput click 300 120
& $hdc shell snapshot_display -f /data/local/tmp/s.jpeg
& $hdc file recv /data/local/tmp/s.jpeg apps/harmony/screenshots/<日期>-<说明>.jpeg
& $hdc shell hidumper -s RenderService -a "fps <surface 名或 bundle>"   # 或 SP_daemon -N 10 -PKG <bundle> -f
```
对照组：同机打开华为笔记做同样操作截图。汇报附截图路径与帧率数字。

## 5. 常见坑
- 自定义组件成员名不能和通用属性重名（`size/width/height/enabled/toolbar/border/opacity`），改成 `iconSize`、`isEnabled` 等。
- `Image(svg).fillColor` 对描边图标不可靠，图标用 `SymbolGlyph($r('sys.symbol.xxx'))`。
- 任何随"正在书写"状态变化的透明度 / 重绘都禁止。
- rawfile 不能按路径给 C 层读，先拷到 `context.filesDir`。
- `getContext()`、`AppStorage.getShared` 在 API 21 已废弃，用 `this.getUIContext().getHostContext()`。
