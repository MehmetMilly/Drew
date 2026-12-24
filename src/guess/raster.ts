// Turns strokes into the guesser's input image. tools/guess/raster.py does the same maths for
// training (checked by tools/guess/check_raster.ts): change both or neither.

/** Image side in pixels. */
export const N = 40;
/** Empty border around the fitted drawing, in pixels. */
export const MARGIN = 2.5;
/** Half the line width, in pixels. */
export const RADIUS = 1.0;

type P = { x: number; y: number };

/**
 * N×N row-major image, 0 = paper, 1 = ink. The drawing's bounding box is centred and its longer
 * side fills N − 2·MARGIN, so position and size do not matter.
 */
export function raster(strokes: P[][]): Float32Array {
  const img = new Float32Array(N * N);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const s of strokes)
    for (const p of s) {
      if (!Number.isFinite(p.x + p.y)) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  if (minX > maxX) return img;
  const size = Math.max(maxX - minX, maxY - minY);
  const k = size > 0 ? (N - 2 * MARGIN) / size : 0;
  const ox = N / 2 - ((minX + maxX) / 2) * k;
  const oy = N / 2 - ((minY + maxY) / 2) * k;
  const reach = RADIUS + 0.5;

  for (const s of strokes) {
    let ax = NaN,
      ay = NaN,
      drawn = 0;
    for (let i = 0; i < s.length; i++) {
      const p = s[i];
      if (!Number.isFinite(p.x + p.y)) continue;
      const bx = p.x * k + ox,
        by = p.y * k + oy;
      if (drawn > 0) segment(img, ax, ay, bx, by, reach);
      ax = bx;
      ay = by;
      drawn++;
    }
    if (drawn === 1) segment(img, ax, ay, ax, ay, reach); // a dot
  }
  return img;
}

/** Stamps one anti-aliased segment: ink = clamp(reach − distance to the segment), keeping the max. */
function segment(img: Float32Array, ax: number, ay: number, bx: number, by: number, reach: number) {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach));
  const x1 = Math.min(N - 1, Math.floor(Math.max(ax, bx) + reach));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach));
  const y1 = Math.min(N - 1, Math.floor(Math.max(ay, by) + reach));
  const dx = bx - ax,
    dy = by - ay;
  const len2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax,
        py = y + 0.5 - ay;
      let t = len2 > 0 ? (px * dx + py * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx,
        ey = py - t * dy;
      const v = Math.min(1, reach - Math.sqrt(ex * ex + ey * ey));
      if (v > img[y * N + x]) img[y * N + x] = v;
    }
  }
}
