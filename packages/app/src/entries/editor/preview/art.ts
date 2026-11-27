import { StaleContentError } from '@open-northland/data';
import { loadIr } from '../../../content/ir/load.js';
import { loadRealTerrain, MissingTerrainError } from '../../../content/map/terrain.js';
import { loadLocalizedRealContent } from '../../../view/runtime/world-bootstrap.js';
import type { EditorArt } from './map-scene.js';

/** The installed content, or null when `content/` is missing or built by another version. */
export async function loadEditorArt(params: URLSearchParams): Promise<EditorArt | null> {
  try {
    const [ir, real] = await Promise.all([loadIr(), loadLocalizedRealContent(params)]);
    if (ir === null || real === null) return null;
    return { ir, content: real.content, terrain: await loadRealTerrain(ir) };
  } catch (err) {
    if (err instanceof MissingTerrainError || err instanceof StaleContentError) return null;
    throw err;
  }
}
