import { TILE_HALF_H, TILE_HALF_W } from '../projection/index.js';
import { BRIGHTNESS_NEUTRAL } from './brightness.js';
import { clampedCellAt } from './cell-field.js';
import { elevationLiftPerUnit } from './elevation.js';

/**
 * Slope hillshading from the map's elevation lane - an Open Northland enhancement, not an original
 * mechanism. It stands in as the whole lane on a map without `embr`, and only accents an `embr` map at
 * {@link HILLSHADE_ENHANCE} so the bake stays the faithful signal. Light direction, slope exaggeration
 * and enhance strength are all named approximations, not measured values.
 */

/**
 * The fixed light direction in screen space (+x right, +y down, +z out of the ground plane), pointing
 * from the surface toward the light - upper-left, consistent with the baked cast-shadow art. Stored
 * unnormalized.
 */
const HILLSHADE_LIGHT = { x: -0.6, y: -0.45, z: 0.7 } as const;

/**
 * Multiplier on the geometric slope before shading: the true projected slopes are shallow (a steep
 * 8-unit/cell rise is only ~0.14 px/px) and would shade invisibly.
 */
const SLOPE_EXAGGERATION = 8;

/** How strongly the hillshade accents a map that already carries the baked `embr` plane (0 = off,
 *  1 = full hillshade on top of the bake). */
const HILLSHADE_ENHANCE = 0.35;

/** Clamp of the relative hillshade multiplier (flat = 1), keeping extreme synthetic slopes readable. */
const HILLSHADE_MIN = 0.55;
const HILLSHADE_MAX = 1.45;

/** The cells whose shading a change of the lanes can alter: `x1` and `y1` are exclusive. */
export interface ShadingRegion {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

type RelativeShade = (col: number, row: number) => { readonly relative: number; readonly sloped: boolean };

/** The hillshade multiplier of one cell (flat ground = 1): the central-difference gradient in world px,
 *  Lambert against {@link HILLSHADE_LIGHT}. */
function relativeShadeOf(elevation: readonly number[], width: number, height: number): RelativeShade {
  const liftPerUnit = elevationLiftPerUnit();
  // World px per elevation unit over world px per neighbouring cell - the projected slope, exaggerated.
  const slopeX = (liftPerUnit / (2 * TILE_HALF_W)) * SLOPE_EXAGGERATION;
  const slopeY = (liftPerUnit / (2 * TILE_HALF_H)) * SLOPE_EXAGGERATION;
  const lightLen = Math.hypot(HILLSHADE_LIGHT.x, HILLSHADE_LIGHT.y, HILLSHADE_LIGHT.z);
  const lx = HILLSHADE_LIGHT.x / lightLen;
  const ly = HILLSHADE_LIGHT.y / lightLen;
  const lz = HILLSHADE_LIGHT.z / lightLen;
  const at = clampedCellAt(elevation, width, height);
  return (col, row) => {
    const gx = ((at(col + 1, row) - at(col - 1, row)) / 2) * slopeX;
    const gy = ((at(col, row + 1) - at(col, row - 1)) / 2) * slopeY;
    // Surface normal of z = -lift (screen y grows downward, lift subtracts): n = (-gx, -gy, 1).
    const invLen = 1 / Math.hypot(gx, gy, 1);
    const dot = (-gx * lx - gy * ly + lz) * invLen;
    // Relative to flat ground (n = +z, dot = lz), so flat cells stay exactly neutral.
    const relative = Math.max(0, dot) / lz;
    return {
      relative: Math.min(HILLSHADE_MAX, Math.max(HILLSHADE_MIN, relative)),
      sloped: gx !== 0 || gy !== 0,
    };
  };
}

function shadedValue(baked: number | undefined, relative: number): number {
  if (baked === undefined) return clampByte(BRIGHTNESS_NEUTRAL * relative);
  return clampByte(baked * (1 + HILLSHADE_ENHANCE * (relative - 1)));
}

/**
 * Compose the per-cell shading lane the ground and the anchored sprites multiply by: row-major, u8-range,
 * neutral at {@link BRIGHTNESS_NEUTRAL}, or `undefined` when there is nothing to shade with at all.
 */
export function composeShadingLane(
  brightness: readonly number[] | undefined,
  elevation: readonly number[] | undefined,
  width: number,
  height: number,
): readonly number[] | undefined {
  const cells = width * height;
  if (elevation === undefined || elevation.length !== cells || cells === 0) return brightness;
  const shade = relativeShadeOf(elevation, width, height);
  const baked = brightness !== undefined && brightness.length === cells ? brightness : undefined;
  const out = new Array<number>(cells);
  let anySlope = false;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const cell = shade(col, row);
      if (cell.sloped) anySlope = true;
      const i = row * width + col;
      out[i] = shadedValue(baked?.[i], cell.relative);
    }
  }
  if (!anySlope) return brightness;
  return out;
}

/**
 * Recomposes the cells of `lane` (a lane {@link composeShadingLane} built, never the baked lane itself)
 * inside `region` and one cell around it, where a change of `elevation` reaches the gradient. The lane
 * ends as a full recomposition would leave it.
 */
export function recomposeShadingCells(
  lane: number[],
  brightness: readonly number[] | undefined,
  elevation: readonly number[],
  width: number,
  height: number,
  region: ShadingRegion,
): void {
  const shade = relativeShadeOf(elevation, width, height);
  const baked = brightness !== undefined && brightness.length === width * height ? brightness : undefined;
  const x0 = Math.max(0, region.x0 - 1);
  const y0 = Math.max(0, region.y0 - 1);
  const x1 = Math.min(width, region.x1 + 1);
  const y1 = Math.min(height, region.y1 + 1);
  for (let row = y0; row < y1; row++) {
    for (let col = x0; col < x1; col++) {
      const cell = row * width + col;
      lane[cell] = shadedValue(baked?.[cell], shade(col, row).relative);
    }
  }
}

function clampByte(v: number): number {
  const r = Math.round(v);
  return r < 0 ? 0 : r > 255 ? 255 : r;
}
