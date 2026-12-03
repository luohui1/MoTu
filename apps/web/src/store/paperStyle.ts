import type React from 'react';

/** 整页版式纸（A4 比例，铺满一页） */
const FULL_PAGE_PAPERS = new Set(['cornell', 'weekly-planner']);
/** 210mm 宽的横条（英语四线、五线谱），横向铺满、纵向重复 */
const STRIP_PAPERS = new Set(['english-4line', 'staff']);

/**
 * 纸张底纹的平铺方式。素材 SVG 多为毫米级小单元（7mm 横线、5mm 方格…），
 * 之前统一用 cover / 480px 拉伸，导致单元被放大成整页，只剩一条粗线或看似空白。
 */
export function paperBackgroundStyle(
  paperId: string | undefined,
  url: string | undefined,
  fit: 'page' | 'scroll' = 'page'
): React.CSSProperties {
  if (!url) return {};
  const id = paperId ?? '';
  if (FULL_PAGE_PAPERS.has(id)) {
    return {
      backgroundImage: `url("${url}")`,
      backgroundSize: fit === 'page' ? '100% 100%' : '100% auto',
      backgroundRepeat: fit === 'page' ? 'no-repeat' : 'repeat-y',
      backgroundPosition: 'top center'
    };
  }
  if (STRIP_PAPERS.has(id)) {
    return {
      backgroundImage: `url("${url}")`,
      backgroundSize: '100% auto',
      backgroundRepeat: 'repeat-y',
      backgroundPosition: 'top center'
    };
  }
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: 'auto',
    backgroundRepeat: 'repeat',
    backgroundPosition: 'top left'
  };
}
