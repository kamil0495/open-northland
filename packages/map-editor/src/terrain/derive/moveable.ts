import { hexEdgeNeighbourX, hexEdgeNeighbourY } from '@open-northland/data';

/** `lmms` is capped here: the largest unit class the game knows. */
export const MOVEABLE_SIZE_MAX = 7;
const ALL_EDGES = 0b111111;
const HEX_NEIGHBOURS = 6;

/**
 * `lmms`: the lattice distance of each node from the nearest obstacle, capped at
 * {@link MOVEABLE_SIZE_MAX}. A node is an obstacle when a landscape object blocks it for walking or
 * building, or when one of its six edges is closed in `walkEdges`.
 *
 * Fitted to the owned corpus: 6 of 122 maps replay exactly and the rest differ on 1.6% of nodes on
 * average, mostly where `lmwb` and `lmbb` are themselves stale. The original's rule is not known.
 */
export function deriveMoveableSize(
  nodeWidth: number,
  walkEdges: Uint8Array,
  walkBlocked: Uint8Array,
  buildBlocked: Uint8Array,
): Uint8Array {
  const nodeHeight = walkEdges.length / nodeWidth;
  const out = new Uint8Array(walkEdges.length).fill(MOVEABLE_SIZE_MAX);
  const queue = new Int32Array(walkEdges.length);
  let head = 0;
  let tail = 0;
  for (let node = 0; node < walkEdges.length; node++) {
    if (walkBlocked[node] !== 0 || buildBlocked[node] !== 0 || walkEdges[node] !== ALL_EDGES) {
      out[node] = 0;
      queue[tail++] = node;
    }
  }
  while (head < tail) {
    const at = queue[head++] as number;
    const distance = out[at] as number;
    if (distance + 1 >= MOVEABLE_SIZE_MAX) continue;
    const hx = at % nodeWidth;
    const hy = (at - hx) / nodeWidth;
    for (let edge = 0; edge < HEX_NEIGHBOURS; edge++) {
      const x = hexEdgeNeighbourX(hx, hy, edge);
      const y = hexEdgeNeighbourY(hy, edge);
      if (x < 0 || y < 0 || x >= nodeWidth || y >= nodeHeight) continue;
      const next = y * nodeWidth + x;
      if ((out[next] as number) <= distance + 1) continue;
      out[next] = distance + 1;
      queue[tail++] = next;
    }
  }
  return out;
}
