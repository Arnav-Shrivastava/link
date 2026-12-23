import { describe, expect, it } from 'vitest';
import { displayFor, layOut } from '../../src/main/ui/overlay-layout';
import { placeLabel } from '../../src/renderer/src/overlay/place-label';

const main = { x: 0, y: 0, width: 1536, height: 864 };
const left = { x: -1920, y: -100, width: 1920, height: 1080 };

describe('overlay layout', () => {
  it('uses the display that shows most of the target', () => {
    expect(displayFor({ x: -30, y: 10, width: 100, height: 20 }, [main, left])).toBe(0);
    expect(displayFor({ x: -80, y: 10, width: 100, height: 20 }, [main, left])).toBe(1);
    expect(displayFor({ x: 5000, y: 10, width: 10, height: 10 }, [main, left])).toBe(-1);
    expect(displayFor({ x: 5, y: 5, width: 0, height: 0 }, [main, left])).toBe(0);
  });

  it('draws each mark once, in that display’s own coordinates', () => {
    const rect = { x: -1900, y: 0, width: 50, height: 20 };
    const views = layOut(
      {
        marks: [{ shape: 'box', rect, label: 'Here', tone: 'accent' }],
        pointer: { x: 100, y: 50 },
      },
      [main, left],
    );
    expect(views[0]).toEqual({ marks: [], pointer: { x: 100, y: 50 } });
    expect(views[1]?.marks[0]?.rect).toEqual({ x: 20, y: 100, width: 50, height: 20 });
    expect(views[1]?.pointer).toBeNull();
  });
});

describe('label placement', () => {
  const size = { width: 200, height: 40 };
  const at = (x: number, y: number) => placeLabel({ x, y, width: 100, height: 30 }, size, main, 12);
  it.each([
    ['below by default', at(600, 300), { x: 550, y: 342, side: 'below' }],
    ['above at the bottom edge', at(600, 830), { x: 550, y: 778, side: 'above' }],
    ['inside the left edge', at(0, 300), { x: 12, y: 342, side: 'below' }],
    ['inside the right edge', at(1500, 300), { x: 1324, y: 342, side: 'below' }],
  ])('%s', (_name, actual, expected) => {
    expect(actual).toEqual(expected);
  });
  it('stays on screen when the target fills it', () => {
    const { y } = placeLabel(main, size, main, 12);
    expect(y).toBe(864 - 40 - 12);
  });
});
