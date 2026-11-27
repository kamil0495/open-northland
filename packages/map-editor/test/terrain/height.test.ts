import { describe, expect, it } from 'vitest';
import { deriveBrightness } from '../../src/terrain/derive/brightness.js';
import { TerrainDocument } from '../../src/terrain/document.js';
import type { TerrainLanes } from '../../src/terrain/lanes.js';
import { brushWeight, HeightStroke } from '../../src/terrain/tools/height.js';

const SIZE = 16;

function lanes(): TerrainLanes {
  const cells = SIZE * SIZE;
  const nodes = cells * 4;
  const logic = new Uint8Array(cells).fill(2);
  const heights = new Uint8Array(cells).fill(100);
  const grid = { width: SIZE, height: SIZE, heights, logicA: logic, logicB: logic };
  return {
    width: SIZE,
    height: SIZE,
    heights,
    brightness: deriveBrightness(grid),
    patternNames: [],
    transitionTypes: [],
    transitionsA1: new Uint8Array(cells).fill(255),
    transitionsB1: new Uint8Array(cells).fill(255),
    transitionsA2: new Uint8Array(cells).fill(255),
    transitionsB2: new Uint8Array(cells).fill(255),
    patternsA: new Uint16Array(cells),
    patternsB: new Uint16Array(cells),
    logicA: logic,
    logicB: logic,
    continents: new Uint8Array(nodes),
    continentTable: [],
    walkEdges: new Uint8Array(nodes),
    roughness: new Uint8Array(nodes),
    moveableSize: new Uint8Array(nodes),
    walkBlocked: new Uint8Array(nodes),
    buildBlocked: new Uint8Array(nodes),
    roads: new Uint8Array(nodes),
  };
}

describe('brushWeight', () => {
  it('is full at the centre and gone at the edge, for both shapes', () => {
    for (const shape of ['circle', 'square'] as const) {
      expect(brushWeight(shape, 4, 0, 0)).toBe(1);
      expect(brushWeight(shape, 4, 4.5, 0)).toBe(0);
      expect(brushWeight(shape, 4, 0, 4.5)).toBe(0);
    }
  });

  it('falls off smoothly inside a circle', () => {
    const near = brushWeight('circle', 4, 1, 0);
    const far = brushWeight('circle', 4, 3, 0);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
  });
});

describe('HeightStroke', () => {
  it('raises the heights under the brush, keeps the sum of small steps and re-bakes brightness', () => {
    const document = TerrainDocument.fromLanes(lanes());
    const centre = 8 * SIZE + 8;
    document.begin();
    const stroke = new HeightStroke(document, {
      tool: 'raise',
      shape: 'circle',
      radius: 3,
      strength: 5,
      target: 0,
    });
    for (let i = 0; i < 10; i++) stroke.apply(8, 8, 0.02);
    const patch = document.commit();
    expect(patch).not.toBeNull();
    // 10 steps of 0.02 s at 60 units per second add 12, though each step alone is 1.2.
    expect(document.lanes.heights[centre]).toBe(112);
    expect(document.lanes.heights[0]).toBe(100);
    expect(document.lanes.brightness).toEqual(
      deriveBrightness({ ...document.lanes, logicA: document.lanes.logicA, logicB: document.lanes.logicB }),
    );
  });

  it('is undone and redone by rolling the document through its patch list', () => {
    const document = TerrainDocument.fromLanes(lanes());
    const before = [...document.lanes.heights];
    document.begin();
    new HeightStroke(document, { tool: 'set', shape: 'square', radius: 2, strength: 10, target: 200 }).apply(
      4,
      4,
      5,
    );
    const patch = document.commit();
    if (patch === null) throw new Error('the stroke changed nothing');
    const after = [...document.lanes.heights];
    expect(after).not.toEqual(before);

    const regions: number[] = [];
    document.onChange((region) => regions.push(region.x1 - region.x0));
    document.seek([]);
    expect([...document.lanes.heights]).toEqual(before);
    document.seek([patch]);
    expect([...document.lanes.heights]).toEqual(after);
    expect(regions.length).toBe(2);
  });

  it('smooths a spike toward its surroundings and clamps at the height range', () => {
    const document = TerrainDocument.fromLanes(lanes());
    document.begin();
    document.setHeight(8, 8, 250);
    document.flush();
    new HeightStroke(document, { tool: 'smooth', shape: 'circle', radius: 2, strength: 10, target: 0 }).apply(
      8,
      8,
      1,
    );
    expect(document.lanes.heights[8 * SIZE + 8]).toBeLessThan(250);
    document.setHeight(1, 1, 999);
    expect(document.lanes.heights[SIZE + 1]).toBe(255);
    document.cancel();
    expect(document.lanes.heights[SIZE + 1]).toBe(100);
    expect(document.lanes.heights[8 * SIZE + 8]).toBe(100);
  });
});
