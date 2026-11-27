import { GROUND_LAND, TRIANGLE_A_NODES, TRIANGLE_B_NODES } from '@open-northland/data';
import type { GroundRules } from '../rules.js';
import { CONTINENT_VOID, CONTINENT_WATER, type Continents } from './continents.js';

export interface RoughnessInput {
  readonly width: number;
  readonly height: number;
  readonly logicA: Uint8Array;
  readonly logicB: Uint8Array;
  readonly continents: Continents;
  /** `lmro`: 1 where a road runs. */
  readonly roads: Uint8Array;
}

/**
 * `lmpr`, what stepping off a node costs. A node outside every continent is 0; one in water, or under
 * a road, is 1; a land node takes the whole-number mean of `moveresistance` over the walkable land
 * triangles that touch it. Replays the owned corpus except where its continent lane is stale.
 */
export function deriveRoughness(input: RoughnessInput, rules: GroundRules): Uint8Array {
  const { width, height, logicA, logicB, continents, roads } = input;
  const nodeWidth = width * 2;
  const nodeHeight = height * 2;
  const sum = new Uint16Array(nodeWidth * nodeHeight);
  const count = new Uint8Array(nodeWidth * nodeHeight);
  const stamp = (
    nodes: readonly (readonly [number, number])[],
    hx: number,
    hy: number,
    resistance: number,
  ): void => {
    for (const [dx, dy] of nodes) {
      const x = hx + dx;
      const y = hy + dy;
      if (x < 0 || y < 0 || x >= nodeWidth || y >= nodeHeight) continue;
      const at = y * nodeWidth + x;
      sum[at] = (sum[at] as number) + resistance;
      count[at] = (count[at] as number) + 1;
    }
  };
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const cell = row * width + col;
      const hx = 2 * col + (row & 1);
      const hy = 2 * row;
      const a = logicA[cell] as number;
      const b = logicB[cell] as number;
      if (rules.kindOf(a) === GROUND_LAND) stamp(TRIANGLE_A_NODES, hx, hy, rules.moveResistanceOf(a));
      if (rules.kindOf(b) === GROUND_LAND) stamp(TRIANGLE_B_NODES, hx, hy, rules.moveResistanceOf(b));
    }
  }
  const out = new Uint8Array(nodeWidth * nodeHeight);
  for (let node = 0; node < out.length; node++) {
    const id = continents.lane[node] as number;
    const type = id === CONTINENT_VOID ? CONTINENT_VOID : (continents.table[id]?.type ?? CONTINENT_VOID);
    if (type === CONTINENT_VOID) continue;
    if (type === CONTINENT_WATER || roads[node] === 1) out[node] = 1;
    else out[node] = Math.floor((sum[node] as number) / Math.max(1, count[node] as number));
  }
  return out;
}
