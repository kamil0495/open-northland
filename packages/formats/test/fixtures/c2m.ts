import { C2M_ROOT, encodeC2m as encodeStored } from '../../src/c2m.js';

export { C2M_ROOT };

/** Writes a `.c2m` holding `files` (paths relative to {@link C2M_ROOT}, either separator). */
export function encodeC2m(files: Readonly<Record<string, Uint8Array>>): Uint8Array {
  return encodeStored(
    Object.entries(files).map(([path, bytes]) => ({
      name: `${C2M_ROOT}\\${path.replace(/\//g, '\\')}`,
      bytes,
    })),
  );
}
