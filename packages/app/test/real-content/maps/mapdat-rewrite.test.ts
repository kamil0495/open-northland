import { decodeMapDat, mapDatChecksum, replaceMapDatChunks } from '@open-northland/formats/mapdat/index';
import { describe, expect, it } from 'vitest';
import { corpusAvailable, corpusMapDats } from './corpus.js';

describe.runIf(corpusAvailable)('rewriting the map.dat files of the data pack', () => {
  it('computes the stored checksum of every chunk, and a replaced chunk of its own bytes gives the file back', () => {
    const wrong: string[] = [];
    let files = 0;
    let chunks = 0;
    for (const { name, bytes } of corpusMapDats()) {
      files++;
      const map = decodeMapDat(bytes);
      for (const chunk of map.chunks) {
        chunks++;
        if (mapDatChecksum(chunk.payload) !== chunk.checksum) wrong.push(`${name}:${chunk.tag}`);
      }
      const once = (tag: string) => map.chunks.filter((chunk) => chunk.tag === tag).length === 1;
      const own = new Map(
        map.chunks.filter((chunk) => chunk.length > 0 && once(chunk.tag)).map((c) => [c.tag, c.payload]),
      );
      const again = replaceMapDatChunks(bytes, map, own);
      if (again.length !== bytes.length || again.some((byte, at) => byte !== bytes[at]))
        wrong.push(`${name}: file`);
    }
    expect(files).toBeGreaterThan(100);
    expect(chunks).toBeGreaterThan(4000);
    expect(wrong).toEqual([]);
  });
});
