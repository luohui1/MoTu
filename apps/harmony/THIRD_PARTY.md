# 鸿蒙外壳第三方依赖与素材

> 约束（PRD 4.14 + 任务要求）：鸿蒙外壳只用 **Apache-2.0 / MIT** 许可的 OpenHarmony 三方库；GPL / AGPL 一律不用。
> 素材（图标、模板、主题、纸张、图形）统一来自仓库 `素材/`，许可见各目录 `LICENSES.md`，外壳不自带另一套。

## 1. ohpm 依赖

| 包 | 版本 | 许可 | 用途 | 进入产物 |
|---|---|---|---|---|
| `@ohos/hypium` | 1.0.19 | Apache-2.0 | 单元测试框架（DevEco 模板自带） | 否（devDependencies） |
| `@ohos/hamock` | 1.0.0 | Apache-2.0 | 测试 mock（DevEco 模板自带） | 否（devDependencies） |

运行时**没有**任何 ohpm 三方库。系统能力全部来自 HarmonyOS SDK（ArkUI、Core File Kit、ArkData UDMF、Form Kit、Pen Kit、NDK）。

## 2. 原生依赖（C / C++）

| 组件 | 来源 | 许可 | 说明 |
|---|---|---|---|
| `libace_napi.z.so`、`libhilog_ndk.z.so`、`libnative_window.so`、`libnative_drawing.so`、`libEGL.so`、`libGLESv3.so` | HarmonyOS NDK（系统库） | 随系统 | 动态链接，不随包分发 |
| `libc++_shared.so` | HarmonyOS NDK（LLVM libc++） | Apache-2.0 WITH LLVM-exception | hvigor 自动打进 HAP |
| `libmotu_core.a`（可选） | 本仓库 `core/`（Rust 内容引擎） | 项目自有 | 存在时静态链接；其依赖许可见 `core/` 的清单 |

本目录自写代码：`entry/src/main/cpp/common/mini_json.h`（极简 JSON）、`stub/raster.h`（软件光栅）均为原创，无外部来源。

## 3. 素材（来自仓库 `素材/`，构建时同步）

| 素材 | 许可 | 鸿蒙端用法 |
|---|---|---|
| 图标：Lucide（`素材/图标/svg/`） | ISC | `tools/sync-assets.cjs` 复制为 `resources/base/media/ic_*.svg`（描边改 1.5），生成 `IconData.ets` |
| 图标：自绘（`素材/图标/custom/`） | 项目自有 | 同上 |
| 导图模板 / 导图主题 / 笔记模板 / 纸张 / 图形库 | CC0 / CC-BY / MIT / OFL（见各目录 `LICENSES.md`） | 原样进 `rawfile/motu-assets/`，启动时拷到沙盒交给引擎 |

Lucide 许可要求保留版权声明：

```
ISC License
Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
All other copyright (c) for Lucide are held by Lucide Contributors 2022.
Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is
hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
```

（全文见 `素材/图标/LICENSES.md`；应用"关于"页需展示开源许可列表，待做。）

## 4. 应用图标

`AppScope/resources/base/media/{foreground,background}.png`、`startIcon.png`、`map_dot_tile.png` 由 `tools/gen-app-icons.mjs` 用纯 Node 生成（原创几何图形），无外部素材。

## 5. 引入新依赖的规则

1. 只接受 Apache-2.0 / MIT（BSD / ISC 需在此登记并说明）；
2. 在本文件登记包名、版本、许可、用途、是否进入产物；
3. 优先 OpenHarmony 官方三方库中心仓（<https://ohpm.openharmony.cn>）里有 OpenHarmony SIG 维护的包。
