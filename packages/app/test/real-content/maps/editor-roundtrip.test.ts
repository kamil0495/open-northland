import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { decodeC2m, encodeC2m } from '@open-northland/formats/c2m';
import { exportMapSource, type MapSource, openMapSource, type SaveFormat } from '@open-northland/map-editor';
import { openC2m, treeFromFolder } from '@open-northland/map-import';
import { DEFAULT_IMPORT_LIMITS } from '@open-northland/map-import/input';
import { describe, expect, it } from 'vitest';
import { checkoutRoot } from '../../support/checkout-root.js';

/**
 * Opening a real map and saving it gives the same files back, for every map of the data pack, in each
 * layout. Reads `ON_DATA_ROOT` (default `.cache/data/unpacked`) as `test:pipeline` does; nothing read
 * here is written anywhere but memory.
 */
const dataRoot = process.env.ON_DATA_ROOT ?? resolve(checkoutRoot(), '.cache/data/unpacked');
const mapsRoot = join(dataRoot, 'base', 'maps', 'community');
/** Optional: a folder holding the `.c2m` files of an owned copy (found recursively). */
const c2mRoot = process.env.ON_C2M_DIR;

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

/** One map of the pack carries 100 MB of voices, over the importer's archive limit; the bytes are the subject here. */
const NO_ARCHIVE_LIMIT = { ...DEFAULT_IMPORT_LIMITS, archiveBytes: Number.MAX_SAFE_INTEGER };

const ADDITIONS_FILE = 'opennorthland.json';
/** What saving as opennorthland adds to a map that has no additions file. */
const EMPTY_ADDITIONS = Buffer.from('{"version":1}\n').toString('base64');

async function readMap(dir: string): Promise<MapSource> {
  const paths = filesUnder(dir).map((path) => relative(dir, path).replace(/\\/g, '/'));
  const tree = await treeFromFolder(paths, async (path) => new Uint8Array(readFileSync(join(dir, path))));
  return openMapSource(tree);
}

function contents(source: MapSource, withAdditions = true): Map<string, string> {
  return new Map(
    [...source.tree.files]
      .filter(([key]) => withAdditions || key !== ADDITIONS_FILE)
      .map(([key, bytes]) => [key, Buffer.from(bytes).toString('base64')]),
  );
}

async function reopened(source: MapSource, format: SaveFormat): Promise<MapSource> {
  const out = exportMapSource(source, format);
  if (out.kind === 'c2m') return openMapSource(await openC2m(out.bytes, { limits: NO_ARCHIVE_LIMIT }));
  const files = new Map(out.files.map((file) => [file.path, file.bytes]));
  return openMapSource(
    await treeFromFolder(files.keys(), async (path) => files.get(path) ?? new Uint8Array()),
  );
}

describe.runIf(existsSync(mapsRoot))('saving the maps of the data pack', () => {
  it('gives back every file of every map, byte for byte, in each layout (a map with additions loses them in two)', async () => {
    const maps = readdirSync(mapsRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    expect(maps.length).toBeGreaterThan(0);
    const mismatched: string[] = [];
    for (const map of maps) {
      const source = await readMap(join(mapsRoot, map.name));
      for (const format of ['folder', 'opennorthland', 'c2m'] as const) {
        const expected = contents(source, format === 'opennorthland');
        if (format === 'opennorthland' && !expected.has(ADDITIONS_FILE))
          expected.set(ADDITIONS_FILE, EMPTY_ADDITIONS);
        const again = await reopened(source, format);
        const sameFiles = contents(again);
        const same =
          sameFiles.size === expected.size &&
          [...expected].every(([key, text]) => sameFiles.get(key) === text);
        if (!same) mismatched.push(`${map.name} as ${format}`);
      }
    }
    expect(mismatched).toEqual([]);
  });
});

describe.runIf(c2mRoot !== undefined && existsSync(c2mRoot))('the c2m files of an owned copy', () => {
  it('decode and encode again to the same records and the same length', () => {
    const found = filesUnder(c2mRoot ?? '').filter((path) => path.toLowerCase().endsWith('.c2m'));
    expect(found.length).toBeGreaterThan(0);
    for (const path of found) {
      const original = new Uint8Array(readFileSync(path));
      const files = decodeC2m(original);
      const encoded = encodeC2m(files);
      expect(encoded.length, path).toBe(original.length);
      expect(
        decodeC2m(encoded).map((file) => [file.name, Buffer.from(file.bytes).toString('base64')]),
        path,
      ).toEqual(files.map((file) => [file.name, Buffer.from(file.bytes).toString('base64')]));
    }
  });
});
