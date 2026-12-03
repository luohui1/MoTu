import type { ActiveCanvasTool, BrushSettings } from '../types';

/**
 * 指针工具解析：
 * - 手指触控（touch）始终为手势平移/选卡/移动（笔写手移）；
 * - 当用户在画笔坞明确选中蓝色鼠标箭头（tool === 'hand'）时，触控笔 / 鼠标 / 手指一律执行选中、移动与斜角缩放；
 * - 当选中钢笔/毛笔/荧光笔/橡皮/套索时，触控笔与鼠标执行对应书写或擦除。
 */
export function pointerTool(pointerType: string, brush: BrushSettings): ActiveCanvasTool {
  if (pointerType === 'touch' || brush.tool === 'hand') return 'hand';
  return brush.tool;
}
