import { MAP_ADDITIONS_FILE, MAP_ADDITIONS_VERSION } from '@open-northland/data';
import { C2M_ROOT, encodeC2m } from '@open-northland/formats/c2m';
import type { MapSource } from '../source/source.js';
import { materialiseSource } from '../terrain/materialise.js';

/** What a map is written as: the original layout in a folder, with or without the additions file, or
 *  the `.c2m` container the game's own map exporter produces. */
export type SaveFormat = 'folder' | 'opennorthland' | 'c2m';

/** One file of an exported map; `path` is relative to the map folder and `/`-separated. */
export interface ExportedFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export type MapExport =
  | { readonly kind: 'folder'; readonly files: readonly ExportedFile[] }
  | { readonly kind: 'c2m'; readonly bytes: Uint8Array };

/** The marker a map gains when it is saved as `opennorthland` without having additions yet. One
 *  array, so that exporting twice yields the same file and `changedFiles` sees no change. */
const EMPTY_ADDITIONS = new TextEncoder().encode(`${JSON.stringify({ version: MAP_ADDITIONS_VERSION })}\n`);

/** The files of the map folder, spelled as the source spells them, in the tree's order. */
function folderFiles(edited: MapSource): ExportedFile[] {
  const source = materialiseSource(edited);
  const prefix = source.folder === '' ? '' : `${source.folder}/`;
  const files: ExportedFile[] = [];
  for (const [key, bytes] of source.tree.files) {
    if (!key.startsWith(prefix)) continue;
    const spelled = source.tree.names.get(key) ?? key;
    files.push({ path: spelled.slice(prefix.length), bytes });
  }
  return files;
}

const isAdditions = (file: ExportedFile): boolean => file.path.toLowerCase() === MAP_ADDITIONS_FILE;

/** The folder layout a map was read in: a folder holding the additions file is an `opennorthland` one. */
export function folderLayoutOf(source: MapSource): Exclude<SaveFormat, 'c2m'> {
  return folderFiles(source).some(isAdditions) ? 'opennorthland' : 'folder';
}

/** The files `format` stores for `source`: `opennorthland` always holds its additions file, the other
 *  two never do, because the original layout has no place for it. */
export function exportedFiles(source: MapSource, format: SaveFormat): readonly ExportedFile[] {
  const files = folderFiles(source);
  if (format !== 'opennorthland') return files.filter((file) => !isAdditions(file));
  if (files.some(isAdditions)) return files;
  return [...files, { path: MAP_ADDITIONS_FILE, bytes: EMPTY_ADDITIONS }];
}

/** `source` laid out as `format`. A `.c2m` keeps the order of the files and roots them at `currentusermap`. */
export function exportMapSource(source: MapSource, format: SaveFormat): MapExport {
  const files = exportedFiles(source, format);
  if (format !== 'c2m') return { kind: 'folder', files };
  return {
    kind: 'c2m',
    bytes: encodeC2m(
      files.map((file) => ({ name: `${C2M_ROOT}\\${file.path.replace(/\//g, '\\')}`, bytes: file.bytes })),
    ),
  };
}

/**
 * The files of `current` that a folder already holding `saved` (as `format`) lacks or has with other
 * bytes. An unedited file is the same array, so it costs no comparison of its bytes. A file that
 * `current` no longer has is not reported: no edit removes one.
 */
export function changedFiles(
  saved: MapSource,
  current: MapSource,
  format: Exclude<SaveFormat, 'c2m'>,
): readonly ExportedFile[] {
  const before = new Map(exportedFiles(saved, format).map((file) => [file.path.toLowerCase(), file.bytes]));
  return exportedFiles(current, format).filter((file) => before.get(file.path.toLowerCase()) !== file.bytes);
}
