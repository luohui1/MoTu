/*
 * 导图大纲（文档/06 D4）：高级组件 TreeView，按层级线推出的树（引擎 get_outline，同层从上到下）。
 *   只读树 + 改标题：点一行 = 在导图上选中并聚焦这张卡片，顶上的输入框改它的标题（回车生效）。
 *   TreeView 自带的重命名事件（NODE_MODIFY）不带新名字，没法同步回引擎，所以改标题用自己的输入框。
 * 依据（对照 DevEco 6.0.1 SDK openharmony/ets/api/@ohos.arkui.advanced.TreeView.d.ets 核对）：
 *   TreeController.addNode(NodeParam) / buildDone；TreeListenerManager.getInstance().getTreeListener().on(NODE_CLICK)
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-treeview
 */
import { CallbackParam, NodeParam, TreeController, TreeListener, TreeListenerManager, TreeListenType, TreeView } from '@kit.ArkUI';
import { hideLatex } from '../common/TextUtil';
import { Colors } from '../design/Tokens';
import { Log } from '../common/Log';

class OutlineNode {
  id: string = '';
  title: string = '';
  children: OutlineNode[] = [];
}

class OutlineReply {
  ok: boolean = false;
  roots: OutlineNode[] = [];
}

export const OUTLINE_W: number = 340;

@Component
export struct OutlinePanel {
  /** 取大纲 JSON（引擎 get_outline 的返回） */
  fetch: () => string = () => '';
  /** 点了一行：选中并聚焦这张卡片 */
  onPick: (id: string) => void = (id: string) => {
  };
  onRename: (id: string, title: string) => void = (id: string, title: string) => {
  };
  onClose: () => void = () => {
  };
  @State private gen: number = 0;
  @State private count: number = 0;
  @State private selId: string = '';
  @State private draft: string = '';
  private controller: TreeController = new TreeController();
  /** TreeView 的节点号（从 1 起）→ 卡片 id / 标题 */
  private ids: string[] = [];
  private titles: string[] = [];
  private listener?: TreeListener;
  private handleNodeClick: (p: CallbackParam) => void = (p: CallbackParam) => {
    const i: number = p.currentNodeId - 1;
    if (i < 0 || i >= this.ids.length) {
      return;
    }
    this.selId = this.ids[i];
    this.draft = this.titles[i];
    this.onPick(this.selId);
  };

  aboutToAppear(): void {
    this.rebuild();
    try {
      this.listener = TreeListenerManager.getInstance().getTreeListener();
      this.listener.on(TreeListenType.NODE_CLICK, this.handleNodeClick);
    } catch (e) {
      Log.w(`大纲监听注册失败 ${JSON.stringify(e)}`);
    }
  }

  aboutToDisappear(): void {
    this.listener?.off(TreeListenType.NODE_CLICK, this.handleNodeClick);
  }

  private add(n: OutlineNode, parent: number): void {
    this.ids.push(n.id);
    this.titles.push(n.title);
    const me: number = this.ids.length;
    const np: NodeParam = {
      parentNodeId: parent,
      currentNodeId: me,
      isFolder: n.children.length > 0,
      primaryTitle: n.title.length > 0 ? hideLatex(n.title) : '（无标题）'
    };
    this.controller.addNode(np);
    for (const c of n.children) {
      this.add(c, me);
    }
  }

  /** 重新取大纲建树（打开时、改完标题后） */
  rebuild(): void {
    let reply: OutlineReply = new OutlineReply();
    try {
      reply = JSON.parse(this.fetch()) as OutlineReply;
    } catch (e) {
      Log.w(`大纲解析失败 ${JSON.stringify(e)}`);
    }
    this.controller = new TreeController();
    this.ids = [];
    this.titles = [];
    for (const r of reply.roots ?? []) {
      this.add(r, -1);
    }
    this.controller.buildDone();
    this.count = this.ids.length;
    this.gen++;
  }

  private commit(): void {
    if (this.selId.length === 0) {
      return;
    }
    this.onRename(this.selId, this.draft.trim());
    this.rebuild();
  }

  build() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text('大纲')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor(Colors.textPrimary)
        Text(`${this.count} 张卡片`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
        Blank()
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          SymbolGlyph($r('sys.symbol.xmark'))
            .fontSize(16)
            .fontColor([Colors.textSecondary])
        }
        .width(32)
        .height(32)
        .backgroundColor(Color.Transparent)
        .accessibilityText('关闭大纲')
        .onClick(() => this.onClose())
      }
      .width('100%')
      .padding({ left: 16, right: 8, top: 10 })

      if (this.selId.length > 0) {
        Row({ space: 8 }) {
          TextInput({ text: this.draft, placeholder: '卡片标题' })
            .layoutWeight(1)
            .height(36)
            .fontSize(14)
            .onChange((v: string) => {
              this.draft = v;
            })
            .onSubmit(() => this.commit())
          Button('改标题')
            .fontSize(13)
            .height(36)
            .onClick(() => this.commit())
        }
        .width('100%')
        .padding({ left: 12, right: 12 })
      } else {
        Text('点一行定位到导图上的卡片，可在这里改标题')
          .fontSize(12)
          .fontColor(Colors.textTertiary)
          .padding({ left: 16, right: 16 })
      }

      Column() {
        // 改完标题要整棵重建：换一个 key 让 TreeView 用新的 controller 重新创建
        ForEach([this.gen], (g: number) => {
          TreeView({ treeController: this.controller })
        }, (g: number) => `${g}`)
      }
      .layoutWeight(1)
      .width('100%')
    }
    .width(OUTLINE_W)
    .height('100%')
    .backgroundColor(Colors.bgContent)
    .border({ width: { right: 0.5 }, color: Colors.lineSubtle })
    .shadow({ radius: 12, color: Colors.shadowGlass, offsetX: 2, offsetY: 0 })
  }
}
