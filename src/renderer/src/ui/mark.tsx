import { mark } from '../../../../build/mark.mjs';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 54 54">${mark({ left: '#8d98a8', right: '#22b3a1' })}</svg>`;
const source = `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Link's mark, drawn from the same source as the app icon. */
export function Mark({ size = 28 }: { size?: number }) {
  return <img src={source} alt="" width={size} height={size} />;
}
