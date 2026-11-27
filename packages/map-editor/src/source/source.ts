import {
  findMapFolders,
  MAP_DAT_FILE,
  type MapFolder,
  type MapTree,
  mapFolderOf,
} from '@open-northland/map-import';
import type { TerrainPatch } from '../terrain/patch.js';

export type MapEditFailure = 'no-map' | 'several-maps' | 'packed-file' | 'unencodable' | 'invalid-value';

/** An edit or an open the editor refuses; `kind` is what a caller branches on. */
export class MapEditError extends Error {
  constructor(
    readonly kind: MapEditFailure,
    message: string,
  ) {
    super(message);
    this.name = 'MapEditError';
  }
}

/** One map folder of a tree: the document an editing session changes. */
export interface MapSource {
  readonly tree: MapTree;
  /** The folder's lower-cased key in `tree`, `''` for a map at the root. */
  readonly folder: string;
  /**
   * Terrain edits made since the folder was read, in order. The folder's map.dat stays as it was read;
   * materialiseSource writes the edits into it.
   */
  readonly terrain?: readonly TerrainPatch[];
}

/** The only map folder of `tree`; a tree holding none or several is refused. */
export function openMapSource(tree: MapTree): MapSource {
  const folders = findMapFolders(tree);
  const [folder] = folders;
  if (folder === undefined) throw new MapEditError('no-map', `no folder holds a ${MAP_DAT_FILE}`);
  if (folders.length > 1) {
    throw new MapEditError('several-maps', `${folders.length} map folders: open one map at a time`);
  }
  return { tree, folder };
}

function keyOf(source: MapSource, segments: readonly string[]): string {
  const prefix = source.folder === '' ? '' : `${source.folder}/`;
  return `${prefix}${segments.join('/')}`.toLowerCase();
}

/** The file at `segments` under the map folder, matched case-insensitively. */
export function readSourceFile(source: MapSource, segments: readonly string[]): Uint8Array | undefined {
  return source.tree.files.get(keyOf(source, segments));
}

/** `source` with the file at `segments` replaced or added; a new file takes the folder's spelling. */
export function writeSourceFile(
  source: MapSource,
  segments: readonly string[],
  bytes: Uint8Array,
): MapSource {
  const key = keyOf(source, segments);
  const files = new Map(source.tree.files).set(key, bytes);
  const names = new Map(source.tree.names);
  if (!names.has(key)) {
    const dat = source.tree.names.get(keyOf(source, [MAP_DAT_FILE])) ?? '';
    names.set(key, `${dat.slice(0, dat.length - MAP_DAT_FILE.length)}${segments.join('/')}`);
  }
  return { ...source, tree: { files, names } };
}

/** The folder as `map-import` reads it, reporting recoverable problems to `onWarning`. */
export function sourceFolder(source: MapSource, onWarning: (message: string) => void = () => {}): MapFolder {
  return mapFolderOf(source.tree, source.folder, 'map', onWarning);
}
