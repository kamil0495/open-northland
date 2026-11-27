/**
 * `map.dat` name-dictionary chunks (`eapd` patterns, `eald` landscape objects, `eatd` texture groups):
 * the by-name join tables a map uses to reference the shared `.cif` lists version-robustly.
 */

import { decodeLatin1, viewOf } from '../byte-cursor.js';
import type { MapDatChunk } from './container.js';

/**
 * Decodes a name-dictionary chunk (`eapd`/`eald`/`eatd`) into its string list. The payload is a
 * `[u32 count]` header then `count` entries of `[u8 length][length bytes][0x00]` (Latin-1, the same
 * length-prefixed grammar as the `.cif` string pool). `eapd` mirrors the `pattern.cif` `[GfxPattern]`
 * list positionally and `eald` the `landscapes.cif` `[GfxLandscape]` list, so the indices in the
 * `empa`/`empb`/`emla` lanes join back onto the extracted IR by name.
 *
 * Throws on a count that overruns the payload.
 */
export function decodeStringListChunk(chunk: MapDatChunk): string[] {
  const p = chunk.payload;
  if (p.length < 4) {
    throw new Error(`mapdat: chunk "${chunk.tag}" is too short for a string-list header`);
  }
  const view = viewOf(p);
  const count = view.getUint32(0, true);
  const out: string[] = [];
  let off = 4;
  for (let i = 0; i < count; i++) {
    if (off >= p.length) {
      throw new Error(`mapdat: chunk "${chunk.tag}" string list truncated at entry ${i}/${count}`);
    }
    const len = p[off] as number;
    off += 1;
    if (off + len + 1 > p.length) {
      throw new Error(`mapdat: chunk "${chunk.tag}" string entry ${i} overruns the payload`);
    }
    if (p[off + len] !== 0) {
      // A misidentified chunk decodes to garbage names silently unless the terminator is verified.
      throw new Error(`mapdat: chunk "${chunk.tag}" string entry ${i} is not 0x00-terminated`);
    }
    out.push(decodeLatin1(p.subarray(off, off + len)));
    off += len + 1; // skip the trailing 0x00
  }
  return out;
}

/** Inverse of {@link decodeStringListChunk}: `[u32 count]`, then `[u8 length][bytes][0x00]` per name. */
export function encodeStringList(names: readonly string[]): Uint8Array {
  let size = 4;
  for (const name of names) {
    if (name.length > 0xff)
      throw new Error(`mapdat: name of ${name.length} characters is over the 255 a list holds`);
    size += name.length + 2;
  }
  const out = new Uint8Array(size);
  viewOf(out).setUint32(0, names.length, true);
  let at = 4;
  for (const name of names) {
    out[at++] = name.length;
    for (let i = 0; i < name.length; i++) {
      const code = name.charCodeAt(i);
      if (code > 0xff) throw new Error(`mapdat: name "${name}" is not Latin-1`);
      out[at++] = code;
    }
    at++;
  }
  return out;
}
