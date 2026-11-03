/*
 * 导图底部工具条（文档/05-导图交互设计.md 第 7 节）：系统高级组件 ToolBar。
 *   选择 · 卡片 · 容器 · 笔，第 5 项起 ToolBar 自动收进"更多"菜单：整理 / 批注层开关 / 网格开关 / 导出。
 * 图标：ToolBarOption.icon 是 Resource，直接给 sys.symbol 系统图标；API 13 起的 toolBarSymbolOptions
 * （自定义 Symbol 颜色）不用，项目最低兼容 API 12。
 * ToolBar 点"激活态"的项会自己切换 activateIndex（再点一次变成未激活），而这里"选择 / 笔"是互斥的
 * 工具，再点一次不该熄灭，所以点完把 activateIndex 拨回来（reactivate）。
 * 依据：ToolBar https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-toolbar
 */
import { ItemState, ToolBar, ToolBarOptions } from '@kit.ArkUI';

/** 底部工具条上的两种互斥工具 */
export enum MapTool {
  Select = 0,
  Pen = 1
}

const IDX_SELECT: number = 0;
const IDX_PEN: number = 3;

@Component
export struct MapToolbar {
  @Prop @Watch('rebuild') tool: MapTool = MapTool.Pen;
  @Prop @Watch('rebuild') annotations: boolean = true;
  @Prop @Watch('rebuild') grid: boolean = true;
  onSelect: () => void = () => {
  };
  onAddCard: () => void = () => {
  };
  onAddFrame: () => void = () => {
  };
  onPen: () => void = () => {
  };
  onTidy: () => void = () => {
  };
  onAnnotations: (on: boolean) => void = (on: boolean) => {
  };
  onGrid: (on: boolean) => void = (on: boolean) => {
  };
  onExport: () => void = () => {
  };
  @State private items: ToolBarOptions = new ToolBarOptions();
  @State private activeIdx: number = IDX_PEN;
  private controller: TabsController = new TabsController();

  aboutToAppear(): void {
    this.rebuild();
  }

  private activeIndex(): number {
    return this.tool === MapTool.Select ? IDX_SELECT : IDX_PEN;
  }

  /** ToolBar 内部把再次点中的激活项熄灭了：下一帧拨回当前工具 */
  private reactivate(): void {
    this.activeIdx = -1;
    setTimeout(() => {
      this.activeIdx = this.activeIndex();
    }, 0);
  }

  rebuild(): void {
    const list: ToolBarOptions = new ToolBarOptions();
    list.push({
      content: '选择',
      icon: $r('sys.symbol.arrow_up_left'),
      state: this.tool === MapTool.Select ? ItemState.ACTIVATE : ItemState.ENABLE,
      action: () => {
        this.onSelect();
        this.reactivate();
      }
    });
    list.push({ content: '卡片', icon: $r('sys.symbol.rectangle_badge_plus'), action: () => this.onAddCard() });
    list.push({ content: '容器', icon: $r('sys.symbol.square_dashed'), action: () => this.onAddFrame() });
    list.push({
      content: '笔',
      icon: $r('sys.symbol.pen_tip'),
      state: this.tool === MapTool.Pen ? ItemState.ACTIVATE : ItemState.ENABLE,
      action: () => {
        this.onPen();
        this.reactivate();
      }
    });
    list.push({ content: '整理', icon: $r('sys.symbol.wand_and_stars'), action: () => this.onTidy() });
    list.push({
      content: this.annotations ? '隐藏批注' : '显示批注',
      icon: this.annotations ? $r('sys.symbol.eye_slash') : $r('sys.symbol.eye'),
      action: () => this.onAnnotations(!this.annotations)
    });
    list.push({
      content: this.grid ? '关闭网格' : '打开网格',
      icon: $r('sys.symbol.dot_grid_2x2'),
      action: () => this.onGrid(!this.grid)
    });
    list.push({ content: '导出', icon: $r('sys.symbol.share'), action: () => this.onExport() });
    this.items = list;
    this.activeIdx = this.activeIndex();
  }

  build() {
    ToolBar({ toolBarList: this.items, activateIndex: this.activeIdx, controller: this.controller })
  }
}
