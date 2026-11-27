import { type MapSource, readSourceFile } from '@open-northland/map-editor';

/** The files the drawn world is built from: terrain and landscape objects, and the placed entities. */
const WORLD_FILES: readonly (readonly string[])[] = [
  ['map.dat'],
  ['map.cif'],
  ['staticobjects.inc'],
  ['player.inc'],
];

/**
 * What the drawn world is built from: each world file's bytes (undefined where the folder has none) and
 * the terrain edits not yet written into `map.dat`. An unedited part is the same value as before.
 */
export type WorldInputs = readonly unknown[];

export function worldFilesOf(source: MapSource): WorldInputs {
  return [...WORLD_FILES.map((path) => readSourceFile(source, path)), source.terrain];
}

/** True when an edit left everything the drawn world is built from as it was. */
export function sameWorldFiles(a: WorldInputs, b: WorldInputs): boolean {
  return a.length === b.length && a.every((file, i) => file === b[i]);
}

/** True when `a` and `b` differ in the terrain edits only, which the scene already shows ground-wise. */
export function onlyTerrainEdited(a: WorldInputs, b: WorldInputs): boolean {
  return a.length === b.length && a.every((file, i) => i === a.length - 1 || file === b[i]);
}
