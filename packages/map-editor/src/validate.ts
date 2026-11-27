import { type ConvertedMap, convertMapFolder, MapImportError } from '@open-northland/map-import';
import type { MapSource } from './source/source.js';
import { materialiseSource } from './terrain/materialise.js';

export interface MapProblem {
  /** An `error` is a map the game would refuse; a `warning` is a file it goes without. */
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface MapValidation {
  /** What the game loads from this map; absent when the map does not convert. */
  readonly map?: ConvertedMap;
  readonly problems: readonly MapProblem[];
}

/**
 * Converts the map as an import would. Every problem is the importer's own: a map is valid when it
 * converts, and a warning names a file it could not read.
 */
export async function validateMapSource(source: MapSource): Promise<MapValidation> {
  const problems: MapProblem[] = [];
  try {
    const { tree, folder } = materialiseSource(source);
    const map = await convertMapFolder(tree, folder, {
      provenance: 'user',
      onWarning: (message) => problems.push({ severity: 'warning', message }),
    });
    return { map, problems };
  } catch (err) {
    if (!(err instanceof MapImportError)) throw err;
    return { problems: [...problems, { severity: 'error', message: err.message }] };
  }
}
