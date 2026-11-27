import {
  decodeMapDat,
  decodeMapSize,
  encodeStringList,
  findChunk,
  type MapDatChunk,
  packMapLayer,
  packX6elLayer,
  replaceMapDatChunks,
  unpackMapLayer,
  unpackX6elLayer,
} from '@open-northland/formats/mapdat/index';
import { MAP_DAT_FILE } from '@open-northland/map-import';
import { MapEditError, type MapSource, readSourceFile, writeSourceFile } from '../source/source.js';
import type { ContinentRecord } from './lanes.js';
import { PATCH_LANES, type PatchLane, type TerrainPatch } from './patch.js';

const CONTINENT_RECORD_BYTES = 16;
/** The fifth `laco` field of every land and water record in the owned corpus; the void's is 0. */
const CONTINENT_RECORD_TAIL = 1;

function encodeContinents(records: readonly ContinentRecord[]): Uint8Array {
  const out = new Uint8Array(4 + records.length * CONTINENT_RECORD_BYTES);
  const view = new DataView(out.buffer);
  view.setUint32(0, records.length, true);
  records.forEach((record, i) => {
    const at = 4 + i * CONTINENT_RECORD_BYTES;
    view.setUint32(at, record.type, true);
    view.setUint16(at + 4, record.x, true);
    view.setUint16(at + 6, record.y, true);
    view.setInt32(at + 8, record.size, true);
    view.setUint32(at + 12, record.type === 0 ? 0 : CONTINENT_RECORD_TAIL, true);
  });
  return out;
}

function required(chunk: MapDatChunk | undefined, tag: string): MapDatChunk {
  if (chunk === undefined) throw new MapEditError('invalid-value', `map.dat has no ${tag} chunk`);
  return chunk;
}

/** The `map.dat` one patch list makes of one saved `map.dat`. */
const cache = new WeakMap<readonly TerrainPatch[], WeakMap<Uint8Array, Uint8Array>>();

function withMapDat(source: MapSource, bytes: Uint8Array): MapSource {
  const written = writeSourceFile(source, [MAP_DAT_FILE], bytes);
  return { tree: written.tree, folder: written.folder };
}

/**
 * `source` with its terrain patches written into `map.dat`, and no patches left. Only the chunks a
 * patch changed are repacked; every other chunk is copied byte for byte. A source without patches is
 * returned as it is, and the answer for one patch list is computed once.
 *
 * Lanes the editor does not derive (`lasw`, `lmsb`, ...) keep the bytes they had.
 */
export function materialiseSource(source: MapSource): MapSource {
  const patches = source.terrain;
  if (patches === undefined || patches.length === 0) return source;
  const bytes = readSourceFile(source, [MAP_DAT_FILE]);
  if (bytes === undefined) throw new MapEditError('no-map', `the map has no ${MAP_DAT_FILE}`);
  const known = cache.get(patches)?.get(bytes);
  if (known !== undefined) return withMapDat(source, known);
  const map = decodeMapDat(bytes);
  const { width, height } = decodeMapSize(map);

  const touched = new Set<PatchLane>();
  for (const patch of patches) for (const change of patch.changes) touched.add(change.lane);
  const replacements = new Map<string, Uint8Array>();
  for (const lane of touched) {
    const { tag, width: bits, nodes } = PATCH_LANES[lane];
    const chunk = required(findChunk(map, tag), tag);
    const length = nodes ? width * height * 4 : width * height;
    const version = chunk.payload[0] ?? 1;
    const lanes = bits === 8 ? unpackMapLayer(chunk, length).cells : unpackX6elLayer(chunk, length).cells;
    for (const patch of patches) {
      for (const change of patch.changes) {
        if (change.lane !== lane) continue;
        for (let i = 0; i < change.indices.length; i++)
          lanes[change.indices[i] as number] = change.after[i] as number;
      }
    }
    replacements.set(
      tag,
      bits === 8 ? packMapLayer(lanes as Uint8Array, version) : packX6elLayer(lanes as Uint16Array, version),
    );
  }
  const names = [...patches].reverse().find((patch) => patch.patternNames !== undefined)?.patternNames;
  if (names !== undefined) replacements.set('eapd', encodeStringList(names.after));
  const types = [...patches].reverse().find((patch) => patch.transitionTypes !== undefined)?.transitionTypes;
  if (types !== undefined) replacements.set('eatd', encodeStringList(types.after));
  const table = [...patches].reverse().find((patch) => patch.continentTable !== undefined)?.continentTable;
  if (table !== undefined) replacements.set('laco', encodeContinents(table.after));

  const materialised = replaceMapDatChunks(bytes, map, replacements);
  const byBytes = cache.get(patches) ?? new WeakMap<Uint8Array, Uint8Array>();
  byBytes.set(bytes, materialised);
  cache.set(patches, byBytes);
  return withMapDat(source, materialised);
}
