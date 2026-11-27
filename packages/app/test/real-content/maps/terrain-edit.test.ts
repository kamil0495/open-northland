import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  GfxPattern,
  GfxPatternTransition,
  GfxPointType,
  TrianglePatternType,
} from '@open-northland/data';
import {
  deriveTerrain,
  groundRulesOf,
  materialiseSource,
  openMapSource,
  readSourceFile,
  readTerrainLanes,
  TerrainDocument,
  transitionRulesOf,
} from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { checkoutRoot } from '../../support/checkout-root.js';
import { corpusAvailable, corpusMapDats } from './corpus.js';

const ir = JSON.parse(readFileSync(resolve(checkoutRoot(), 'content/ir.json'), 'utf8')) as {
  gfxPatterns: GfxPattern[];
  trianglePatternTypes: TrianglePatternType[];
  gfxPointTypes: GfxPointType[];
  gfxPatternTransitions: GfxPatternTransition[];
};
const ground = groundRulesOf(ir.gfxPatterns, ir.trianglePatternTypes);
const rules = {
  ground,
  transitions: transitionRulesOf(ir.gfxPatterns, ir.gfxPointTypes, ir.gfxPatternTransitions),
};

function sourceOf(bytes: Uint8Array) {
  return openMapSource({
    files: new Map([['map.dat', bytes]]),
    names: new Map([['map.dat', 'map.dat']]),
  });
}

describe.skipIf(!corpusAvailable)('terrain edits on the owned corpus', () => {
  it('a height stroke re-bakes brightness as a full derivation would, and survives materialising', () => {
    let checked = 0;
    for (const { name, bytes } of corpusMapDats()) {
      if (checked++ >= 4) break;
      const source = sourceOf(bytes);
      const doc = TerrainDocument.open(source, rules);
      const { width, height } = doc.lanes;
      const centre = [Math.floor(width / 2), Math.floor(height / 2)] as const;

      doc.begin();
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const x = centre[0] + dx;
          const y = centre[1] + dy;
          doc.setHeight(x, y, (doc.lanes.heights[y * width + x] as number) + 40 - Math.abs(dx) * 3);
        }
      }
      const patch = doc.commit();
      expect(patch, name).not.toBeNull();

      const full = deriveTerrain(doc.lanes, ground, undefined).brightness;
      expect(doc.lanes.brightness, name).toEqual(full);

      const edited = { ...source, terrain: [patch as NonNullable<typeof patch>] };
      const saved = readSourceFile(materialiseSource(edited), ['map.dat']) as Uint8Array;
      const reread = readTerrainLanes(saved);
      expect(reread.heights, name).toEqual(doc.lanes.heights);
      expect(reread.brightness, name).toEqual(doc.lanes.brightness);
      expect(reread.patternsA, name).toEqual(doc.lanes.patternsA);
      expect(readSourceFile(materialiseSource(edited), ['map.dat']), name).toBe(saved);

      doc.seek([]);
      const original = readTerrainLanes(bytes);
      expect(doc.lanes.heights, name).toEqual(original.heights);
      expect(doc.lanes.brightness, name).toEqual(original.brightness);
    }
  }, 120000);

  it('a ground stroke stays local, matches a full derivation, and survives materialising and undo', () => {
    const named = (group: string): string => {
      const pattern = ir.gfxPatterns.find((row) => row.editGroups.includes(group));
      if (pattern?.editName === undefined) throw new Error(`no pattern in ${group}`);
      return pattern.editName;
    };
    const water = named('water all');
    const sand = named('sand all');
    let checked = 0;
    for (const { name, bytes } of corpusMapDats()) {
      if (checked++ >= 4) break;
      const source = sourceOf(bytes);
      const doc = TerrainDocument.open(source, rules);
      const original = readTerrainLanes(bytes);
      const { width, height } = doc.lanes;
      const cx = Math.floor(width / 2);
      const cy = Math.floor(height / 2);
      const paint = (pattern: string): void => {
        for (let y = cy - 3; y <= cy + 3; y++)
          for (let x = cx - 3; x <= cx + 3; x++) doc.paintGround(x, y, pattern);
      };

      doc.begin();
      paint(water);
      const first = doc.commit();
      expect(first, name).not.toBeNull();
      doc.begin();
      paint(sand);
      const second = doc.commit();
      expect(second, name).not.toBeNull();

      const far = (lane: Uint8Array, base: Uint8Array): void => {
        for (let y = 0; y < height; y++) {
          if (Math.abs(y - cy) <= 6) continue;
          for (let x = 0; x < width; x++)
            expect(lane[y * width + x], `${name} ${x},${y}`).toBe(base[y * width + x]);
        }
      };
      far(doc.lanes.transitionsA1, original.transitionsA1);
      far(doc.lanes.transitionsB2, original.transitionsB2);
      far(doc.lanes.logicA, original.logicA);

      const full = deriveTerrain(doc.lanes, ground, {
        lane: doc.lanes.continents,
        table: doc.lanes.continentTable,
      });
      expect(doc.lanes.logicA, name).toEqual(full.logicA);
      expect(doc.lanes.logicB, name).toEqual(full.logicB);
      expect(doc.lanes.brightness, name).toEqual(full.brightness);
      expect(doc.lanes.walkEdges, name).toEqual(full.walkEdges);
      expect(doc.lanes.roughness, name).toEqual(full.roughness);
      expect(doc.lanes.moveableSize, name).toEqual(full.moveableSize);

      doc.begin();
      paint(sand);
      expect(doc.commit(), `${name}: painting the same ground again changes nothing`).toBeNull();

      const edited = { ...source, terrain: [first, second] as NonNullable<typeof first>[] };
      const reread = readTerrainLanes(readSourceFile(materialiseSource(edited), ['map.dat']) as Uint8Array);
      for (const lane of [
        'patternsA',
        'patternsB',
        'logicA',
        'transitionsA1',
        'transitionsB1',
        'transitionsA2',
        'transitionsB2',
        'walkEdges',
        'continents',
        'brightness',
      ] as const) {
        expect(reread[lane], `${name} ${lane}`).toEqual(doc.lanes[lane]);
      }
      expect(reread.patternNames, name).toEqual(doc.lanes.patternNames);
      expect(reread.transitionTypes, name).toEqual(doc.lanes.transitionTypes);
      expect(reread.continentTable, name).toEqual(doc.lanes.continentTable);

      doc.seek([]);
      for (const lane of [
        'patternsA',
        'logicA',
        'transitionsA1',
        'transitionsB2',
        'walkEdges',
        'continents',
      ] as const) {
        expect(doc.lanes[lane], `${name} ${lane}`).toEqual(original[lane]);
      }
      expect(doc.lanes.patternNames, name).toEqual(original.patternNames);
      expect(doc.lanes.transitionTypes, name).toEqual(original.transitionTypes);
    }
  }, 300000);
});
