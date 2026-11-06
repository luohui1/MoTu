# 图片（插画）素材格式

图标做不了的界面插画放这里。现在只有**笔记本封面**（首页书架）；图标仍用系统 `SymbolGlyph` / `图标/`，笔记卡片、空状态也用 SymbolGlyph。

## 文件

- 路径：`图片/<用途>/<名>-light.webp`、可选 `<名>-dark.webp`；名称小写英文 + 下划线。
- 只有 `-light` 的图深色模式也用它（笔记本封面像实体书，深浅色共用一张）。
- 格式 WebP（质量 82）；单张不超过 300 KB。

| 用途目录 | 名称 | 尺寸（px） | 界面位置 |
|---|---|---|---|
| `笔记本封面/` | `cover_sky` / `cover_rose` / `cover_amber` / `cover_lemon` / `cover_mint` / `cover_teal` / `cover_violet` / `cover_pink` | 480 × 640（3 : 4 竖版，满版） | 首页书架上的笔记本封面，按笔记本的封面语义色选图 |

## 打包

`apps/harmony/tools/sync-assets.cjs` 把 `-light` 复制为 `resources/base/media/il_<名>.webp`、`-dark` 复制为 `resources/dark/media/il_<名>.webp`（系统按深浅色自动切换），界面用 `$r('app.media.il_<名>')` 引用（映射在 `entry/src/main/ets/design/Illustrations.ets`）。`rawfile/motu-assets/` 里不再放 `图片/`，避免安装包里存两份。

## 生成规范（CLAUDE.md“原创图片素材”）

- 风格（2026-11-03 用户确定，参考同机华为笔记书架）：**实体硬壳笔记本封面的正面平面图**，满版、竖版；
  单一色系（取 `design/Palette.ets` 的语义色，深 → 浅），左侧约 6% 宽一条略深的书脊色带（带细微装订压痕）；
  封面图案在三类里轮换：简洁几何（大圆弧 / 四分之一圆 / 斜切圆 / 同心弧带）、柔和立体有机团块、层叠山丘 / 波浪 + 小圆或月牙；
  细腻磨砂纸质感，现代、简约、留白；无任何文字、字母、数字、logo、水印，无背景、无投影、无边框。
- 书脊折痕高光、右侧圆角、投影由界面绘制（`layout/HomeContent.ets` 的 `NotebookCover`），图里不画。
- 只用文字描述生成（不拿参考图做图生图），保证原创。
- 生成原图放项目根 `images/`（不入库），挑选后用裁切脚本居中裁成 3 : 4 再缩到 480 × 640。
