import { InkStroke } from '../types';

export interface CardBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function cardAt(cards: CardBox[], x: number, y: number): string | undefined {
  for (let i = cards.length - 1; i >= 0; i--) {
    const card = cards[i];
    if (x >= card.x && y >= card.y && x <= card.x + card.w && y <= card.y + card.h) return card.id;
  }
  return undefined;
}

export function moveCardInk(strokes: InkStroke[], before: CardBox[], after: CardBox[]): InkStroke[] {
  if (!strokes.some((stroke) => stroke.cardId)) return strokes;
  const oldCards = new Map(before.map((card) => [card.id, card]));
  const newCards = new Map(after.map((card) => [card.id, card]));
  return strokes.flatMap((stroke) => {
    const old = stroke.cardId && oldCards.get(stroke.cardId);
    if (!old || !stroke.cardId) return [stroke];
    const next = newCards.get(stroke.cardId);
    if (!next) return [];
    if (old.x === next.x && old.y === next.y && old.w === next.w && old.h === next.h) return [stroke];
    const sx = next.w / old.w;
    const sy = next.h / old.h;
    return [{
      ...stroke,
      points: stroke.points.map((point) => ({
        ...point,
        x: next.x + (point.x - old.x) * sx,
        y: next.y + (point.y - old.y) * sy
      }))
    }];
  });
}

/** 四角 + 四边：角同时改宽高，边只改一个方向 */
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

export function resizeCardBox(box: CardBox, corner: ResizeCorner, dx: number, dy: number, minW: number, minH: number) {
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  const horizontal = corner !== 'n' && corner !== 's';
  const vertical = corner !== 'e' && corner !== 'w';
  const w = horizontal ? Math.max(minW, Math.round(box.w + (west ? -dx : dx))) : box.w;
  const h = vertical ? Math.max(minH, Math.round(box.h + (north ? -dy : dy))) : box.h;
  return { w, h, x: west ? box.x + box.w - w : box.x, y: north ? box.y + box.h - h : box.y };
}
