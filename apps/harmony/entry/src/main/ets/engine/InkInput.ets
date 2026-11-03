/*
 * 触摸 / 手写笔事件 → 命令协议 pointer 命令（与 Windows 端 PointerPoint 映射遵守同一份协议）。
 * 手写方案见 apps/harmony/手写方案.md：
 *   - 主路径：ArkUI onTouch 原始事件 + getHistoricalPoints（一帧内的中间点，放进 coalesced）；
 *   - 报点预测：Pen Kit PointPredictor（5.0.0(12)），只用于绘制（predicted），开关 usePrediction；
 *   - 掌压拒绝最终在引擎做；过渡期外壳先做最简单的一条：笔按下期间丢弃手指事件（PALM_REJECT_IN_SHELL）。
 * 依据：
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-events-touch
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/pen-pointpredictor
 */
import { PointPredictor } from '@kit.Penkit';
import { BTN_PRIMARY, EngineCommands, PointerCmd, PointSample } from './EngineCommands';
import { Log } from '../common/Log';

/** 过渡期掌压拒绝：笔在屏幕上时忽略手指 */
export const PALM_REJECT_IN_SHELL: boolean = true;

export class InkInput {
  /** 有笔按在屏幕上（工具栏据此淡出） */
  penDown: boolean = false;
  /** 用 Pen Kit 报点预测补 1–2 个预测点 */
  usePrediction: boolean = true;
  private fingersSuspended: boolean = false;
  private activeFinger: number = -1;
  private predictor: PointPredictor | undefined = undefined;

  constructor() {
    try {
      this.predictor = new PointPredictor();
    } catch (e) {
      Log.w('PointPredictor 不可用（设备不支持 Pen Kit？），关闭报点预测');
      this.predictor = undefined;
    }
  }

  /** 双指捏合期间暂停单指指针（避免捏合同时触发平移 / 写字） */
  suspendFingers(on: boolean): void {
    this.fingersSuspended = on;
  }

  static toolName(tool: SourceTool): string {
    switch (tool) {
      case SourceTool.Pen:
        return 'pen';
      case SourceTool.Finger:
        return 'finger';
      case SourceTool.MOUSE:
        return 'mouse';
      case SourceTool.TOUCHPAD:
        return 'touchpad';
      default:
        return 'unknown';
    }
  }

  static phaseName(t: TouchType): string {
    switch (t) {
      case TouchType.Down:
        return 'down';
      case TouchType.Up:
        return 'up';
      case TouchType.Cancel:
        return 'cancel';
      default:
        return 'move';
    }
  }

  /** 压力归一化到 [0,1]（未核实 BaseEvent.pressure 的范围；HistoricalPoint.force 文档写的是 [0, 65535)） */
  static normPressure(p: number, tool: string): number {
    if (tool !== 'pen') {
      return 0.5;
    }
    if (p > 1) {
      return Math.min(1, p / 65535);
    }
    return Math.max(0, p);
  }

  translate(event: TouchEvent): string[] {
    const tool: string = InkInput.toolName(event.sourceTool);
    const out: string[] = [];
    if (tool === 'finger') {
      if (this.fingersSuspended || (PALM_REJECT_IN_SHELL && this.penDown) || event.touches.length >= 2) {
        // 捏合 / 笔在写：取消正在进行的单指操作，不再发手指指针
        if (this.activeFinger >= 0) {
          out.push(this.cancelCmd(this.activeFinger, event));
          this.activeFinger = -1;
        }
        return out;
      }
    }
    const tMs: number = event.timestamp / 1e6;
    const history: HistoricalPoint[] = this.historical(event);
    for (const t of event.changedTouches) {
      const c: PointerCmd = new PointerCmd();
      c.phase = InkInput.phaseName(t.type);
      c.id = t.id;
      c.tool = tool;
      c.x = t.x;
      c.y = t.y;
      c.pressure = InkInput.normPressure(event.pressure, tool);
      c.tilt_x = event.tiltX;
      c.tilt_y = event.tiltY;
      c.t_ms = tMs;
      c.buttons = BTN_PRIMARY;
      for (const h of history) {
        if (h.touchObject.id === t.id) {
          const s: PointSample = new PointSample();
          s.x = h.touchObject.x;
          s.y = h.touchObject.y;
          s.pressure = InkInput.normPressure(h.force, tool);
          s.tilt_x = event.tiltX;
          s.tilt_y = event.tiltY;
          s.t_ms = h.timestamp / 1e6;
          c.coalesced.push(s);
        }
      }
      if (tool === 'pen' && c.phase === 'move' && this.usePrediction && this.predictor !== undefined) {
        const p: PointSample | undefined = this.predict(event, tMs);
        if (p !== undefined) {
          c.predicted.push(p);
        }
      }
      if (tool === 'pen') {
        this.penDown = c.phase === 'down' || c.phase === 'move';
      } else if (tool === 'finger') {
        this.activeFinger = (c.phase === 'up' || c.phase === 'cancel') ? -1 : t.id;
      }
      out.push(EngineCommands.pointer(c));
    }
    return out;
  }

  private historical(event: TouchEvent): HistoricalPoint[] {
    try {
      return event.getHistoricalPoints();
    } catch (e) {
      return [];
    }
  }

  private predict(event: TouchEvent, tMs: number): PointSample | undefined {
    try {
      const tp: TouchPoint = this.predictor!.getPredictionPoint(event);
      const s: PointSample = new PointSample();
      s.x = Number(tp.x);
      s.y = Number(tp.y);
      s.t_ms = tMs + 8;
      if (Number.isNaN(s.x) || Number.isNaN(s.y)) {
        return undefined;
      }
      return s;
    } catch (e) {
      return undefined;
    }
  }

  private cancelCmd(id: number, event: TouchEvent): string {
    const c: PointerCmd = new PointerCmd();
    c.phase = 'cancel';
    c.id = id;
    c.tool = 'finger';
    c.t_ms = event.timestamp / 1e6;
    return EngineCommands.pointer(c);
  }
}
