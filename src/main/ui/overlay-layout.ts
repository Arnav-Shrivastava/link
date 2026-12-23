import type { Point, Rect } from '../../shared/geometry';
import type { OverlayMark, OverlayView } from '../../shared/task';

/** What to draw, in the same units that Electron uses for windows and displays. */
export interface Scene {
  marks: OverlayMark[];
  pointer: Point | null;
}

export const EMPTY_SCENE: Scene = { marks: [], pointer: null };

const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The display that shows most of the rectangle, or -1 if it is not on any of them. */
export function displayFor(rect: Rect, displays: readonly Rect[]): number {
  // A zero-size target still belongs to a display.
  const solid = { ...rect, width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  let best = -1;
  let most = 0;
  displays.forEach((display, index) => {
    const area = shared(solid, display);
    if (area > most) {
      most = area;
      best = index;
    }
  });
  return best;
}

/** Splits a scene into one view per display, in that display's own coordinates. */
export function layOut(scene: Scene, displays: readonly Rect[]): OverlayView[] {
  const views: OverlayView[] = displays.map(() => ({ marks: [], pointer: null }));
  for (const mark of scene.marks) {
    const index = displayFor(mark.rect, displays);
    const display = displays[index];
    if (!display) continue;
    const { rect } = mark;
    views[index]?.marks.push({
      ...mark,
      rect: { ...rect, x: rect.x - display.x, y: rect.y - display.y },
    });
  }
  if (scene.pointer) {
    const { x, y } = scene.pointer;
    const index = displayFor({ x, y, width: 1, height: 1 }, displays);
    const display = displays[index];
    const view = views[index];
    if (display && view) view.pointer = { x: x - display.x, y: y - display.y };
  }
  return views;
}
