import type { ContentSet, MapScript, TerrainMapFile } from '@open-northland/data';
import type { MapValidation } from '@open-northland/map-editor';
import {
  makeElevationField,
  type SceneTerrain,
  type ShadingRegion,
  type TerrainTextureSet,
  type WorldRenderer,
} from '@open-northland/render';
import { halfCellMapFromCells, type WorldSnapshot } from '@open-northland/sim';
import type { Application } from 'pixi.js';
import { loadAmbientCreatures } from '../../../content/animal-gfx/index.js';
import { authoredBuildingSheet } from '../../../content/building-gfx/authored.js';
import type { ContentIr } from '../../../content/ir/rows.js';
import { loadGroundWaves } from '../../../content/map/ground-waves.js';
import { loadMapObjects } from '../../../content/object-gfx/objects.js';
import { resolveSpriteSheet } from '../../../content/sprite-sheet/index.js';
import { resolveAuthoredPlacements } from '../../../game/world/authored-placements.js';
import { runBareMap, terrainSceneFor } from '../../../game/world/index.js';
import { worldTribes } from '../../../game/world-tribes.js';
import { bindStaticLayer } from '../../../view/map-objects/static-layer.js';
import { createWorldRenderer } from '../../../view/runtime/world-bootstrap.js';
import type { BuiltWorld } from '../build/protocol.js';
import { nextPaint } from '../busy.js';
import { ALL_LAYERS, type LayerVisibility, snapshotWithLayers } from './layers.js';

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
  /** The verdict these documents came from, which names the map the build worker holds. */
  readonly validation: MapValidation;
}

/** A map drawn on its own renderer: dropped and rebuilt whenever the map's objects change. */
export interface MapScene {
  readonly renderer: WorldRenderer;
  /** The world as the layers show it now. */
  readonly snapshot: WorldSnapshot;
  /** Hides or shows the kinds of object without rebuilding anything. */
  setLayers(layers: LayerVisibility): void;
  /**
   * Redraws the ground inside `region` (cells) after the elevation and brightness lanes of the terrain it was
   * built from changed in place, and with `ground` its patterns and transitions too. Placed objects keep the
   * height they were lifted to until the scene is rebuilt.
   */
  refreshTerrain(region: ShadingRegion, ground: boolean): void;
  /**
   * Adds the landscape and the animals after the ground has shown, a step at a time with the page
   * painting between. Stops as soon as `superseded` answers true.
   */
  fill(superseded: () => boolean): Promise<void>;
  dispose(): void;
}

/** Adds what follows the ground; calls `landscapeBound` once the static layer holds the landscape. */
type Populate = (superseded: () => boolean, landscapeBound: () => void) => Promise<void>;

function sceneOf(
  renderer: WorldRenderer,
  full: WorldSnapshot,
  grid: SceneTerrain,
  populate?: Populate,
): MapScene {
  let layers = ALL_LAYERS;
  // Until the static layer draws the landscape, its harvestables would each draw as a pooled sprite.
  let landscapeBound = populate === undefined;
  let shown = full;
  const reshow = (): void => {
    shown = snapshotWithLayers(full, landscapeBound ? layers : { ...layers, landscape: false });
  };
  reshow();
  return {
    renderer,
    get snapshot() {
      return shown;
    },
    setLayers(next) {
      layers = next;
      renderer.setMapObjectsHidden(!next.landscape);
      reshow();
    },
    refreshTerrain: (region, ground) => renderer.refreshTerrain(grid, region, ground),
    fill: (superseded) =>
      populate?.(superseded, () => {
        landscapeBound = true;
        reshow();
      }) ?? Promise.resolve(),
    dispose: () => renderer.dispose(),
  };
}

/**
 * Draws `documents` as the game's map entry would on its first frame: the terrain, and the buildings,
 * settlers and vehicles of the script standing unplayed with no fog. The landscape and the animals
 * follow in {@link MapScene.fill}. Without `art` only the ground draws, from flat colours.
 *
 * `buildWorld` answers the unplayed world; its build runs away from this thread while the sprite sheet
 * loads here.
 */
export async function buildMapScene(
  app: Application,
  params: URLSearchParams,
  documents: MapDocuments,
  art: EditorArt | null,
  buildWorld: () => Promise<BuiltWorld>,
): Promise<MapScene> {
  const { terrain, script } = documents;
  const grid = terrainSceneFor(terrain);
  if (art === null) {
    const renderer = await createWorldRenderer(app, params, undefined);
    renderer.setTerrain(grid, undefined);
    return sceneOf(renderer, runBareMap(0, halfCellMapFromCells(terrain)).snapshot(), grid);
  }

  const { ir, content } = art;
  const tribes = worldTribes(
    script === undefined ? null : { players: script.players, missions: script.missions, ai: script.ai },
    terrain.entities,
    ir,
  );
  const [world, baseSheet] = await Promise.all([buildWorld(), resolveSpriteSheet(content.goods, tribes, [])]);
  const { snapshot } = world;
  let sheet = baseSheet;
  if (terrain.entities !== undefined) {
    const { placements } = resolveAuthoredPlacements(terrain.entities, ir, {
      width: terrain.width * 2,
      height: terrain.height * 2,
    });
    sheet = authoredBuildingSheet(sheet, placements, snapshot, ir).sheet;
  }
  const renderer = await createWorldRenderer(app, params, sheet);
  renderer.setTerrain(grid, art.terrain);

  const populate: Populate = async (superseded, landscapeBound) => {
    const { objects: placed, entities } = terrain;
    if (placed === undefined) {
      landscapeBound();
      return;
    }
    await nextPaint();
    if (superseded()) return;
    const elevation = makeElevationField(terrain.elevation, terrain.width, terrain.height);
    const objects = await loadMapObjects(placed, ir, elevation, renderer.brightnessField());
    if (superseded()) return;
    renderer.setMapObjects(objects.sprites);
    bindStaticLayer(
      renderer,
      { placements: placed.placements, byPlacement: objects.byPlacement },
      {
        kind: 'fresh',
        placementByEntity: world.harvestablePlacements,
        pooledPlacements: world.pooledPlacements,
      },
      content,
      () => snapshot,
      2 * terrain.width,
      renderer.fogSight,
    );
    landscapeBound();
    await nextPaint();
    if (superseded()) return;
    const creatures =
      entities === undefined ? [] : await loadAmbientCreatures(entities.animals, ir, elevation);
    if (superseded()) return;
    renderer.addMapObjects(creatures);
    const waves = (await loadGroundWaves(placed, ir, elevation)).waves;
    if (superseded()) return;
    renderer.setGroundWaves(waves);
  };
  return sceneOf(renderer, snapshot, grid, populate);
}
