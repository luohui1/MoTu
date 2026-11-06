/*
 * 断点与布局模式（设计规范第 3 节：平板 / 鸿蒙电脑 / 手机三套布局）。
 *
 * 断点阈值沿用系统 WidthBreakpoint（API 13 起 UIContext.getWindowWidthBreakpoint 才有，本工程最低 API 12，
 * 所以自己按窗口宽度换算）：xs < 320 ≤ sm < 600 ≤ md < 840 ≤ lg < 1440 ≤ xl（单位 vp）。
 * 窗口宽度取页面根节点 onAreaChange（分屏、悬浮窗、Previewer 都准确），EntryAbility 的 windowSizeChange 作补充。
 *
 * 布局模式：
 *   - 设备类型 2in1（鸿蒙电脑）→ Desktop（窄窗口时自动收起列表栏）；
 *   - 其余设备：宽度 < 600vp → Phone；否则 → Tablet（含折叠屏展开、手机横屏大窗）。
 *   - 可在"⋯ → 布局"里强制指定，便于在 Previewer / 单台设备上调三套布局。
 * 依据：
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/responsive-layout （一多响应式布局）
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-device-info （deviceInfo.deviceType）
 */
import { deviceInfo } from '@kit.BasicServicesKit';

export enum WidthBp {
  XS = 0,
  SM = 1,
  MD = 2,
  LG = 3,
  XL = 4
}

export enum LayoutMode {
  Phone = 0,
  Tablet = 1,
  Desktop = 2
}

export enum LayoutOverride {
  Auto = 0,
  Phone = 1,
  Tablet = 2,
  Desktop = 3
}

export class Breakpoint {
  static width(widthVp: number): WidthBp {
    if (widthVp < 320) {
      return WidthBp.XS;
    }
    if (widthVp < 600) {
      return WidthBp.SM;
    }
    if (widthVp < 840) {
      return WidthBp.MD;
    }
    if (widthVp < 1440) {
      return WidthBp.LG;
    }
    return WidthBp.XL;
  }

  static isPcDevice(): boolean {
    return deviceInfo.deviceType === '2in1';
  }

  static mode(widthVp: number, override: LayoutOverride): LayoutMode {
    switch (override) {
      case LayoutOverride.Phone:
        return LayoutMode.Phone;
      case LayoutOverride.Tablet:
        return LayoutMode.Tablet;
      case LayoutOverride.Desktop:
        return LayoutMode.Desktop;
      default:
        break;
    }
    if (Breakpoint.isPcDevice()) {
      return LayoutMode.Desktop;
    }
    if (widthVp > 0 && Breakpoint.width(widthVp) <= WidthBp.SM) {
      return LayoutMode.Phone;
    }
    return LayoutMode.Tablet;
  }
}
