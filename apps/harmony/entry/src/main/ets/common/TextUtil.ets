/*
 * 界面文字小工具（07 打磨清单 R8：不露内部值）。
 */

/** 正文里的行内公式（$…$ / $$…$$）在列表、搜索结果、大纲里显示成“〔公式〕”，不露 LaTeX 源码 */
export function hideLatex(text: string): string {
  return text.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, '〔公式〕');
}
