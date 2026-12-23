// Source of Link's original mark: two woven rings. scripts/icons.mjs renders it to PNG.
const LEFT = 'M19 19h6a13 13 0 0 1 0 26h-6a13 13 0 0 1 0-26z';
const RIGHT = 'M39 19h6a13 13 0 0 1 0 26h-6a13 13 0 0 1 0-26z';

/** Each ring has a gap where the other passes over it, so the mark works on any background. */
export function mark({ left, right, width = 6, gap = 3 }) {
  const cut = (
    id,
    path,
    clip,
  ) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
    <rect width="64" height="64" fill="#fff"/><g clip-path="url(#${clip})"><path d="${path}" fill="none" stroke="#000" stroke-width="${width + gap * 2}"/></g></mask>`;
  return `<clipPath id="t"><rect width="64" height="32"/></clipPath><clipPath id="b"><rect y="32" width="64" height="32"/></clipPath>
    ${cut('l', RIGHT, 'b')}${cut('r', LEFT, 't')}
    <g transform="rotate(-35 32 32)" fill="none" stroke-width="${width}"><path d="${LEFT}" stroke="${left}" mask="url(#l)"/><path d="${RIGHT}" stroke="${right}" mask="url(#r)"/></g>`;
}
