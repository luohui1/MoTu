# 墨图 · 鸿蒙外壳（HarmonyOS NEXT，API 12+，Stage 模型，ArkTS + C++ NAPI）

**现状（2026-11-05）**：只做鸿蒙端，全部走华为成熟方案（仓库 `CLAUDE.md`）。手写笔记页用 Pen Kit `HandwriteComponent`；导图页是自研画布：C++ 桩引擎（`cpp/stub/`）管卡片 / 连线 / 笔迹数据，Native Drawing 画内容层，GPU 线程画书写中的笔迹，公式用 MathLive 编辑 + MathJax 渲染，手写识别走端侧（Core Vision Kit 文字 + Pix2Text 公式）。Rust 引擎与 Windows 外壳分支已暂停，`native/` 下的交叉编译说明仅备用。富文本页 / 画布页 / 学习集尚是占位，见 `文档/06-第二轮迭代计划.md`。

| 文档 | 内容 |
|---|---|
| [环境搭建.md](环境搭建.md) | DevEco Studio / SDK / 命令行工具、镜像构建（中文路径限制）、签名、真机调试、Previewer、常见编译问题 |
| [手写方案.md](手写方案.md) | Pen Kit 与自研画布两条路径、报点 / 预测 / 掌压拒绝、延迟与帧率实测、华为笔记笔型参数对照、待办 |
| [组件映射.md](组件映射.md) | 设计规范组件 → 系统组件 / 高级组件的替换状态 |
| [native/命令协议.md](native/命令协议.md) | 外壳 → 引擎 JSON 命令协议（C++ 桩已实现的部分标明） |
| [native/README.md](native/README.md) | （暂停）Rust 交叉编译说明 |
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
