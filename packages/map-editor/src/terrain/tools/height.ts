import { HEIGHT_MAX, type TerrainDocument } from '../document.js';

export type HeightToolKind = 'raise' | 'lower' | 'smooth' | 'flatten' | 'set';
export type BrushShape = 'circle' | 'square';

export interface HeightBrush {
  readonly tool: HeightToolKind;
  readonly shape: BrushShape;
  /** Cells from the centre to the edge. */
  readonly radius: number;
  /** 1 to 10. */
  readonly strength: number;
  /** The height `set` paints toward. */
  readonly target: number;
}

export const BRUSH_RADIUS_MIN = 1;
export const BRUSH_RADIUS_MAX = 24;
export const BRUSH_STRENGTH_MAX = 10;

/** Height units a raise or lower moves a cell under the brush centre per second, per point of strength. */
const RATE_PER_STRENGTH = 12;
/** How fast smooth, flatten and set close on their target, per second, per point of strength. */
const PULL_PER_STRENGTH = 0.6;
/** The part of a square brush's half-width, from the edge in, that fades out. */
const SQUARE_FADE = 0.3;

/**
 * How much of the brush reaches a cell `(dx, dy)` away from its centre, 0 to 1. Distance counts in
 * cells as the map draws them: a row down is one cell and an odd row sits half a cell right.
 */
export function brushWeight(shape: BrushShape, radius: number, dx: number, dy: number): number {
  const reach = radius + 0.5;
  if (shape === 'square') {
    const edge = Math.max(Math.abs(dx), Math.abs(dy)) / reach;
    if (edge >= 1) return 0;
    return edge <= 1 - SQUARE_FADE ? 1 : (1 - edge) / SQUARE_FADE;
  }
  const distance = Math.hypot(dx, dy) / reach;
  return distance >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * distance));
}

function stagger(y: number): number {
  return (y & 1) / 2;
}

/**
 * One brush stroke on a terrain document: each {@link apply} moves the heights under the brush and
 * re-bakes brightness around them. Heights are whole numbers, so the fraction a small step leaves is
 * kept until the stroke ends and adds up.
 */
export class HeightStroke {
  private readonly exact = new Map<number, number>();
  private flatten: number | null = null;

  constructor(
    private readonly document: TerrainDocument,
    private readonly brush: HeightBrush,
  ) {}

  /** Applies the brush at cell `(cx, cy)` for `seconds` of held time. */
  apply(cx: number, cy: number, seconds: number): void {
    const { width, height, heights } = this.document.lanes;
    const { tool, shape, radius, strength, target } = this.brush;
    if (tool === 'flatten' && this.flatten === null) this.flatten = heights[cy * width + cx] as number;
    const goal = tool === 'flatten' ? (this.flatten ?? 0) : target;
    const reach = Math.ceil(radius + 1);
    const centreX = cx + stagger(cy);
    for (let y = Math.max(0, cy - reach); y <= Math.min(height - 1, cy + reach); y++) {
      for (let x = Math.max(0, cx - reach); x <= Math.min(width - 1, cx + reach); x++) {
        const weight = brushWeight(shape, radius, x + stagger(y) - centreX, y - cy);
        if (weight === 0) continue;
        const index = y * width + x;
        const current = this.exact.get(index) ?? (heights[index] as number);
        let next = current;
        if (tool === 'raise') next = current + weight * strength * RATE_PER_STRENGTH * seconds;
        else if (tool === 'lower') next = current - weight * strength * RATE_PER_STRENGTH * seconds;
        else {
          const pull = 1 - Math.exp(-weight * strength * PULL_PER_STRENGTH * seconds);
          const toward = tool === 'smooth' ? this.neighbourMean(x, y) : goal;
          next = current + (toward - current) * pull;
        }
        next = Math.max(0, Math.min(HEIGHT_MAX, next));
        this.exact.set(index, next);
        this.document.setHeight(x, y, next);
      }
    }
    this.document.flush();
  }

  private neighbourMean(x: number, y: number): number {
    const { width, height, heights } = this.document.lanes;
    let sum = 0;
    let count = 0;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        sum += heights[ny * width + nx] as number;
        count++;
      }
    }
    return sum / count;
  }
}
