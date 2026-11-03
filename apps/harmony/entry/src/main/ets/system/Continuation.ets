/*
 * 跨设备接续的状态载荷（平板 ↔ 鸿蒙电脑 ↔ 手机）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/app-continuation
 *
 * 只携带"定位信息"：笔记 id + 视图状态（视图模式、分栏比例、导图视口），笔记内容本身由同步层负责。
 * TODO(接续)：
 *   1. 目标端若本地没有该笔记 → 提示"等待同步"并轮询同步层（同步层未实现）；
 *   2. 引擎视口（缩放 / 平移）通过 getStateJson 的 viewport 字段取得，写进 view；
 *   3. 文档阅读位置（页码 + 页内偏移）同理；
 *   4. 视需要调用 this.context.setMissionContinueState(ACTIVE / INACTIVE)，在没有打开笔记时关闭接续入口。
 */
export class ContinuationState {
  noteId: string;
  /** 视图状态 JSON（例如 {"mode":"map","split":0.5}），由页面写入 StoreKeys.CURRENT_VIEW */
  view: string;

  constructor(noteId: string, view: string) {
    this.noteId = noteId;
    this.view = view;
  }

  toJson(): string {
    return JSON.stringify(this);
  }

  static parse(json: string): ContinuationState | undefined {
    if (json.length === 0) {
      return undefined;
    }
    try {
      const o: ContinuationState = JSON.parse(json) as ContinuationState;
      return new ContinuationState(o.noteId ?? '', o.view ?? '');
    } catch (e) {
      return undefined;
    }
  }
}
