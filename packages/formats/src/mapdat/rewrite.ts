import { mapDatChecksum } from './checksum.js';
import { CHUNK_HEADER_SIZE, type MapDat } from './container.js';

const LENGTH_AT = 0x0c;
const CHECKSUM_AT = 0x14;

/**
 * `source` with the payload of each chunk in `replacements` (by tag) swapped for the new one; length
 * and checksum are rewritten and every other byte of the file, unedited chunks included, is copied as
 * it was. Throws when a tag in `replacements` is not a chunk of `map`, or occurs more than once.
 */
export function replaceMapDatChunks(
  source: Uint8Array,
  map: MapDat,
  replacements: ReadonlyMap<string, Uint8Array>,
): Uint8Array {
  const seen = new Set<string>();
  for (const chunk of map.chunks) {
    if (!replacements.has(chunk.tag)) continue;
    if (seen.has(chunk.tag))
      throw new Error(`mapdat: chunk "${chunk.tag}" occurs twice, so it cannot be replaced`);
    seen.add(chunk.tag);
  }
  for (const tag of replacements.keys()) {
    if (!seen.has(tag)) throw new Error(`mapdat: no chunk "${tag}" to replace`);
  }

  let total = 0;
  for (const chunk of map.chunks) {
    total += CHUNK_HEADER_SIZE + (replacements.get(chunk.tag)?.length ?? chunk.length);
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let at = 0;
  for (const chunk of map.chunks) {
    const header = source.subarray(chunk.payloadOffset - CHUNK_HEADER_SIZE, chunk.payloadOffset);
    out.set(header, at);
    const payload = replacements.get(chunk.tag);
    if (payload === undefined) {
      out.set(chunk.payload, at + CHUNK_HEADER_SIZE);
      at += CHUNK_HEADER_SIZE + chunk.length;
      continue;
    }
    view.setUint32(at + LENGTH_AT, payload.length, true);
    view.setUint32(at + CHECKSUM_AT, mapDatChecksum(payload), true);
    out.set(payload, at + CHUNK_HEADER_SIZE);
    at += CHUNK_HEADER_SIZE + payload.length;
  }
  return out;
}
