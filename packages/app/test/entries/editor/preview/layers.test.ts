import type { TerrainMapFile } from '@open-northland/data';
import type { WorldSnapshot } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  ALL_LAYERS,
  countLayers,
  layerOf,
  snapshotWithLayers,
} from '../../../../src/entries/editor/preview/layers.js';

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
    familyLinks: [],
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

describe('layerOf', () => {
  it('tells a creature from a settler by its wild range or livestock marker', () => {
    expect(layerOf({ Settler: {}, WildHabitat: {} })).toBe('animalsAndVehicles');
    expect(layerOf({ Settler: {}, Livestock: {} })).toBe('animalsAndVehicles');
    expect(layerOf({ Settler: {} })).toBe('people');
  });

  it('files buildings, signposts, vehicles and harvestable nodes under their layers', () => {
    expect(layerOf({ Building: {} })).toBe('buildings');
    expect(layerOf({ Signpost: {} })).toBe('buildings');
    expect(layerOf({ Vehicle: {} })).toBe('animalsAndVehicles');
    expect(layerOf({ Resource: {} })).toBe('landscape');
    expect(layerOf({ Position: {} })).toBeNull();
  });
});

describe('snapshotWithLayers', () => {
  const entity = (id: number, components: Record<string, unknown>) => ({ id, components });
  const snapshot: WorldSnapshot = {
    tick: 1,
    events: [],
    entities: [
      entity(1, { Building: {} }),
      entity(2, { Settler: {} }),
      entity(3, { Settler: {}, WildHabitat: {} }),
      entity(4, { Resource: {} }),
      entity(5, { Position: {} }),
    ],
  };

  it('returns the snapshot itself when every layer shows', () => {
    expect(snapshotWithLayers(snapshot, ALL_LAYERS)).toBe(snapshot);
  });

  it('drops the entities of hidden layers and keeps the rest, in order', () => {
    const shown = snapshotWithLayers(snapshot, { ...ALL_LAYERS, people: false, landscape: false });

    expect(shown.entities.map((e) => e.id)).toEqual([1, 3, 5]);
    expect(shown.tick).toBe(1);
  });
});
