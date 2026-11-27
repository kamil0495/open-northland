import type { TerrainMapFile } from '@open-northland/data';
import type { EntitySnapshot, WorldSnapshot } from '@open-northland/sim';

/** The kinds of placed object the preview can leave out. */
export interface LayerVisibility {
  /** Trees, stones, ore and the other landscape objects of `map.dat`. */
  readonly landscape: boolean;
  /** Buildings and signposts. */
  readonly buildings: boolean;
  readonly people: boolean;
  readonly animalsAndVehicles: boolean;
}

export const ALL_LAYERS: LayerVisibility = {
  landscape: true,
  buildings: true,
  people: true,
  animalsAndVehicles: true,
};

export type LayerCounts = Readonly<Record<keyof LayerVisibility, number>>;

export function countLayers(terrain: TerrainMapFile): LayerCounts {
  const entities = terrain.entities;
  return {
    landscape: (terrain.objects?.placements.length ?? 0) / 3,
    buildings: (entities?.buildings.length ?? 0) + (entities?.guides.length ?? 0),
    people: entities?.humans.length ?? 0,
    animalsAndVehicles: (entities?.animals.length ?? 0) + (entities?.vehicles.length ?? 0),
  };
}

/**
 * Which layer a snapshot entity draws in, by its marker components, or null when it belongs to none and
 * always draws. A creature is a `Settler` that also keeps a wild range or livestock; named approximation
 * of the sim's own wildlife test, which no snapshot reader exposes.
 */
export function layerOf(components: EntitySnapshot['components']): keyof LayerVisibility | null {
  if ('Vehicle' in components) return 'animalsAndVehicles';
  if ('Building' in components || 'Signpost' in components) return 'buildings';
  if ('WildHabitat' in components || 'Livestock' in components) return 'animalsAndVehicles';
  if ('Settler' in components) return 'people';
  if (
    'Resource' in components ||
    'BerryBush' in components ||
    'Chest' in components ||
    'OpenedChest' in components ||
    'Stump' in components ||
    'Palisade' in components ||
    'GroundDrop' in components
  ) {
    return 'landscape';
  }
  return null;
}

/** `snapshot` without the entities of the hidden layers; the same object when nothing is hidden. */
export function snapshotWithLayers(snapshot: WorldSnapshot, layers: LayerVisibility): WorldSnapshot {
  if (layers.landscape && layers.buildings && layers.people && layers.animalsAndVehicles) return snapshot;
  return {
    ...snapshot,
    entities: snapshot.entities.filter((entity) => {
      const layer = layerOf(entity.components);
      return layer === null || layers[layer];
    }),
  };
}
