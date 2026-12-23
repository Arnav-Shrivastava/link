export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
  /** A tiny copy for noticing changes. */
  thumbnail: Buffer;
}

/** True when more than a blinking cursor's worth of the picture is different. */
export function looksDifferent(before: Buffer, after: Buffer): boolean {
  if (before.length !== after.length) return true;
  let changed = 0;
  for (let i = 0; i < before.length; i++) {
    if (Math.abs((before[i] ?? 0) - (after[i] ?? 0)) > 10) changed++;
  }
  return changed > before.length * 0.002;
}
