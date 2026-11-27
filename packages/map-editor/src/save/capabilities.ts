import { MAP_ADDITIONS_FILE } from '@open-northland/data';
import { type MapSource, readSourceFile } from '../source/source.js';
import type { SaveFormat } from './export.js';

/** What `opennorthland.json` holds that a format other than `opennorthland` would drop. */
export type LostFeature = 'mode' | 'roomDefaults' | 'objects' | 'unreadable' | `module:${string}`;

function present(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

/**
 * The additions `source` carries that saving as `format` would lose. A file that is not valid JSON
 * is reported as `unreadable`, since nothing says what it held.
 */
export function lostInFormat(source: MapSource, format: SaveFormat): readonly LostFeature[] {
  if (format === 'opennorthland') return [];
  const bytes = readSourceFile(source, [MAP_ADDITIONS_FILE]);
  if (bytes === undefined) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return ['unreadable'];
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return ['unreadable'];
  const additions = parsed as Record<string, unknown>;
  const lost: LostFeature[] = [];
  if (present(additions.mode)) lost.push('mode');
  if (present(additions.roomDefaults)) lost.push('roomDefaults');
  if (present(additions.objects)) lost.push('objects');
  const modules = additions.modules;
  if (typeof modules === 'object' && modules !== null) {
    for (const [name, value] of Object.entries(modules)) if (present(value)) lost.push(`module:${name}`);
  }
  return lost;
}
