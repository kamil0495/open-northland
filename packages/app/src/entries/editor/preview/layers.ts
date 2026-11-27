import type { TerrainMapFile } from '@open-northland/data';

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

/** `terrain` with the hidden layers removed; the map itself is not edited. */
export function withLayers(terrain: TerrainMapFile, layers: LayerVisibility): TerrainMapFile {
  const { entities, objects, ...rest } = terrain;
  return {
    ...rest,
    ...(layers.landscape && objects !== undefined ? { objects } : {}),
    ...(entities === undefined
      ? {}
      : {
          entities: {
            ...entities,
            buildings: layers.buildings ? entities.buildings : [],
            guides: layers.buildings ? entities.guides : [],
            humans: layers.people ? entities.humans : [],
            familyLinks: layers.people ? entities.familyLinks : [],
            animals: layers.animalsAndVehicles ? entities.animals : [],
            vehicles: layers.animalsAndVehicles ? entities.vehicles : [],
          },
        }),
  };
}
