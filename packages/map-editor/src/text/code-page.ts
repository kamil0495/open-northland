import { mapTextEncoding } from '@open-northland/map-import';
import { MapEditError } from '../source/source.js';

/**
 * The edited `.ini` files are handled as byte strings: one character per byte, so every byte an edit
 * does not touch survives a round trip whatever code page the file is in.
 */
export function bytesToByteString(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x2000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  }
  return out;
}

export function byteStringToBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

const reverseTables = new Map<string, ReadonlyMap<string, number>>();

/** The character each byte 0x80..0xFF of a single-byte code page decodes to, inverted. */
function reverseTable(encoding: string): ReadonlyMap<string, number> {
  let table = reverseTables.get(encoding);
  if (table === undefined) {
    const decoder = new TextDecoder(encoding);
    const built = new Map<string, number>();
    for (let byte = 0x80; byte <= 0xff; byte++) {
      const char = decoder.decode(Uint8Array.of(byte));
      if (char !== '\uFFFD') built.set(char, byte);
    }
    table = built;
    reverseTables.set(encoding, table);
  }
  return table;
}

/**
 * The encoding a text file is kept in, which the importer decides the same way: UTF-8 when the whole
 * file is valid UTF-8 and holds a non-ASCII byte, else the language's code page.
 */
export function textFileEncoding(original: Uint8Array | undefined, language: string): string {
  if (original?.some((byte) => byte >= 0x80)) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(original);
      return 'utf-8';
    } catch {}
  }
  return mapTextEncoding(language);
}

/** `value` as the bytes of `encoding`, a byte string; a character the code page lacks is refused. */
export function encodeText(value: string, encoding: string): string {
  if (encoding === 'utf-8') return bytesToByteString(new TextEncoder().encode(value));
  const table = reverseTable(encoding);
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) {
      out += char;
      continue;
    }
    const byte = table.get(char);
    if (byte === undefined) {
      throw new MapEditError('unencodable', `"${char}" is not in the ${encoding} code page of this text`);
    }
    out += String.fromCharCode(byte);
  }
  return out;
}
