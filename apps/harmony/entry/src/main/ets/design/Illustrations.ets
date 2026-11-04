/*
 * 插画资源映射：素材/图片/<用途>/<名>-light|-dark 由 tools/sync-assets.cjs 生成为 media/il_<名>（深色在 dark/media，
 * 系统按深浅色自动切换）。$r 只接受字面量，所以写成 switch。
 * 现在只有笔记本封面（实体硬壳本风格，参考同机华为笔记书架；AI 生成、原创，许可见 素材/图片/LICENSES.md）。
 * 图标类仍用 SymbolGlyph。
 */

/** 笔记本封面（按封面语义色；封面像实体书，深浅色共用一张） */
export function coverArt(color: string): Resource {
  switch (color) {
    case 'rose':
      return $r('app.media.il_cover_rose');
    case 'amber':
      return $r('app.media.il_cover_amber');
    case 'lemon':
      return $r('app.media.il_cover_lemon');
    case 'mint':
      return $r('app.media.il_cover_mint');
    case 'teal':
      return $r('app.media.il_cover_teal');
    case 'violet':
      return $r('app.media.il_cover_violet');
    case 'pink':
      return $r('app.media.il_cover_pink');
    default:
      return $r('app.media.il_cover_sky');
  }
}
