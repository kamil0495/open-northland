import {
  GROUND_LAND,
  GROUND_VOID,
  GROUND_WATER,
  hexEdgeNeighbourX,
  hexEdgeNeighbourY,
} from '@open-northland/data';
import { MapEditError } from '../../source/source.js';
import type { ContinentRecord } from '../lanes.js';

/** A run of same-ground nodes smaller than this is no continent; its nodes carry id 0. */
export const MIN_CONTINENT_NODES = 20;
/** `lmco` is one byte per node, and id 0 is the void. */
const MAX_CONTINENT_ID = 255;
const HEX_NEIGHBOURS = 6;

export const CONTINENT_VOID = 0;
export const CONTINENT_LAND = 1;
export const CONTINENT_WATER = 2;

export interface Continents {
  readonly lane: Uint8Array;
  readonly table: readonly ContinentRecord[];
}

interface Component {
  readonly first: number;
  readonly size: number;
  readonly kind: number;
}

function continentTypeOf(kind: number): number {
  if (kind === GROUND_LAND) return CONTINENT_LAND;
  return kind === GROUND_WATER ? CONTINENT_WATER : CONTINENT_VOID;
}

/** Splits the lattice into runs of one ground joined by lattice edges; `label` gets each node's run. */
function components(kinds: Uint8Array, nodeWidth: number, label: Int32Array): Component[] {
  const nodeHeight = kinds.length / nodeWidth;
  const found: Component[] = [];
  const queue = new Int32Array(kinds.length);
  label.fill(-1);
  for (let start = 0; start < kinds.length; start++) {
    if (label[start] !== -1) continue;
    const id = found.length;
    const kind = kinds[start] as number;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    label[start] = id;
    while (head < tail) {
      const at = queue[head++] as number;
      const hx = at % nodeWidth;
      const hy = (at - hx) / nodeWidth;
      for (let edge = 0; edge < HEX_NEIGHBOURS; edge++) {
        const x = hexEdgeNeighbourX(hx, hy, edge);
        const y = hexEdgeNeighbourY(hy, edge);
        if (x < 0 || y < 0 || x >= nodeWidth || y >= nodeHeight) continue;
        const next = y * nodeWidth + x;
        if (label[next] !== -1 || kinds[next] !== kind) continue;
        label[next] = id;
        queue[tail++] = next;
      }
    }
    found.push({ first: start, size: tail, kind });
  }
  return found;
}

/**
 * `lmco` and `laco`: each run of land or water of at least {@link MIN_CONTINENT_NODES} nodes is a
 * continent. With `previous`, a run keeps the id of the earlier continent it overlaps most (an
 * author's fish swarms name continents by id); the rest take the next free id. Without it ids follow
 * the row-major first node of each run.
 *
 * Original behavior only in part: the original sizes a continent by the order the author drew in, so
 * a run just over the limit can be a continent there and not here, and sizes in its table can be stale.
 */
export function deriveContinents(kinds: Uint8Array, nodeWidth: number, previous?: Continents): Continents {
  const label = new Int32Array(kinds.length);
  const runs = components(kinds, nodeWidth, label);
  const valid = runs.map((run) => run.kind !== GROUND_VOID && run.size >= MIN_CONTINENT_NODES);

  const idOfRun = new Array<number>(runs.length).fill(CONTINENT_VOID);
  const used = new Set<number>();
  if (previous !== undefined) {
    const overlap = new Map<number, number>();
    for (let node = 0; node < kinds.length; node++) {
      const run = label[node] as number;
      const old = previous.lane[node] as number;
      if (old === CONTINENT_VOID || !valid[run]) continue;
      const key = run * (MAX_CONTINENT_ID + 1) + old;
      overlap.set(key, (overlap.get(key) ?? 0) + 1);
    }
    const ranked = [...overlap].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [key] of ranked) {
      const run = Math.floor(key / (MAX_CONTINENT_ID + 1));
      const old = key % (MAX_CONTINENT_ID + 1);
      const oldType = previous.table[old]?.type;
      if (idOfRun[run] !== CONTINENT_VOID || used.has(old)) continue;
      if (oldType !== continentTypeOf((runs[run] as Component).kind)) continue;
      idOfRun[run] = old;
      used.add(old);
    }
  }
  let next = 1;
  for (let run = 0; run < runs.length; run++) {
    if (!valid[run] || idOfRun[run] !== CONTINENT_VOID) continue;
    while (used.has(next)) next++;
    if (next > MAX_CONTINENT_ID) {
      throw new MapEditError('invalid-value', `the map has more than ${MAX_CONTINENT_ID} continents`);
    }
    idOfRun[run] = next;
    used.add(next);
  }

  const lane = new Uint8Array(kinds.length);
  for (let node = 0; node < kinds.length; node++) lane[node] = idOfRun[label[node] as number] as number;

  const top = used.size === 0 ? 0 : Math.max(...used);
  const table: ContinentRecord[] = [{ type: CONTINENT_VOID, x: 0, y: 0, size: 0 }];
  for (let id = 1; id <= top; id++) table.push({ type: CONTINENT_VOID, x: 0, y: 0, size: 0 });
  runs.forEach((run, index) => {
    const id = idOfRun[index] as number;
    if (id === CONTINENT_VOID) return;
    const x = run.first % nodeWidth;
    table[id] = { type: continentTypeOf(run.kind), x, y: (run.first - x) / nodeWidth, size: run.size };
  });
  // An id no run holds any more keeps its earlier record, emptied, so the ids after it stay put.
  if (previous !== undefined) {
    for (let id = 1; id <= top; id++) {
      const record = table[id];
      const old = previous.table[id];
      if (record !== undefined && record.type === CONTINENT_VOID && old !== undefined) {
        table[id] = { ...old, size: 0 };
      }
    }
  }
  return { lane, table };
}
