/**
 * `.c2m`, the map editor's single-file export of one user map, little-endian throughout:
 *
 *   u32  version     (observed 1)
 *   u32  dirCount    (observed 2 or 5)
 *   u32  fileCount
 *   dirCount  x { u32 nameLength, name, u32 index }       index = the record's position
 *   fileCount x { u32 nameLength, name, u32 offset, u32 size }
 *   the file blobs, contiguous after the directory, at their absolute offsets
 *
 * Names are backslash paths ending in `\` for a directory, rooted at `\` and `currentusermap\`
 * (`currentusermap\map.dat`, `currentusermap\text\pol\strings.cif`). Byte evidence: all 61 `.c2m`
 * files of the culturesnation catalogue parse this way, the last blob ending exactly at the file end.
 */

import { asciiBytes, ByteCursor, ByteWriter } from './byte-cursor.js';
import { DecodeLimitError } from './limit.js';

export const C2M_VERSION = 1;
/** The folder the map editor exports into; every stored path starts with it. */
export const C2M_ROOT = 'currentusermap';
const C2M_PREFIX = 'c2m';
const U32_BYTES = 4;
/** The smallest directory record: a length word plus the trailing index or offset word. */
const MIN_RECORD_BYTES = 2 * U32_BYTES;

export interface C2mFile {
  /** The stored path, backslashes as written. */
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** True when `bytes` open with a `.c2m` header. */
export function isC2m(bytes: Uint8Array): boolean {
  if (bytes.length < 3 * U32_BYTES) return false;
  const cursor = new ByteCursor(bytes, C2M_PREFIX);
  return cursor.u32() === C2M_VERSION;
}

/** Every file record with a zero-copy view of its blob. Throws a `c2m:` error on a corrupt directory. */
export function decodeC2m(bytes: Uint8Array, maxEntries = Number.POSITIVE_INFINITY): C2mFile[] {
  const cursor = new ByteCursor(bytes, C2M_PREFIX);
  const version = cursor.u32();
  if (version !== C2M_VERSION) throw new Error(`${C2M_PREFIX}: version ${version}, expected ${C2M_VERSION}`);
  const dirCount = cursor.u32();
  const fileCount = cursor.u32();
  if (dirCount + fileCount > maxEntries)
    throw new DecodeLimitError(`c2m: ${dirCount + fileCount} entries exceed ${maxEntries}`);
  if ((dirCount + fileCount) * MIN_RECORD_BYTES > bytes.length) {
    throw new Error(
      `${C2M_PREFIX}: ${dirCount} dirs and ${fileCount} files cannot fit ${bytes.length} bytes`,
    );
  }
  for (let i = 0; i < dirCount; i++) {
    cursor.take(cursor.u32());
    const index = cursor.u32();
    if (index !== i) throw new Error(`${C2M_PREFIX}: directory record ${i} carries index ${index}`);
  }
  const files: C2mFile[] = [];
  for (let i = 0; i < fileCount; i++) {
    const name = cursor.ascii(cursor.u32());
    const offset = cursor.u32();
    const size = cursor.u32();
    if (offset + size > bytes.length) {
      throw new Error(`${C2M_PREFIX}: ${name} spans ${offset}+${size}, past the ${bytes.length}-byte file`);
    }
    files.push({ name, bytes: bytes.subarray(offset, offset + size) });
  }
  return files;
}

/**
 * Writes a `.c2m` holding `files` in the order given, blobs after the directory in that same order.
 * The directory records are derived: `\` first, then every parent of a file in order of first use.
 * Byte-level evidence: decoding and encoding again reproduces the header, the directory records and the
 * file records (names, order, sizes) of all 28 `.c2m` of an owned copy, and the file's length. The
 * originals place the blobs in another order; the game reads each at its recorded offset.
 */
export function encodeC2m(files: readonly C2mFile[]): Uint8Array {
  const directories = new Set<string>(['\\']);
  for (const { name } of files) {
    const parts = name.split('\\');
    for (let i = 1; i < parts.length; i++) directories.add(`${parts.slice(0, i).join('\\')}\\`);
  }
  const names = files.map((file) => asciiBytes(file.name));
  const dirNames = [...directories].map((directory) => asciiBytes(directory));
  let offset = 3 * U32_BYTES;
  for (const name of dirNames) offset += 2 * U32_BYTES + name.length;
  for (const name of names) offset += 3 * U32_BYTES + name.length;

  const out = new ByteWriter();
  out.u32(C2M_VERSION);
  out.u32(dirNames.length);
  out.u32(files.length);
  dirNames.forEach((name, index) => {
    out.u32(name.length);
    out.bytes(name);
    out.u32(index);
  });
  files.forEach((file, i) => {
    const name = names[i] ?? new Uint8Array();
    out.u32(name.length);
    out.bytes(name);
    out.u32(offset);
    out.u32(file.bytes.length);
    offset += file.bytes.length;
  });
  for (const file of files) out.bytes(file.bytes);
  return out.result();
}
