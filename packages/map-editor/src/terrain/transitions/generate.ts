import { TRANSITION_NONE, TRANSITION_PAIRS } from '@open-northland/data';
import { type TriangleKind, triangleCorners, trianglesAround } from '../triangles.js';
import type { TransitionRules } from './rules.js';

const LAYERS = 2;
/** The pair variant (`value % 6`) each set of covered corners selects; the mask bit `i` is corner `i`. */
const VARIANT_OF_CORNERS: readonly number[] = [-1, 3, 4, 2, 5, 1, 0, -1];
/** The transitions a point type offers that a generated edge picks among. */
const VARIANTS_PICKED = 2;
const RANK_NONE = Number.POSITIVE_INFINITY;

export interface TransitionGround {
  readonly width: number;
  readonly height: number;
  readonly patternNames: readonly string[];
  readonly patternsA: Uint16Array;
  readonly patternsB: Uint16Array;
  /** `lmpa`, `lmpb`: a triangle of logic type 0 takes no transition. */
  readonly logicA: Uint8Array;
  readonly logicB: Uint8Array;
}

/** The two stacked transition lanes' values of one triangle, {@link TRANSITION_NONE} for an empty layer. */
export type TriangleTransitions = readonly [first: number, second: number];

function pick(x: number, y: number, kind: TriangleKind, layer: number, count: number): number {
  if (count < 2) return 0;
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(kind === 'a' ? 1 : 2, 83492791);
  h = Math.imul(h ^ layer, 2654435761);
  return (h >>> 16) % count;
}

/**
 * Lays transitions where the ground families of a vertex's six triangles differ, as the original's
 * editor does and the owned maps show: per triangle, up to two layers, each drawing the topmost family
 * among its corners over the corners that touch it. The choice between a family's two variants is a
 * hash of the triangle, where the original rolls a die.
 */
export class TransitionPlanner {
  private readonly rankOfPattern: readonly (number | null)[];

  constructor(
    private readonly rules: TransitionRules,
    private readonly ground: TransitionGround,
  ) {
    this.rankOfPattern = ground.patternNames.map((name) => rules.rankOfPattern(name));
  }

  private ranksAt(x: number, y: number): number[] {
    const { width, height, patternsA, patternsB } = this.ground;
    const ranks: number[] = [];
    for (const triangle of trianglesAround(x, y)) {
      if (triangle.x < 0 || triangle.x >= width || triangle.y < 0 || triangle.y >= height) continue;
      const lane = triangle.kind === 'a' ? patternsA : patternsB;
      const rank = this.rankOfPattern[lane[triangle.y * width + triangle.x] as number] ?? null;
      if (rank !== null && !ranks.includes(rank)) ranks.push(rank);
    }
    return ranks;
  }

  /**
   * The values of triangle `kind` of cell `(x, y)`; `typeIndex` turns a transition name into its index
   * in the map's `eatd` dictionary, adding it when the map lacks it.
   */
  plan(x: number, y: number, kind: TriangleKind, typeIndex: (name: string) => number): TriangleTransitions {
    const { width, logicA, logicB } = this.ground;
    const values = [TRANSITION_NONE, TRANSITION_NONE];
    const logic = kind === 'a' ? logicA : logicB;
    if (logic[y * width + x] === 0) return [TRANSITION_NONE, TRANSITION_NONE];
    let corners = triangleCorners(x, y, kind).map((corner) => this.ranksAt(corner.x, corner.y));
    for (let layer = 0; layer < LAYERS; layer++) {
      const tops = corners.map((ranks) => (ranks.length === 0 ? RANK_NONE : Math.min(...ranks)));
      if (tops[0] === tops[1] && tops[1] === tops[2]) break;
      const chosen = Math.min(...tops);
      let mask = 0;
      corners.forEach((ranks, i) => {
        if (ranks.includes(chosen)) mask |= 1 << i;
      });
      const names = this.rules.transitionsOfRank(chosen);
      const variant = VARIANT_OF_CORNERS[mask] ?? -1;
      if (names.length > 0 && variant >= 0) {
        const name = names[pick(x, y, kind, layer, Math.min(names.length, VARIANTS_PICKED))] as string;
        const value = typeIndex(name) * TRANSITION_PAIRS + variant;
        if (value >= TRANSITION_NONE)
          throw new RangeError('the map has more transitions than a lane can name');
        values[layer] = value;
      }
      corners = corners.map((ranks) => ranks.filter((rank) => rank !== chosen));
    }
    return [values[0] as number, values[1] as number];
  }
}
