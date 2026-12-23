import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Rect } from '../../../shared/geometry';
import type { OverlayMark, OverlayView } from '../../../shared/task';
import { link } from '../ui/link';
import { placeLabel, type Placement } from './place-label';

const PADDING = 6;
const ARROW = 56;
const screenSize = () => ({ width: window.innerWidth, height: window.innerHeight });

export function Overlay() {
  const [view, setView] = useState<OverlayView>({ marks: [], pointer: null });
  useEffect(() => link.on('overlay', setView), []);
  return (
    <div aria-hidden className="fixed inset-0 overflow-hidden">
      <AnimatePresence>
        {view.marks.map((mark) => (
          <Mark key={JSON.stringify(mark)} mark={mark} />
        ))}
      </AnimatePresence>
      <AnimatePresence>
        {view.pointer && <Pointer key="pointer" x={view.pointer.x} y={view.pointer.y} />}
      </AnimatePresence>
    </div>
  );
}

/** A soft drop with its point at the target: Link's own shape, unlike a system cursor. */
function Pointer({ x, y }: { x: number; y: number }) {
  return (
    <motion.div
      className="absolute top-0 left-0"
      initial={{ opacity: 0, x: x + 60, y: y + 60 }}
      animate={{ opacity: 1, x, y }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
    >
      <svg width="34" height="34" viewBox="0 0 34 34" className="overlay-halo">
        <path
          d="M1.5 1.5 C12 3 25 5 29 14 C33 24 24 33 14 29 C5 25 3 12 1.5 1.5 Z"
          className="fill-accent stroke-white"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="17.5" cy="17.5" r="4" className="fill-white" />
      </svg>
    </motion.div>
  );
}

function Mark({ mark }: { mark: OverlayMark }) {
  const { shape, label, tone } = mark;
  const box = grow(mark.rect, shape === 'circle' ? PADDING * 2 : PADDING);
  const gap = shape === 'arrow' ? ARROW + 8 : shape === 'none' ? 34 : 12;
  const bubble = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  useLayoutEffect(() => {
    const { offsetWidth: width = 0, offsetHeight: height = 0 } = bubble.current ?? {};
    setPlace(placeLabel(box, { width, height }, screenSize(), gap));
    // A mark never changes after it is drawn: a new one gets a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stroke = tone === 'warning' ? 'border-warn' : 'border-accent';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      style={{ transformOrigin: `${box.x + box.width / 2}px ${box.y + box.height / 2}px` }}
      className="absolute inset-0"
    >
      {(shape === 'box' || shape === 'circle') && (
        <div
          className={`overlay-ring absolute border-[3px] ${stroke}`}
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            borderRadius: shape === 'circle' ? '50%' : 12,
          }}
        />
      )}
      {shape === 'arrow' && place && <Arrow box={box} side={place.side} />}
      {label && (
        <div
          ref={bubble}
          className="overlay-halo absolute max-w-80 rounded-xl border border-line bg-raised px-4 py-2.5 text-[15px] font-semibold text-text"
          style={{ left: place?.x ?? 0, top: place?.y ?? 0, opacity: place ? 1 : 0 }}
        >
          {label}
        </div>
      )}
    </motion.div>
  );
}

function Arrow({ box, side }: { box: Rect; side: Placement['side'] }) {
  const down = side === 'above';
  return (
    <svg
      width="36"
      height={ARROW}
      viewBox={`0 0 36 ${ARROW}`}
      className="overlay-halo absolute"
      style={{
        left: box.x + box.width / 2 - 18,
        top: down ? box.y - ARROW - 2 : box.y + box.height + 2,
        rotate: down ? '180deg' : undefined,
      }}
    >
      {['stroke-white', 'stroke-accent'].map((color, index) => (
        <path
          key={color}
          d={`M18 ${ARROW - 5} C16 36 20 22 18 6 M7 17 L18 5 L29 17`}
          fill="none"
          className={color}
          strokeWidth={index === 0 ? 9 : 5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

/** Grows a rectangle a little so that the outline does not cover the item. */
const grow = (rect: Rect, by: number): Rect => ({
  x: rect.x - by,
  y: rect.y - by,
  width: rect.width + by * 2,
  height: rect.height + by * 2,
});
