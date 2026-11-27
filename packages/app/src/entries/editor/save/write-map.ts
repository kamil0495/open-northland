import {
  changedFiles,
  exportedFiles,
  exportMapSource,
  type MapSource,
  type SaveFormat,
} from '@open-northland/map-editor';
import { acceptsFormat, type SaveDestination } from './origin.js';

/**
 * Writes `source` as `format` to `destination`. `held` is the map the destination already holds as
 * `format`; a folder then receives only the files that differ from it, a `.c2m` is always whole.
 */
export async function writeMap(
  source: MapSource,
  format: SaveFormat,
  destination: SaveDestination,
  held: MapSource | null,
): Promise<void> {
  if (!acceptsFormat(destination, format)) throw new Error(`${destination.name} cannot hold a ${format} map`);
  if (format === 'c2m') {
    const out = exportMapSource(source, 'c2m');
    if (destination.kind === 'archive' && out.kind === 'c2m') await destination.write(out.bytes);
    return;
  }
  if (destination.kind !== 'folder') return;
  const files = held === null ? exportedFiles(source, format) : changedFiles(held, source, format);
  if (files.length > 0) await destination.write(files);
}
