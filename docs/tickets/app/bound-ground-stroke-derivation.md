# Bound the end-of-stroke ground derivation to the stroke

**Area:** app · **Priority:** P3

Ending a ground stroke that changes any logic type calls `deriveTerrain` over the whole map in
`GroundEdit.finish` (`packages/map-editor/src/terrain/ground-edit.ts`). On the largest corpus map
(`WIELKA KOLONIZACJA III_1.0`, 450 x 550 cells, 990k nodes) the commit takes about 1.1 s in Node
whatever the brush size (radius 3, 10 and 24 measured alike), and it blocks the editor's main thread
once per stroke. A stroke that keeps every logic type skips the pass and commits in under 2 ms.

## Scope

- Make the walk-edge, roughness and moveable-size lanes follow the changed region only: they are
  local functions of the logic types around a node.
- Re-label continents only for the runs the stroke touched (flood fill from the painted nodes and
  their neighbours), keeping ids as `deriveContinents` does with `previous`.
- Keep the result byte-identical to a full derivation of the same lanes.

## Verify

- The ground case of `packages/app/test/real-content/maps/terrain-edit.test.ts` still equals a full
  `deriveTerrain` on four maps, and gains one stroke that splits and one that merges a continent.
- Commit time of a radius 10 water stroke on `WIELKA KOLONIZACJA III_1.0` drops from about 1.1 s to
  a time that scales with the stroke, measured with the same scenario.
