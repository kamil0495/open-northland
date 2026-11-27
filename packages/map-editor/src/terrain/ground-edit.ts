import { deriveTerrain } from './derive/index.js';
import type { ContinentRecord, TerrainLanes } from './lanes.js';
import type { PatchLane } from './patch.js';
import type { TerrainRules } from './rules.js';
import { TransitionPlanner } from './transitions/index.js';
import { type TriangleKind, triangleCorners, trianglesAround } from './triangles.js';

/** What a ground edit needs of the document it changes: recorded writes and the follow-up queues. */
export interface EditSurface {
  readonly lanes: TerrainLanes;
  write(lane: PatchLane, index: number, value: number): void;
  replacePatternNames(names: readonly string[]): void;
  replaceTransitionTypes(types: readonly string[]): void;
  replaceContinentTable(table: readonly ContinentRecord[]): void;
  queueBrightness(x: number, y: number): void;
  touch(x: number, y: number): void;
}

const TRANSITION_LANES = {
  a: ['transitionsA1', 'transitionsA2'],
  b: ['transitionsB1', 'transitionsB2'],
} as const satisfies Record<TriangleKind, readonly PatchLane[]>;

/** Lanes that follow from the ground of the whole map and are re-derived when a stroke ends. */
const LATTICE_LANES = ['walkEdges', 'continents', 'roughness', 'moveableSize'] as const;

/**
 * Ground painting on one document: the pattern and logic type of the painted cells at once, the
 * transitions around them as the stroke goes, and the walk lattice and what hangs on it when it ends.
 */
export class GroundEdit {
  /** Triangles whose transitions the painting since the last {@link settle} can have changed. */
  private readonly replan = new Map<number, { x: number; y: number; kind: TriangleKind }>();
  private latticeChanged = false;

  constructor(
    private readonly surface: EditSurface,
    private readonly rules: TerrainRules,
  ) {}

  /** Paints both triangles of cell `(x, y)` with the pattern `patternName`. */
  paint(x: number, y: number, patternName: string): void {
    const { lanes } = this.surface;
    const cell = y * lanes.width + x;
    const pattern = this.patternIndex(patternName);
    const logic = this.rules.ground.logicTypeOf(patternName);
    if (lanes.logicA[cell] !== logic || lanes.logicB[cell] !== logic) this.latticeChanged = true;
    this.surface.write('patternsA', cell, pattern);
    this.surface.write('patternsB', cell, pattern);
    this.surface.write('logicA', cell, logic);
    this.surface.write('logicB', cell, logic);
    this.surface.queueBrightness(x, y);
    this.surface.touch(x, y);
    for (const kind of ['a', 'b'] as const) {
      for (const corner of triangleCorners(x, y, kind)) {
        if (corner.x < 0 || corner.x >= lanes.width || corner.y < 0 || corner.y >= lanes.height) continue;
        for (const triangle of trianglesAround(corner.x, corner.y)) {
          if (triangle.x < 0 || triangle.x >= lanes.width || triangle.y < 0 || triangle.y >= lanes.height)
            continue;
          this.replan.set(
            (triangle.y * lanes.width + triangle.x) * 2 + (triangle.kind === 'a' ? 0 : 1),
            triangle,
          );
        }
      }
    }
  }

  private patternIndex(name: string): number {
    const { lanes } = this.surface;
    const lower = name.toLowerCase();
    const known = lanes.patternNames.findIndex((candidate) => candidate.toLowerCase() === lower);
    if (known >= 0) return known;
    this.surface.replacePatternNames([...lanes.patternNames, name]);
    return lanes.patternNames.length - 1;
  }

  /** Lays the transitions of every triangle the painting reached, adding the names the map lacks to its `eatd`. */
  settle(): void {
    if (this.replan.size === 0) return;
    const { lanes } = this.surface;
    const planner = new TransitionPlanner(this.rules.transitions, lanes);
    let types = lanes.transitionTypes;
    const typeIndex = (name: string): number => {
      const lower = name.toLowerCase();
      const known = types.findIndex((candidate) => candidate.toLowerCase() === lower);
      if (known >= 0) return known;
      types = [...types, name];
      return types.length - 1;
    };
    for (const { x, y, kind } of this.replan.values()) {
      const cell = y * lanes.width + x;
      const [first, second] = planner.plan(x, y, kind, typeIndex);
      const [firstLane, secondLane] = TRANSITION_LANES[kind];
      this.surface.write(firstLane, cell, first);
      this.surface.write(secondLane, cell, second);
    }
    this.replan.clear();
    if (types !== lanes.transitionTypes) this.surface.replaceTransitionTypes(types);
  }

  /**
   * Re-derives the walk lattice and the lanes built on it from the painted ground, keeping continent ids.
   * They follow logic types alone, so painting that leaves every logic type as it was skips the pass.
   */
  finish(): void {
    if (!this.latticeChanged) return;
    this.latticeChanged = false;
    const { lanes } = this.surface;
    const derived = deriveTerrain(lanes, this.rules.ground, {
      lane: lanes.continents,
      table: lanes.continentTable,
    });
    for (const lane of LATTICE_LANES) {
      const values = derived[lane];
      for (let i = 0; i < values.length; i++) this.surface.write(lane, i, values[i] as number);
    }
    if (JSON.stringify(derived.continentTable) !== JSON.stringify(lanes.continentTable)) {
      this.surface.replaceContinentTable(derived.continentTable);
    }
  }

  /** Drops what painting queued, after the edit was taken back. */
  discard(): void {
    this.replan.clear();
    this.latticeChanged = false;
  }
}
