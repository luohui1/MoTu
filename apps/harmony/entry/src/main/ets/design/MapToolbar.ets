/*
 * 导图的两种互斥工具（选择 / 笔）。原来的底部工具条（高级组件 ToolBar）已并进顶部的笔记工具栏
 * （design/CardToolbar.ets NoteToolbar），用户反馈“上下两条重复”。
 */

/** 工具栏上的两种互斥工具 */
export enum MapTool {
  Select = 0,
  Pen = 1
}
