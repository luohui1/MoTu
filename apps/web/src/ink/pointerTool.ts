import type { ActiveCanvasTool, BrushSettings } from '../types';

export function pointerTool(pointerType: string, brush: BrushSettings): ActiveCanvasTool {
  if (pointerType === 'touch') return 'hand';
  return pointerType === 'pen' && brush.tool === 'hand' ? brush.lastPen : brush.tool;
}
