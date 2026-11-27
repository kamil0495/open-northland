/**
 * `embr`, the baked brightness of each cell's top-left vertex, from the height lane and the ground.
 * The kernel and the curve were fitted to the owned corpus and replay it exactly; see
 * `docs/formats/MAPDAT.md`, "Derived lanes".
 */

/** The value of flat, lit ground. */
export const BRIGHTNESS_FLAT = 127;
const BRIGHTNESS_MIN = 4;
const BRIGHTNESS_MAX = 255;
const DARK_UP_TO = 60;
const DARK_OFFSET = 45;
const BRIGHT_FROM = 200;
const BRIGHT_OFFSET = 150;

export interface BrightnessGrid {
  readonly width: number;
  readonly height: number;
  /** `lmhe`, one height per cell. */
  readonly heights: Uint8Array;
  /** lmpa, lmpb: a triangle of logic type 0 blacks out the vertices it touches. */
  readonly logicA: Uint8Array;
  readonly logicB: Uint8Array;
}

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

/** The brightness of cell `(x, y)`; the grid wraps at its edges, as the original's does. */
export function brightnessAt(grid: BrightnessGrid, x: number, y: number): number {
  const { width, height, heights, logicA, logicB } = grid;
  const at = (cx: number, cy: number): number => wrap(cy, height) * width + wrap(cx, width);
  const odd = (y & 1) === 1;
  // The six triangles that meet at the cell's top-left vertex: three A, three B.
  const here = at(x, y);
  const above = at(x, y - 1);
  const left = at(x - 1, y);
  const aboveSide = odd ? at(x + 1, y - 1) : at(x - 1, y - 1);
  if (logicA[here] === 0 || logicA[above] === 0 || logicA[aboveSide] === 0) return 0;
  if (logicB[here] === 0 || logicB[odd ? above : left] === 0 || logicB[odd ? left : aboveSide] === 0)
    return 0;
  // 4.5, -1.5, -4.5 and 1.5 times four heights, cut toward zero as a whole.
  const twice =
    9 * (heights[at(x, y)] as number) -
    3 * (heights[at(odd ? x - 1 : x - 2, y + 1)] as number) -
    9 * (heights[at(x - 1, y + 2)] as number) +
    3 * (heights[at(x, y + 2)] as number);
  const pre = BRIGHTNESS_FLAT + Math.trunc(twice / 2);
  let value = pre;
  if (pre >= BRIGHT_FROM) value = Math.floor(pre / 4) + BRIGHT_OFFSET;
  else if (pre <= DARK_UP_TO) value = Math.ceil(pre / 4) + DARK_OFFSET;
  return Math.max(BRIGHTNESS_MIN, Math.min(BRIGHTNESS_MAX, value));
}

/** The brightness lane of the whole grid. */
export function deriveBrightness(grid: BrightnessGrid): Uint8Array {
  const out = new Uint8Array(grid.width * grid.height);
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) out[y * grid.width + x] = brightnessAt(grid, x, y);
  }
  return out;
}
