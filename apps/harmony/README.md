# 墨图 · 鸿蒙外壳（HarmonyOS NEXT，API 12+，Stage 模型，ArkTS + C++ NAPI）

外壳只做"摆放引擎视图 + 转发输入 + 系统控件"；内容（导图、笔记、手写、PDF）由 Rust 引擎在 XComponent Surface 上绘制（技术架构 2.1 / 2.3）。

| 文档 | 内容 |
|---|---|
| [环境搭建.md](环境搭建.md) | DevEco Studio / SDK / 命令行工具、镜像构建（中文路径限制）、签名、真机调试、Previewer、常见编译问题 |
| [native/README.md](native/README.md) | Rust → `aarch64-unknown-linux-ohos` 交叉编译、`.cargo/config.toml`、接入 HAP、C ABI 约定 |
| [native/命令协议.md](native/命令协议.md) | 外壳 → 引擎 JSON 命令协议（Windows 端遵守同一份）与素材接口 |
| [手写方案.md](手写方案.md) | 原始报点、报点预测、掌压拒绝、延迟实测、Pen Kit 备选 |
| [THIRD_PARTY.md](THIRD_PARTY.md) | 三方依赖与素材许可 |

## 目录

```
apps/harmony/
├─ AppScope/                      应用配置、分层图标
├─ entry/
│  ├─ hvigorfile.ts               syncMotuAssets 任务（素材/ → rawfile/motu-assets + 图标）
│  └─ src/main/
│     ├─ module.json5             phone/tablet/2in1、specified 多实例、PDF 关联、接续、卡片、权限
│     ├─ ets/
│     │  ├─ entryability/         EntryAbility（窗口级 LocalStorage、接续、外部打开 PDF）
│     │  ├─ abilitystage/         onAcceptWant：每篇笔记一个窗口
│     │  ├─ design/               设计 token、GlassPanel、FloatingBar、PenDock、SegmentedControl、Chip、按钮、输入框、MotuIcon
│     │  ├─ layout/               断点、手机 / 平板 / 鸿蒙电脑三套布局、可吸附分栏、快捷键
│     │  ├─ workspace/            笔记元数据、工作空间读写、PDF 选择与持久化授权、新建流程、主题 / 纸张面板
│     │  ├─ engine/               EngineView（XComponent）、命令构造、触摸翻译、素材安装、Pen Kit 备选
│     │  ├─ system/               接续、UDMF 拖入
│     │  ├─ entryformability/ widget/  "今日复习"卡片（占位）
│     │  └─ pages/                Index（布局选择）、GalleryPage（控件陈列）
│     ├─ cpp/                     libmotu_native.so：NAPI 桥、CPU 位图路径、EGL 预留、C++ 桩引擎、兼容翻译
│     └─ resources/               颜色（浅 / 深）、字符串、图标（由素材同步生成）
├─ native/                        交叉编译说明、工具链脚本、命令协议、桩引擎本地测试
└─ tools/                         build.ps1（镜像构建）、sync-assets.cjs、gen-app-icons.mjs
```

## 快速开始

```powershell
pwsh -File apps\harmony\tools\build.ps1
```

产物：`D:\motu\harmony\entry\build\default\outputs\default\entry-default-unsigned.hap`（签名见 环境搭建.md 第 5 节）。
