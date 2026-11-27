import { validateMapSource } from '@open-northland/map-editor';
import type { ConvertedMap } from '@open-northland/map-import';
import { FOG_MODE } from '@open-northland/sim';
import { buildingFootprints } from '../../../content/ir/joins.js';
import { buildMapWorld } from '../../map/world.js';
import type { BuildArt, BuildReply, BuildRequest, BuiltWorld } from './protocol.js';

/**
 * The editor's heavy work, away from the page: converts a map folder as the importer would and builds
 * the unplayed world its objects stand in. A world is built from the map the latest validation
 * converted, so a request for an older one is answered as failed.
 */
export function serveBuilds(post: (reply: BuildReply) => void): (request: BuildRequest) => Promise<void> {
  let art: BuildArt | null = null;
  let latest: { readonly id: number; readonly map: ConvertedMap | undefined } | null = null;

  return async (request) => {
    switch (request.kind) {
      case 'init':
        art = request.art;
        return;
      case 'validate': {
        try {
          const validation = await validateMapSource({ tree: request.tree, folder: request.folder });
          latest = { id: request.id, map: validation.map };
          post({ kind: 'validated', id: request.id, validation });
        } catch (err) {
          post({ kind: 'failed', id: request.id, message: messageOf(err) });
        }
        return;
      }
      case 'world': {
        const map = latest?.id === request.id ? latest.map : undefined;
        if (art === null || map === undefined) {
          post({ kind: 'failed', id: request.id, message: 'no world to build for this map' });
          return;
        }
        try {
          post({ kind: 'world', id: request.id, world: buildUnplayedWorld(map, art) });
        } catch (err) {
          post({ kind: 'failed', id: request.id, message: messageOf(err) });
        }
        return;
      }
    }
  };
}

/** The world as the game's map entry stands on its first frame: no fog, no missions, nothing played. */
function buildUnplayedWorld({ terrain, script }: ConvertedMap, { ir, content }: BuildArt): BuiltWorld {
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
  return {
    snapshot: world.sim.snapshot(),
    harvestablePlacements: world.harvestablePlacements,
    pooledPlacements: world.pooledPlacements,
  };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
