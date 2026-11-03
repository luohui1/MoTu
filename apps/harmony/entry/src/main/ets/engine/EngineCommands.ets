/*
 * 命令协议 v1 的 ArkTS 构造器（规范见 apps/harmony/native/命令协议.md，Windows 端遵守同一份协议）。
 * ArkTS 不允许无类型对象字面量，所以每种命令一个类，JSON.stringify 实例即得协议 JSON。
 * 依据：KeyCode https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-keycode
 */
import { KeyCode } from '@kit.InputKit';

export const MOD_SHIFT: number = 1;
export const MOD_CTRL: number = 2;
export const MOD_ALT: number = 4;
export const MOD_META: number = 8;

export const BTN_PRIMARY: number = 1;
export const BTN_SECONDARY: number = 2;
export const BTN_MIDDLE: number = 4;
export const BTN_ERASER: number = 8;

export class PointSample {
  x: number = 0;
  y: number = 0;
  pressure: number = 0.5;
  tiltX: number = 0;
  tiltY: number = 0;
  t: number = 0;
}

export class PointerCmd {
  type: string = 'pointer';
  phase: string = 'move';
  id: number = 0;
  tool: string = 'unknown';
  x: number = 0;
  y: number = 0;
  pressure: number = 0.5;
  tiltX: number = 0;
  tiltY: number = 0;
  t: number = 0;
  buttons: number = BTN_PRIMARY;
  mods: number = 0;
  /** 接触面积 [0,1]，掌压拒绝用（可选） */
  size: number = 0;
  coalesced: PointSample[] = [];
  predicted: PointSample[] = [];
}

class TypeOnly {
  type: string;

  constructor(type: string) {
    this.type = type;
  }
}

class KeyCmd {
  type: string = 'key';
  phase: string = 'down';
  key: string = '';
  code: string = '';
  mods: number = 0;
  repeat: boolean = false;
}

class WheelCmd {
  type: string = 'wheel';
  x: number = 0;
  y: number = 0;
  dx: number = 0;
  dy: number = 0;
  mods: number = 0;
  t: number = 0;
}

class GestureCmd {
  type: string = 'gesture';
  kind: string = 'pinch';
  phase: string = 'update';
  cx: number = 0;
  cy: number = 0;
  scale: number = 1;
  dx: number = 0;
  dy: number = 0;
}

class ToolCmd {
  type: string = 'tool.set';
  tool: string = 'pen';
  brush: string = 'fountain';
  color: string = '#2C2F36';
  width: number = 2;
  eraser: string = 'stroke';
}

class ViewModeCmd {
  type: string = 'view.mode';
  mode: string = 'map';
}

class AddNodeCmd {
  type: string = 'map.addNode';
  parent: string = '$selection';
  title: string = '';
  index: number = -1;
  select: boolean = true;
  edit: boolean = false;
}

class SetTitleCmd {
  type: string = 'map.setTitle';
  node: string = '';
  title: string = '';
}

class MoveNodeCmd {
  type: string = 'map.moveNode';
  node: string = '';
  parent: string = '';
  index: number = -1;
}

class CollapseCmd {
  type: string = 'map.toggleCollapse';
  node: string = '';
}

class NodeCmd {
  type: string;
  node: string;

  constructor(type: string, node: string) {
    this.type = type;
    this.node = node;
  }
}

class SelectCmd {
  type: string = 'map.select';
  nodes: string[] = [];
}

export class EngineCommands {
  static pointer(c: PointerCmd): string {
    return JSON.stringify(c);
  }

  static undo(): string {
    return JSON.stringify(new TypeOnly('undo'));
  }

  static redo(): string {
    return JSON.stringify(new TypeOnly('redo'));
  }

  static key(phase: string, key: string, code: string, mods: number, repeat: boolean): string {
    const c: KeyCmd = new KeyCmd();
    c.phase = phase;
    c.key = key;
    c.code = code;
    c.mods = mods;
    c.repeat = repeat;
    return JSON.stringify(c);
  }

  static wheel(x: number, y: number, dx: number, dy: number, mods: number, t: number): string {
    const c: WheelCmd = new WheelCmd();
    c.x = x;
    c.y = y;
    c.dx = dx;
    c.dy = dy;
    c.mods = mods;
    c.t = t;
    return JSON.stringify(c);
  }

  static pinch(phase: string, cx: number, cy: number, scale: number, dx: number, dy: number): string {
    const c: GestureCmd = new GestureCmd();
    c.kind = 'pinch';
    c.phase = phase;
    c.cx = cx;
    c.cy = cy;
    c.scale = scale;
    c.dx = dx;
    c.dy = dy;
    return JSON.stringify(c);
  }

  static tool(tool: string, brush: string, color: string, width: number): string {
    const c: ToolCmd = new ToolCmd();
    c.tool = tool;
    c.brush = brush;
    c.color = color;
    c.width = width;
    return JSON.stringify(c);
  }

  static viewMode(mode: string): string {
    const c: ViewModeCmd = new ViewModeCmd();
    c.mode = mode;
    return JSON.stringify(c);
  }

  static addNode(parent: string, title: string, edit: boolean): string {
    const c: AddNodeCmd = new AddNodeCmd();
    c.parent = parent;
    c.title = title;
    c.edit = edit;
    return JSON.stringify(c);
  }

  static setTitle(node: string, title: string): string {
    const c: SetTitleCmd = new SetTitleCmd();
    c.node = node;
    c.title = title;
    return JSON.stringify(c);
  }

  static moveNode(node: string, parent: string, index: number): string {
    const c: MoveNodeCmd = new MoveNodeCmd();
    c.node = node;
    c.parent = parent;
    c.index = index;
    return JSON.stringify(c);
  }

  static toggleCollapse(node: string): string {
    const c: CollapseCmd = new CollapseCmd();
    c.node = node;
    return JSON.stringify(c);
  }

  static deleteNode(node: string): string {
    return JSON.stringify(new NodeCmd('map.deleteNode', node));
  }

  static focusNode(node: string): string {
    return JSON.stringify(new NodeCmd('map.focus', node));
  }

  static select(nodes: string[]): string {
    const c: SelectCmd = new SelectCmd();
    c.nodes = nodes;
    return JSON.stringify(c);
  }

  /** ArkUI KeyCode → W3C KeyboardEvent.key（协议 2.4）；不认识的键返回空串（不下发） */
  static keyName(code: number, shift: boolean): string {
    if (code >= KeyCode.KEYCODE_A && code <= KeyCode.KEYCODE_Z) {
      const ch: string = String.fromCharCode(97 + code - KeyCode.KEYCODE_A);
      return shift ? ch.toUpperCase() : ch;
    }
    if (code >= KeyCode.KEYCODE_0 && code <= KeyCode.KEYCODE_9) {
      return String.fromCharCode(48 + code - KeyCode.KEYCODE_0);
    }
    switch (code) {
      case KeyCode.KEYCODE_ENTER:
      case KeyCode.KEYCODE_NUMPAD_ENTER:
        return 'Enter';
      case KeyCode.KEYCODE_TAB:
        return 'Tab';
      case KeyCode.KEYCODE_SPACE:
        return ' ';
      case KeyCode.KEYCODE_DEL:
        return 'Backspace';
      case KeyCode.KEYCODE_FORWARD_DEL:
        return 'Delete';
      case KeyCode.KEYCODE_ESCAPE:
        return 'Escape';
      case KeyCode.KEYCODE_DPAD_LEFT:
        return 'ArrowLeft';
      case KeyCode.KEYCODE_DPAD_RIGHT:
        return 'ArrowRight';
      case KeyCode.KEYCODE_DPAD_UP:
        return 'ArrowUp';
      case KeyCode.KEYCODE_DPAD_DOWN:
        return 'ArrowDown';
      case KeyCode.KEYCODE_MOVE_HOME:
        return 'Home';
      case KeyCode.KEYCODE_MOVE_END:
        return 'End';
      case KeyCode.KEYCODE_PAGE_UP:
        return 'PageUp';
      case KeyCode.KEYCODE_PAGE_DOWN:
        return 'PageDown';
      case KeyCode.KEYCODE_F2:
        return 'F2';
      default:
        return '';
    }
  }
}
