import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkoutRoot } from '../../support/checkout-root.js';

/** The data pack's community maps, as `test:pipeline` reads them (`ON_DATA_ROOT`, default `.cache/data/unpacked`). */
const dataRoot = process.env.ON_DATA_ROOT ?? resolve(checkoutRoot(), '.cache/data/unpacked');
export const COMMUNITY_MAPS = join(dataRoot, 'base', 'maps', 'community');

export const corpusAvailable = existsSync(COMMUNITY_MAPS);

export interface CorpusMapDat {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** Every community map's `map.dat`, read one at a time so a test holds a single map in memory. */
export function* corpusMapDats(): Generator<CorpusMapDat> {
  for (const entry of readdirSync(COMMUNITY_MAPS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(COMMUNITY_MAPS, entry.name, 'map.dat');
    if (existsSync(file)) yield { name: entry.name, bytes: new Uint8Array(readFileSync(file)) };
  }
}
