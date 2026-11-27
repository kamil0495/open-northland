import { type MapSource, readSourceFile } from '@open-northland/map-editor';

/** The files the drawn world is built from: terrain and landscape objects, and the placed entities. */
const WORLD_FILES: readonly (readonly string[])[] = [
  ['map.dat'],
  ['map.cif'],
  ['staticobjects.inc'],
  ['player.inc'],
];

/** Each world file's bytes, undefined where the folder has none; an unedited file is the same array. */
export function worldFilesOf(source: MapSource): readonly (Uint8Array | undefined)[] {
  return WORLD_FILES.map((path) => readSourceFile(source, path));
}

/** True when an edit left every file the drawn world is built from as it was. */
export function sameWorldFiles(
  a: readonly (Uint8Array | undefined)[],
  b: readonly (Uint8Array | undefined)[],
): boolean {
  return a.length === b.length && a.every((file, i) => file === b[i]);
}
