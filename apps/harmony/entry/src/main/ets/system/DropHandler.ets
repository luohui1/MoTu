/*
 * 跨应用拖拽（PRD 4.12：图片、文本拖入导图），UDMF 统一数据。
 * 依据：
 *   allowDrop / onDrop / DragEvent.getData：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-events-drag-drop
 *   unifiedDataChannel / uniformTypeDescriptor：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-data-unifiedDataChannel
 *
 * v1：文本 → 在当前选中节点下新建子节点（标题取前 60 字）；图片 → 先提示（TODO 见下）。
 * TODO(拖拽)：
 *   1. 落点定位：用 DragEvent 的窗口坐标减去 EngineView 的窗口位置，hit_test 到节点再挂到该节点下；
 *   2. 图片：把 imageUri 拷进 notes/<id>/assets/，下发提议命令 add_image {parent, path}（引擎未实现）；
 *   3. 从墨图往外拖：节点 → PlainText / 卡片 → HTML（onDragStart + setData）。
 */
import { unifiedDataChannel, uniformTypeDescriptor } from '@kit.ArkData';
import { Log } from '../common/Log';

export enum DropKind {
  Text = 0,
  Image = 1
}

export class DropItem {
  kind: DropKind = DropKind.Text;
  text: string = '';
  uri: string = '';
}

export class DropHandler {
  /** EngineView 接受的拖入类型 */
  static accepted(): uniformTypeDescriptor.UniformDataType[] {
    return [
      uniformTypeDescriptor.UniformDataType.PLAIN_TEXT,
      uniformTypeDescriptor.UniformDataType.TEXT,
      uniformTypeDescriptor.UniformDataType.IMAGE
    ];
  }

  static read(event: DragEvent): DropItem[] {
    const out: DropItem[] = [];
    try {
      const data: UnifiedData = event.getData();
      const records: unifiedDataChannel.UnifiedRecord[] = data.getRecords();
      for (const r of records) {
        const type: string = r.getType();
        if (type === uniformTypeDescriptor.UniformDataType.PLAIN_TEXT) {
          const t: unifiedDataChannel.PlainText = r as unifiedDataChannel.PlainText;
          const item: DropItem = new DropItem();
          item.kind = DropKind.Text;
          item.text = t.textContent;
          out.push(item);
        } else if (type === uniformTypeDescriptor.UniformDataType.IMAGE) {
          const img: unifiedDataChannel.Image = r as unifiedDataChannel.Image;
          const item: DropItem = new DropItem();
          item.kind = DropKind.Image;
          item.uri = img.imageUri;
          out.push(item);
        }
      }
    } catch (e) {
      Log.w(`读取拖入数据失败 ${JSON.stringify(e)}`);
    }
    return out;
  }

  /** 文本 → 节点标题（单行、最多 60 字） */
  static titleOf(text: string): string {
    const line: string = text.replace(/\s+/g, ' ').trim();
    return line.length > 60 ? line.substring(0, 60) + '…' : line;
  }
}
