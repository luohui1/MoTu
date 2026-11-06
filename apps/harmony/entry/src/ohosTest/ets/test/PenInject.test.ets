/*
 * 手写笔注入（真机自测用，不进正式包）：用 UiTest 的 injectPenPointerAction 在屏幕上写一笔，
 * 工具类型是“手写笔”，Pen Kit 手写套件和导图页 C 层收点都按真笔处理。
 * 用法（坐标为屏幕物理像素）：
 *   hdc shell aa test -b com.motu.notes -m entry_test -s unittest OpenHarmonyTestRunner -s class PenInject#wave \
 *     -s motu_x 600 -s motu_y 900 -s motu_w 1600 -s motu_h 120 -s motu_speed 400 -s motu_pressure 0.6 -s timeout 120000
 *   wave：一笔正弦波（一次落笔、一次抬笔），慢速时可以在书写中途截图，对比书写中 / 抬笔后的笔迹；
 *   words：几笔折线 + 圆圈，用来看一般书写效果。
 * aa test 会先把测试运行器的 TestAbility 拉到前台（盖住要测的页面），所以注入前先用 -s motu_start 把目标页面拉回前台：
 *   penlab：测试模块的 Pen Kit 实验页（-s motu_side / motu_top / motu_wr / motu_hr 传给它）；
 *   entry：墨图主界面（-s motu_page 传给 motu.debugPage，如 ink-test 打开「手写自测」笔记）。
 * -s motu_tap x,y：拉起页面后、注入前先用手指点一下（如导图页底栏的“笔”）。
 * 依据：@ohos.UiTest Driver.injectPenPointerAction(pointers, speed, pressure)、PointerMatrix（API 18，声明文件已核对）
 */
import { describe, it } from '@ohos/hypium';
import { Driver, PointerMatrix } from '@kit.TestKit';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { Want } from '@kit.AbilityKit';

const TAG: string = 'MoTuPenInject';

class StrokeArgs {
  start: string = '';
  page: string = '';
  side: string = '0';
  top: string = '0';
  wr: string = '-1';
  hr: string = '-1';
  side2: string = '-1';
  /** 注入前先点一下（手指），如导图页先点底栏“笔”：'x,y'，空 = 不点 */
  tap: string = '';
  x: number = 600;
  y: number = 900;
  w: number = 1600;
  h: number = 120;
  speed: number = 400;
  pressure: number = 0.6;
  /** wave 的周期数 */
  periods: number = 3;
  /** 抬笔后停留毫秒（测试结束后进程会被收掉，留时间给截图） */
  hold: number = 4000;
}

function readArgs(): StrokeArgs {
  const a: StrokeArgs = new StrokeArgs();
  const p: Record<string, string> = abilityDelegatorRegistry.getArguments().parameters;
  const num = (key: string, def: number): number => {
    const v: string | undefined = p[`-s ${key}`];
    const n: number = v === undefined ? NaN : Number(v);
    return Number.isNaN(n) ? def : n;
  };
  a.x = num('motu_x', a.x);
  a.y = num('motu_y', a.y);
  a.w = num('motu_w', a.w);
  a.h = num('motu_h', a.h);
  a.speed = num('motu_speed', a.speed);
  a.pressure = num('motu_pressure', a.pressure);
  a.periods = num('motu_periods', a.periods);
  a.hold = num('motu_hold', a.hold);
  a.start = p['-s motu_start'] ?? '';
  a.page = p['-s motu_page'] ?? '';
  a.side = p['-s motu_side'] ?? a.side;
  a.top = p['-s motu_top'] ?? a.top;
  a.wr = p['-s motu_wr'] ?? a.wr;
  a.hr = p['-s motu_hr'] ?? a.hr;
  a.tap = p['-s motu_tap'] ?? '';
  a.side2 = p['-s motu_side2'] ?? a.side2;
  return a;
}

/** 把要测的页面拉到前台（盖过测试运行器的 TestAbility），等它画完 */
async function bringTarget(driver: Driver, a: StrokeArgs): Promise<void> {
  if (a.start.length === 0) {
    return;
  }
  const delegator = abilityDelegatorRegistry.getAbilityDelegator();
  const want: Want = a.start === 'penlab' ? {
    bundleName: 'com.motu.notes',
    moduleName: 'entry_test',
    abilityName: 'PenLabAbility',
    parameters: { 'lab.side': a.side, 'lab.top': a.top, 'lab.wr': a.wr, 'lab.hr': a.hr, 'lab.side2': a.side2,
      'lab.delay': '1500' }
  } : {
    bundleName: 'com.motu.notes',
    moduleName: 'entry',
    abilityName: 'EntryAbility',
    parameters: { 'motu.debugPage': a.page }
  };
  try {
    await delegator.startAbility(want);
  } catch (e) {
    hilog.error(0x0000, TAG, `拉起目标页面失败 ${JSON.stringify(e)}`);
  }
  await pause(driver, 3000);
  const xy: string[] = a.tap.split(',');
  if (xy.length === 2) {
    try {
      await driver.click(Number(xy[0]), Number(xy[1]));
    } catch (e) {
      hilog.warn(0x0000, TAG, `点击失败 ${JSON.stringify(e)}`);
    }
    await pause(driver, 1200);
  }
}

/** 停一会儿（测试结束后应用进程会被收掉，抬笔后要留时间给截图） */
async function pause(driver: Driver, ms: number): Promise<void> {
  try {
    await driver.delayMs(ms);
  } catch (e) {
    hilog.warn(0x0000, TAG, `delayMs 失败 ${JSON.stringify(e)}`);
  }
}

/** 一笔：points 依次连成折线 */
async function penStroke(driver: Driver, pts: number[][], speed: number, pressure: number): Promise<void> {
  const m: PointerMatrix = PointerMatrix.create(1, pts.length);
  try {
    for (let i = 0; i < pts.length; i++) {
      m.setPoint(0, i, { x: Math.round(pts[i][0]), y: Math.round(pts[i][1]) });
    }
  } catch (e) {
    hilog.error(0x0000, TAG, `setPoint 失败 ${JSON.stringify(e)}`);
    return;
  }
  if (deviceInfo.sdkApiVersion >= 18) {
    try {
      await driver.injectPenPointerAction(m, speed, pressure);
    } catch (e) {
      hilog.error(0x0000, TAG, `injectPenPointerAction 失败 ${JSON.stringify(e)}`);
    }
  } else {
    hilog.warn(0x0000, TAG, '系统低于 API 18，没有 injectPenPointerAction');
  }
}

export default function penInjectTest() {
  describe('PenInject', () => {
    it('wave', 0, async () => {
      const a: StrokeArgs = readArgs();
      const driver: Driver = Driver.create();
      const pts: number[][] = [];
      const n: number = Math.min(900, Math.max(240, Math.round(a.periods * 80)));
      for (let i = 0; i <= n; i++) {
        const t: number = i / n;
        pts.push([a.x + a.w * t, a.y + a.h * Math.sin(t * Math.PI * 2 * a.periods)]);
      }
      await bringTarget(driver, a);
      hilog.info(0x0000, TAG, `wave 开始 x=${a.x} y=${a.y} w=${a.w} h=${a.h} speed=${a.speed} p=${a.pressure}`);
      await penStroke(driver, pts, a.speed, a.pressure);
      hilog.info(0x0000, TAG, 'wave 结束 MOTU_STROKE_DONE');
      await pause(driver, a.hold);
    })

    // 停顿后的笔点（句号、i 的点）：每点间隔 900ms（超过引擎“距上一笔 700ms”的点选判定），空白处应全部留墨
    it('dots', 0, async () => {
      const a: StrokeArgs = readArgs();
      const driver: Driver = Driver.create();
      await bringTarget(driver, a);
      for (let k = 0; k < 6; k++) {
        if (deviceInfo.sdkApiVersion >= 18) {
          try {
            await driver.penClick({ x: Math.round(a.x + k * a.h), y: Math.round(a.y) });
          } catch (e) {
            hilog.error(0x0000, TAG, `penClick 失败 ${JSON.stringify(e)}`);
          }
        }
        await pause(driver, 900);
      }
      hilog.info(0x0000, TAG, 'dots 结束 MOTU_STROKE_DONE');
      await pause(driver, a.hold);
    })

    it('words', 0, async () => {
      const a: StrokeArgs = readArgs();
      const driver: Driver = Driver.create();
      await bringTarget(driver, a);
      const s: number = a.h;
      for (let k = 0; k < 4; k++) {
        const ox: number = a.x + k * s * 1.6;
        await penStroke(driver, [[ox, a.y], [ox + s * 0.5, a.y + s], [ox + s, a.y]], a.speed, a.pressure);
        await pause(driver, 200);
      }
      const circle: number[][] = [];
      for (let i = 0; i <= 60; i++) {
        const t: number = i / 60 * Math.PI * 2;
        circle.push([a.x + s * 7.5 + s * 0.6 * Math.cos(t), a.y + s * 0.5 + s * 0.6 * Math.sin(t)]);
      }
      await penStroke(driver, circle, a.speed, a.pressure);
      hilog.info(0x0000, TAG, 'words 结束 MOTU_STROKE_DONE');
      await pause(driver, a.hold);
    })
  })
}
