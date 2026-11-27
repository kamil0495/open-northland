import { describe, expect, it } from 'vitest';
import {
  decodeMapDat,
  decodeStringListChunk,
  encodeMapDat,
  encodeMapSize,
  encodeStringList,
  findChunk,
  mapDatChecksum,
  packMapLayer,
  replaceMapDatChunks,
  unpackMapLayer,
} from '../../src/mapdat/index.js';

describe('mapDatChecksum', () => {
  it('is 0 for an empty payload', () => {
    expect(mapDatChecksum(new Uint8Array(0))).toBe(0);
  });

  it('xors the running sum with the first seed when no whole word was read', () => {
    expect(mapDatChecksum(Uint8Array.of(1))).toBe((1 ^ 1695929585) >>> 0);
  });

  it('folds each whole word into the seeds', () => {
    // One word, 1: a = A ^ B ^ 1, so the result is 1 ^ a = A ^ B.
    expect(mapDatChecksum(Uint8Array.of(0, 0, 0, 1))).toBe((1695929585 ^ 1876105387) >>> 0);
  });
});

describe('encodeStringList', () => {
  it('round-trips through the decoder, including an empty name and an empty list', () => {
    for (const names of [['meadow 01', '', 'block water 00 00 00'], []]) {
      const payload = encodeStringList(names);
      const chunk = findChunk(decodeMapDat(encodeMapDat([{ tag: 'eapd', payload }])), 'eapd');
      expect(chunk && decodeStringListChunk(chunk)).toEqual(names);
    }
  });

  it('refuses a name a one-byte length cannot hold, and one outside Latin-1', () => {
    expect(() => encodeStringList(['x'.repeat(256)])).toThrow(/255/);
    expect(() => encodeStringList(['ł'])).toThrow(/Latin-1/);
  });
});

describe('replaceMapDatChunks', () => {
  const lane = (value: number) => packMapLayer(new Uint8Array(4).fill(value));
  const file = encodeMapDat([
    { tag: 'logi', version: 0 },
    { tag: 'lsiz', version: 1, depth: 0, checksum: 7, payload: encodeMapSize({ width: 2, height: 2 }) },
    { tag: 'lmhe', version: 1, checksum: 9, payload: lane(3) },
    { tag: 'embr', version: 1, checksum: 11, payload: lane(127) },
    { tag: 'tend', version: 0 },
  ]);
  const map = decodeMapDat(file);

  it('swaps one payload, fixes its length and checksum, and copies every other chunk byte for byte', () => {
    const next = replaceMapDatChunks(file, map, new Map([['lmhe', lane(9)]]));
    const again = decodeMapDat(next);
    const lmhe = findChunk(again, 'lmhe');
    expect(lmhe && unpackMapLayer(lmhe).cells).toEqual(new Uint8Array(4).fill(9));
    expect(lmhe?.checksum).toBe(mapDatChecksum(lmhe?.payload ?? new Uint8Array()));
    for (const tag of ['logi', 'lsiz', 'embr', 'tend']) {
      const before = map.chunks.find((chunk) => chunk.tag === tag);
      const after = again.chunks.find((chunk) => chunk.tag === tag);
      expect(after?.checksum).toBe(before?.checksum);
      expect(after?.payload).toEqual(before?.payload);
    }
  });

  it('names a chunk that is missing or occurs twice', () => {
    expect(() => replaceMapDatChunks(file, map, new Map([['emvc', lane(0)]]))).toThrow(/no chunk "emvc"/);
    const twice = encodeMapDat([
      { tag: 'lmhe', payload: lane(1) },
      { tag: 'lmhe', payload: lane(2) },
    ]);
    expect(() => replaceMapDatChunks(twice, decodeMapDat(twice), new Map([['lmhe', lane(3)]]))).toThrow(
      /twice/,
    );
  });
});
