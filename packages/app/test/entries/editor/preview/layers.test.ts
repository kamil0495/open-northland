import type { TerrainMapFile } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { ALL_LAYERS, countLayers, withLayers } from '../../../../src/entries/editor/preview/layers.js';

const at = { hx: 1, hy: 1 };

const terrain = {
  width: 4,
  height: 4,
  objects: { types: ['tree'], placements: [0, 0, 0, 2, 2, 0] },
  entities: {
    buildings: [{ name: 'house', level: 0, player: 0, ...at }],
    guides: [{ player: 0, ...at }],
    humans: [
      { tribe: 'vikings', role: 'builder', player: 0, ...at },
      { tribe: 'vikings', role: 'woman', player: 0, ...at },
    ],
    animals: [{ species: 'hares', player: 20, ...at }],
    vehicles: [{ tribe: 'vikings', type: 'cart', player: 0, ...at }],
    familyLinks: [{ kind: 'marry', woman: at, man: at }],
  },
} as unknown as TerrainMapFile;

describe('countLayers', () => {
  it('counts landscape placements as triples and groups signposts with buildings', () => {
    expect(countLayers(terrain)).toEqual({
      landscape: 2,
      buildings: 2,
      people: 2,
      animalsAndVehicles: 2,
    });
  });

  it('is zero for a map with no objects or entities', () => {
    expect(countLayers({ width: 1, height: 1 } as unknown as TerrainMapFile)).toEqual({
      landscape: 0,
      buildings: 0,
      people: 0,
      animalsAndVehicles: 0,
    });
  });
});

describe('withLayers', () => {
  it('keeps everything when every layer shows', () => {
    expect(withLayers(terrain, ALL_LAYERS)).toEqual(terrain);
  });

  it('drops the hidden kinds, with the family links of hidden settlers, and nothing else', () => {
    const shown = withLayers(terrain, { ...ALL_LAYERS, landscape: false, people: false });

    expect(shown.objects).toBeUndefined();
    expect(shown.entities?.humans).toEqual([]);
    expect(shown.entities?.familyLinks).toEqual([]);
    expect(shown.entities?.buildings).toHaveLength(1);
    expect(shown.entities?.animals).toHaveLength(1);
    expect(shown.width).toBe(4);
  });

  it('hides signposts with buildings and vehicles with animals', () => {
    const shown = withLayers(terrain, { ...ALL_LAYERS, buildings: false, animalsAndVehicles: false });

    expect(shown.entities?.buildings).toEqual([]);
    expect(shown.entities?.guides).toEqual([]);
    expect(shown.entities?.animals).toEqual([]);
    expect(shown.entities?.vehicles).toEqual([]);
    expect(shown.entities?.humans).toHaveLength(2);
  });
});
