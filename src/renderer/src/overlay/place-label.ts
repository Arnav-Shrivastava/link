import type { Rect } from '../../../shared/geometry';

export interface Size {
  width: number;
  height: number;
}
export interface Placement {
  x: number;
  y: number;
  side: 'below' | 'above';
}

const EDGE = 12;

/** Puts a label under its target, or above when there is no room, and keeps it on the screen. */
export function placeLabel(target: Rect, label: Size, screen: Size, gap: number): Placement {
  const below = target.y + target.height + gap;
  const above = target.y - gap - label.height;
  const side = below + label.height + EDGE <= screen.height || above < EDGE ? 'below' : 'above';
  const clamp = (value: number, most: number) => Math.max(EDGE, Math.min(value, most - EDGE));
  return {
    x: clamp(target.x + target.width / 2 - label.width / 2, screen.width - label.width),
    y: clamp(side === 'below' ? below : above, screen.height - label.height),
    side,
  };
}
