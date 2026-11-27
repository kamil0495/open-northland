import type { ContinentRecord, TerrainLanes } from '../lanes.js';
import type { GroundRules } from '../rules.js';
import { deriveBrightness } from './brightness.js';
import { type Continents, deriveContinents } from './continents.js';
import { deriveLattice, deriveLogicTypes, logicTypesOfPatterns } from './ground.js';
import { deriveMoveableSize } from './moveable.js';
import { deriveRoughness } from './roughness.js';

export { brightnessAt, deriveBrightness } from './brightness.js';
export { type Continents, deriveContinents } from './continents.js';

/** The lanes of a terrain that follow from its heights and patterns, objects and roads. */
export interface DerivedTerrain {
  readonly brightness: Uint8Array;
  readonly logicA: Uint8Array;
  readonly logicB: Uint8Array;
  readonly walkEdges: Uint8Array;
  readonly continents: Uint8Array;
  readonly continentTable: readonly ContinentRecord[];
  readonly roughness: Uint8Array;
  readonly moveableSize: Uint8Array;
}

/**
 * Derives every lane of `lanes` that follows from the others, in the order they depend on each
 * other. `previous` continents keep their ids.
 */
export function deriveTerrain(
  lanes: TerrainLanes,
  rules: GroundRules,
  previous?: Continents,
): DerivedTerrain {
  const { width, height } = lanes;
  const byPattern = logicTypesOfPatterns(lanes.patternNames, rules);
  const logicA = deriveLogicTypes(lanes.patternsA, byPattern);
  const logicB = deriveLogicTypes(lanes.patternsB, byPattern);
  const lattice = deriveLattice(width, height, logicA, logicB, rules);
  const continents = deriveContinents(lattice.kinds, width * 2, previous);
  return {
    brightness: deriveBrightness({ width, height, heights: lanes.heights, logicA, logicB }),
    logicA,
    logicB,
    walkEdges: lattice.edges,
    continents: continents.lane,
    continentTable: continents.table,
    roughness: deriveRoughness({ width, height, logicA, logicB, continents, roads: lanes.roads }, rules),
    moveableSize: deriveMoveableSize(width * 2, lattice.edges, lanes.walkBlocked, lanes.buildBlocked),
  };
}
