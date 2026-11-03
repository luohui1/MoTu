/*
 * Pen Kit 实验页入口：启动参数（--ps 字符串）写进 AppStorage，页面按它们布局。
 *   lab.side  左侧留白 vp（模拟平板侧栏 / 笔记列表），默认 0
 *   lab.top   顶部留白 vp（模拟顶栏），默认 0
 *   lab.wr / lab.hr  HandwriteComponent 的 widthRatio / heightRatio（6.0.0(20)），不传 = 不设置
 *   lab.side2 / lab.delay  初始化 lab.delay 毫秒后把左侧留白改成 lab.side2（模拟侧栏展开 / 收起：组件不重建、只改尺寸）
 */
import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BrushContext } from './BrushContext';

function readNum(want: Want, key: string, def: number): number {
  const p: Record<string, Object> | undefined = want.parameters;
  const v: Object | undefined = p === undefined ? undefined : p[key];
  const n: number = v === undefined ? NaN : Number(v);
  return Number.isNaN(n) ? def : n;
}

export default class PenLabAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    BrushContext.set(this.context);
    this.apply(want);
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.apply(want);
  }

  private apply(want: Want): void {
    AppStorage.setOrCreate<number>('lab.side', readNum(want, 'lab.side', 0));
    AppStorage.setOrCreate<number>('lab.top', readNum(want, 'lab.top', 0));
    AppStorage.setOrCreate<number>('lab.wr', readNum(want, 'lab.wr', -1));
    AppStorage.setOrCreate<number>('lab.hr', readNum(want, 'lab.hr', -1));
    AppStorage.setOrCreate<number>('lab.rev', (AppStorage.get<number>('lab.rev') ?? 0) + 1);
    const side2: number = readNum(want, 'lab.side2', -1);
    if (side2 >= 0) {
      setTimeout(() => {
        AppStorage.setOrCreate<number>('lab.side', side2);
        hilog.info(0x0000, 'MoTuPenLab', `左侧留白改为 ${side2}`);
      }, readNum(want, 'lab.delay', 2000));
    }
    hilog.info(0x0000, 'MoTuPenLab', `参数 side=${AppStorage.get<number>('lab.side')} top=${AppStorage.get<number>('lab.top')} ` +
      `wr=${AppStorage.get<number>('lab.wr')} hr=${AppStorage.get<number>('lab.hr')}`);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('penlab/PenLab', (err) => {
      if (err.code) {
        hilog.error(0x0000, 'MoTuPenLab', `加载页面失败 ${JSON.stringify(err)}`);
      }
    });
  }
}
