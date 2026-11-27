import { describe, expect, it } from 'vitest';
import { triangleCorners, trianglesAround } from '../../src/terrain/triangles.js';

describe('trianglesAround', () => {
  it.each([8, 9])('finds the six distinct triangles that share the vertex on row %i', (row) => {
    const triangles = trianglesAround(5, row);
    expect(triangles).toHaveLength(6);
    expect(new Set(triangles.map((t) => `${t.x},${t.y},${t.kind}`)).size).toBe(6);
    for (const triangle of triangles) {
      const corners = triangleCorners(triangle.x, triangle.y, triangle.kind);
      expect(corners).toContainEqual({ x: 5, y: row });
    }
  });

  it('lists a triangle’s own cell as its last corner and the south-east vertex first', () => {
    for (const kind of ['a', 'b'] as const) {
      const corners = triangleCorners(4, 6, kind);
      expect(corners[2]).toEqual({ x: 4, y: 6 });
      expect(corners[0]?.y).toBe(7);
    }
  });
});
