import type { ContinentRecord, TerrainLanes } from './lanes.js';

/** The lanes an edit changes: the chunk each is stored in and the width of its packed form. */
export const PATCH_LANES = {
  heights: { tag: 'lmhe', width: 8, nodes: false },
  brightness: { tag: 'embr', width: 8, nodes: false },
  patternsA: { tag: 'empa', width: 16, nodes: false },
  patternsB: { tag: 'empb', width: 16, nodes: false },
  transitionsA1: { tag: 'emt1', width: 8, nodes: false },
  transitionsB1: { tag: 'emt2', width: 8, nodes: false },
  transitionsA2: { tag: 'emt3', width: 8, nodes: false },
  transitionsB2: { tag: 'emt4', width: 8, nodes: false },
  logicA: { tag: 'lmpa', width: 8, nodes: false },
  logicB: { tag: 'lmpb', width: 8, nodes: false },
  continents: { tag: 'lmco', width: 8, nodes: true },
  walkEdges: { tag: 'lmtw', width: 8, nodes: true },
  roughness: { tag: 'lmpr', width: 8, nodes: true },
  moveableSize: { tag: 'lmms', width: 8, nodes: true },
} as const;

export type PatchLane = keyof typeof PATCH_LANES;

/** The new and the old value of every entry one edit changed in a lane. */
export interface LaneChange {
  readonly lane: PatchLane;
  readonly indices: Uint32Array;
  readonly before: Uint16Array;
  readonly after: Uint16Array;
}

/** One undoable terrain edit: its changed entries, so that undo and redo copy values and never derive. */
export interface TerrainPatch {
  readonly changes: readonly LaneChange[];
  readonly patternNames?: { readonly before: readonly string[]; readonly after: readonly string[] };
  readonly transitionTypes?: { readonly before: readonly string[]; readonly after: readonly string[] };
  readonly continentTable?: {
    readonly before: readonly ContinentRecord[];
    readonly after: readonly ContinentRecord[];
  };
}

/** A rectangle of cells, `x1` and `y1` exclusive. */
export interface CellRegion {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export type PatchDirection = 'forward' | 'back';

export function applyPatch(lanes: TerrainLanes, patch: TerrainPatch, direction: PatchDirection): void {
  for (const change of patch.changes) {
    const lane = lanes[change.lane];
    const values = direction === 'forward' ? change.after : change.before;
    for (let i = 0; i < change.indices.length; i++) lane[change.indices[i] as number] = values[i] as number;
  }
  if (patch.patternNames !== undefined) {
    lanes.patternNames = direction === 'forward' ? patch.patternNames.after : patch.patternNames.before;
  }
  if (patch.transitionTypes !== undefined) {
    lanes.transitionTypes =
      direction === 'forward' ? patch.transitionTypes.after : patch.transitionTypes.before;
  }
  if (patch.continentTable !== undefined) {
    lanes.continentTable = direction === 'forward' ? patch.continentTable.after : patch.continentTable.before;
  }
}

/** The cells a patch touches, node entries counted by the cell that holds their row and column. */
export function patchRegion(patch: TerrainPatch, width: number): CellRegion | null {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const change of patch.changes) {
    const span = PATCH_LANES[change.lane].nodes ? width * 2 : width;
    const scale = PATCH_LANES[change.lane].nodes ? 2 : 1;
    for (const index of change.indices) {
      const x = Math.floor((index % span) / scale);
      const y = Math.floor(Math.floor(index / span) / scale);
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x + 1 > x1) x1 = x + 1;
      if (y + 1 > y1) y1 = y + 1;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Collects the first value and the last value of every entry written during one edit. */
export class PatchRecorder {
  private readonly lanes = new Map<PatchLane, Map<number, { before: number; after: number }>>();
  private names: { before: readonly string[]; after: readonly string[] } | undefined;
  private types: { before: readonly string[]; after: readonly string[] } | undefined;
  private table: { before: readonly ContinentRecord[]; after: readonly ContinentRecord[] } | undefined;

  /** Writes `value` into `lanes` and remembers what it replaced. */
  write(lanes: TerrainLanes, lane: PatchLane, index: number, value: number): void {
    const target = lanes[lane];
    const current = target[index] as number;
    if (current === value) return;
    let entries = this.lanes.get(lane);
    if (entries === undefined) {
      entries = new Map();
      this.lanes.set(lane, entries);
    }
    const entry = entries.get(index);
    if (entry === undefined) entries.set(index, { before: current, after: value });
    else entry.after = value;
    target[index] = value;
  }

  replacePatternNames(lanes: TerrainLanes, names: readonly string[]): void {
    this.names = { before: this.names?.before ?? lanes.patternNames, after: names };
    lanes.patternNames = names;
  }

  replaceTransitionTypes(lanes: TerrainLanes, types: readonly string[]): void {
    this.types = { before: this.types?.before ?? lanes.transitionTypes, after: types };
    lanes.transitionTypes = types;
  }

  replaceContinentTable(lanes: TerrainLanes, table: readonly ContinentRecord[]): void {
    this.table = { before: this.table?.before ?? lanes.continentTable, after: table };
    lanes.continentTable = table;
  }

  /** The patch of everything written, or null when every entry ended as it began. */
  finish(): TerrainPatch | null {
    const changes: LaneChange[] = [];
    for (const [lane, entries] of this.lanes) {
      const kept = [...entries]
        .filter(([, entry]) => entry.before !== entry.after)
        .sort((a, b) => a[0] - b[0]);
      if (kept.length === 0) continue;
      changes.push({
        lane,
        indices: Uint32Array.from(kept, ([index]) => index),
        before: Uint16Array.from(kept, ([, entry]) => entry.before),
        after: Uint16Array.from(kept, ([, entry]) => entry.after),
      });
    }
    if (
      changes.length === 0 &&
      this.names === undefined &&
      this.types === undefined &&
      this.table === undefined
    ) {
      return null;
    }
    return {
      changes,
      ...(this.names === undefined ? {} : { patternNames: this.names }),
      ...(this.types === undefined ? {} : { transitionTypes: this.types }),
      ...(this.table === undefined ? {} : { continentTable: this.table }),
    };
  }
}
