import { TRIANGLE_A_NODES, TRIANGLE_B_NODES } from '@open-northland/data';

/** Which of a cell's two triangles: A points down from the cell's vertex, B lies to its east. */
export type TriangleKind = 'a' | 'b';

export interface Vertex {
  readonly x: number;
  readonly y: number;
}

export interface TriangleRef extends Vertex {
  readonly kind: TriangleKind;
}

/**
 * Terrain vertices are the cells' own half-cell nodes; a triangle's first three nodes are its corners.
 * The transition lanes count them from the south-east corner round to the cell's own: the order the six
 * pair variants of a transition were found to follow (observed on the owned corpus, 6 of 6 variants for
 * both triangles).
 */
const CORNER_NODES: Record<TriangleKind, readonly (readonly [number, number])[]> = {
  a: [1, 2, 0].map((i) => TRIANGLE_A_NODES[i] as readonly [number, number]),
  b: [2, 1, 0].map((i) => TRIANGLE_B_NODES[i] as readonly [number, number]),
};

/** The three vertices (cells) a triangle spans, in {@link CORNER_NODES} order. A corner can lie outside the map. */
export function triangleCorners(x: number, y: number, kind: TriangleKind): readonly Vertex[] {
  const nodeX = 2 * x + (y & 1);
  const nodeY = 2 * y;
  return CORNER_NODES[kind].map(([dx, dy]) => {
    const row = (nodeY + dy) / 2;
    return { x: (nodeX + dx - (row & 1)) / 2, y: row };
  });
}

/** Where the six triangles that meet at a vertex lie, relative to it, for a vertex on an even or odd row. */
function aroundOffsets(parity: number): readonly (readonly [dx: number, dy: number, kind: TriangleKind])[] {
  const origin = { x: 8, y: 8 + parity };
  const found: [number, number, TriangleKind][] = [];
  for (let dy = -1; dy <= 0; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      for (const kind of ['a', 'b'] as const) {
        const corners = triangleCorners(origin.x + dx, origin.y + dy, kind);
        if (corners.some((corner) => corner.x === origin.x && corner.y === origin.y))
          found.push([dx, dy, kind]);
      }
    }
  }
  return found;
}

const AROUND = [aroundOffsets(0), aroundOffsets(1)] as const;

/** The six triangles with a corner at the vertex `(x, y)`; some lie outside the map. */
export function trianglesAround(x: number, y: number): TriangleRef[] {
  return (AROUND[y & 1] ?? []).map(([dx, dy, kind]) => ({ x: x + dx, y: y + dy, kind }));
}
