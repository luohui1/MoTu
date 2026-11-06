/*
 * 插画资源映射：素材/图片/<用途>/<名>-light|-dark 由 tools/sync-assets.cjs 生成为 media/il_<名>（深色在 dark/media，
 * 系统按深浅色自动切换）。$r 只接受字面量，所以写成 switch。
 * 全部 AI 生成、原创（许可见 素材/图片/LICENSES.md），风格：实体硬壳本插画（参考同机华为笔记书架）。
 * 图标类仍用 SymbolGlyph。
 *   - 笔记本封面：封面像实体书，深浅色共用一张；
 *   - 空状态（首页空笔记本 / 空文件夹 / 回收站空 / 收藏空 / 搜索无结果）与启动页：深浅各一版。
 */

/** 笔记本封面（按封面语义色） */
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

/** 空状态插画是否已入库（E3 生成并同步后置 true；false 时 EmptyState 退回 SymbolGlyph） */
export const EMPTY_ART_READY: boolean = false;

/** 空状态插画：kind = notes | folder | trash | starred | search */
export function emptyArt(kind: string): Resource | undefined {
  if (!EMPTY_ART_READY) {
    return undefined;
  }
  return undefined;
}
