import type { ContentSet, MapScript, TerrainMapFile } from '@open-northland/data';
import { makeElevationField, type TerrainTextureSet, type WorldRenderer } from '@open-northland/render';
import { FOG_MODE, halfCellMapFromCells, type WorldSnapshot } from '@open-northland/sim';
import type { Application } from 'pixi.js';
import { loadAmbientCreatures } from '../../../content/animal-gfx/index.js';
import { authoredBuildingSheet } from '../../../content/building-gfx/authored.js';
import { buildingFootprints } from '../../../content/ir/joins.js';
import type { ContentIr } from '../../../content/ir/rows.js';
import { loadGroundWaves } from '../../../content/map/ground-waves.js';
import { loadMapObjects } from '../../../content/object-gfx/objects.js';
import { resolveSpriteSheet } from '../../../content/sprite-sheet/index.js';
import { resolveAuthoredPlacements } from '../../../game/world/authored-placements.js';
import { runBareMap, terrainSceneFor } from '../../../game/world/index.js';
import { worldTribes } from '../../../game/world-tribes.js';
import { bindStaticLayer } from '../../../view/map-objects/static-layer.js';
import { createWorldRenderer } from '../../../view/runtime/world-bootstrap.js';
import { buildMapWorld } from '../../map/world.js';
import { type LayerVisibility, snapshotWithLayers } from './layers.js';

/** The installed game content a map's objects draw from; absent on a checkout without `content/`. */
export interface EditorArt {
  readonly ir: ContentIr;
  readonly content: ContentSet;
  readonly terrain: TerrainTextureSet;
}

/** What the preview draws: the converted terrain and the script that places buildings and settlers. */
export interface MapDocuments {
  readonly terrain: TerrainMapFile;
  readonly script: MapScript | undefined;
}

/** A map drawn on its own renderer: dropped and rebuilt whenever the map's objects change. */
export interface MapScene {
  readonly renderer: WorldRenderer;
  /** The world as the layers show it now. */
  readonly snapshot: WorldSnapshot;
  /** Hides or shows the kinds of object without rebuilding anything. */
  setLayers(layers: LayerVisibility): void;
  dispose(): void;
}

function sceneOf(renderer: WorldRenderer, full: WorldSnapshot): MapScene {
  let shown = full;
  return {
    renderer,
    get snapshot() {
      return shown;
    },
    setLayers(layers) {
      renderer.setMapObjectsHidden(!layers.landscape);
      shown = snapshotWithLayers(full, layers);
    },
    dispose: () => renderer.dispose(),
  };
}

/**
 * Draws `documents` as the game's map entry would on its first frame: the terrain, the placed landscape
 * objects, and the buildings, settlers, animals and vehicles of the script, standing unplayed with no fog.
 * Without `art` only the ground draws, from flat colours.
 */
export async function buildMapScene(
  app: Application,
  params: URLSearchParams,
  documents: MapDocuments,
  art: EditorArt | null,
): Promise<MapScene> {
  const { terrain, script } = documents;
  const grid = terrainSceneFor(terrain);
  if (art === null) {
    const renderer = await createWorldRenderer(app, params, undefined);
    renderer.setTerrain(grid, undefined);
    const snapshot = runBareMap(0, halfCellMapFromCells(terrain)).snapshot();
    return sceneOf(renderer, snapshot);
  }

  const { ir, content } = art;
  const world = buildMapWorld({
    seed: 0,
    map: terrain,
    ir,
    content: { footprints: buildingFootprints(ir), content },
    machineSeats: [],
    assistantSeats: [],
    playerRoster: script?.players ?? [],
    specialItems: [],
    missions: false,
    fog: FOG_MODE.OFF,
    progression: null,
    needs: null,
    alliedVision: null,
    peace: null,
    storageCapacity: null,
    basicYield: null,
    oreYield: null,
    papers: null,
  });
  const snapshot = world.sim.snapshot();
  const tribes = worldTribes(
    script === undefined ? null : { players: script.players, missions: script.missions, ai: script.ai },
    terrain.entities,
    ir,
  );
  let sheet = await resolveSpriteSheet(content.goods, tribes, []);
  if (terrain.entities !== undefined) {
    const { placements } = resolveAuthoredPlacements(terrain.entities, ir, {
      width: terrain.width * 2,
      height: terrain.height * 2,
    });
    sheet = authoredBuildingSheet(sheet, placements, snapshot, ir).sheet;
  }
  const renderer = await createWorldRenderer(app, params, sheet);
  renderer.setTerrain(grid, art.terrain);
  if (terrain.objects !== undefined) {
    const elevation = makeElevationField(terrain.elevation, terrain.width, terrain.height);
    const objects = await loadMapObjects(terrain.objects, ir, elevation, renderer.brightnessField());
    renderer.setMapObjects(objects.sprites);
    bindStaticLayer(
      renderer,
      { placements: terrain.objects.placements, byPlacement: objects.byPlacement },
      {
        kind: 'fresh',
        placementByEntity: world.harvestablePlacements,
        pooledPlacements: world.pooledPlacements,
      },
      world.sim.content,
      () => snapshot,
      2 * terrain.width,
      renderer.fogSight,
    );
    if (terrain.entities !== undefined) {
      renderer.addMapObjects(await loadAmbientCreatures(terrain.entities.animals, ir, elevation));
    }
    renderer.setGroundWaves((await loadGroundWaves(terrain.objects, ir, elevation)).waves);
  }
  return sceneOf(renderer, snapshot);
}
