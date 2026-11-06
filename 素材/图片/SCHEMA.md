# 图片（插画）素材格式

图标做不了的界面插画放这里：**笔记本封面**（首页书架）、**空状态**（首页空笔记本 / 空文件夹 / 回收站空 / 收藏空 / 搜索无结果）、**启动页**。图标仍用系统 `SymbolGlyph` / `图标/`，笔记卡片用 SymbolGlyph。

## 文件

- 路径：`图片/<用途>/<名>-light.webp`、可选 `<名>-dark.webp`；名称小写英文 + 下划线。
- 只有 `-light` 的图深色模式也用它（笔记本封面像实体书，深浅色共用一张）。
- 格式 WebP（质量 82）；单张不超过 300 KB。启动页例外用 PNG（`startWindowIcon` 引用，带透明通道）。
- 空状态 / 启动页是**透明底**（生成后把纯色底抠掉），放在界面 `bg.canvas` 上不会露出色块；深浅两版分别按深 / 浅底色生成。

| 用途目录 | 名称 | 尺寸（px） | 界面位置 |
|---|---|---|---|
| `笔记本封面/` | `cover_sky` / `cover_rose` / `cover_amber` / `cover_lemon` / `cover_mint` / `cover_teal` / `cover_violet` / `cover_pink` | 480 × 640（3 : 4 竖版，满版） | 首页书架上的笔记本封面，按笔记本的封面语义色选图 |
| `空状态/` | `empty_notes` / `empty_folder` / `empty_trash` / `empty_starred` / `empty_search`（各 `-light` / `-dark`） | 480 × 480，透明底 | `design/EmptyState.ets`：内容区为空时居中显示（界面上 180vp，侧栏 / 样稿 120vp） |
| `启动页/` | `launch`（`-light` / `-dark`，PNG） | 512 × 512，透明底 | `module.json5` `startWindowIcon`，启动窗口居中；底色 `start_window_background` |

## 打包

`apps/harmony/tools/sync-assets.cjs` 把 `-light` 复制为 `resources/base/media/il_<名>.webp`、`-dark` 复制为 `resources/dark/media/il_<名>.webp`（系统按深浅色自动切换），界面用 `$r('app.media.il_<名>')` 引用（映射在 `entry/src/main/ets/design/Illustrations.ets`）。`rawfile/motu-assets/` 里不再放 `图片/`，避免安装包里存两份。

## 生成规范（CLAUDE.md“原创图片素材”）

- 空状态 / 启动页（2026-11-05 第二轮 E3）：与封面同一套风格——硬壳本、铅笔、文件夹、星星、放大镜等**柔和立体的圆角实体**，
  细腻磨砂纸质感，清新、高亮度低饱和，强调色 #2F80ED（深色版 #5AA2FF），大量留白，主体占画面约 60%；
  浅色版按 #F4F6FA 底生成，深色版按 #121418 底生成（不用纯黑），生成后抠掉纯色底；无文字、字母、数字、logo、水印、边框。
  启动页主体是“硬壳本 + 从本子里长出的三节点小导图 + 铅笔”，竖版生成后取主体所在的正方形。
- 处理脚本：四角取底色 → 按最大通道差算 alpha 抠底 → 缩放 → WebP 82（启动页 PNG）；见提交记录里的 prep-art.py 说明。

- 风格（2026-11-03 用户确定，参考同机华为笔记书架）：**实体硬壳笔记本封面的正面平面图**，满版、竖版；
  单一色系（取 `design/Palette.ets` 的语义色，深 → 浅），左侧约 6% 宽一条略深的书脊色带（带细微装订压痕）；
  封面图案在三类里轮换：简洁几何（大圆弧 / 四分之一圆 / 斜切圆 / 同心弧带）、柔和立体有机团块、层叠山丘 / 波浪 + 小圆或月牙；
  细腻磨砂纸质感，现代、简约、留白；无任何文字、字母、数字、logo、水印，无背景、无投影、无边框。
- 书脊折痕高光、右侧圆角、投影由界面绘制（`layout/HomeContent.ets` 的 `NotebookCover`），图里不画。
- 只用文字描述生成（不拿参考图做图生图），保证原创。
- 生成原图放项目根 `images/`（不入库），挑选后用裁切脚本居中裁成 3 : 4 再缩到 480 × 640。
