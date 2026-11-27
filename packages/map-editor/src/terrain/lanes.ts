import {
  decodeMapDat,
  decodeMapSize,
  decodeStringListChunk,
  findChunk,
  type MapDat,
  type MapDatChunk,
  unpackMapLayer,
  unpackX6elLayer,
} from '@open-northland/formats/mapdat/index';
import { MapEditError } from '../source/source.js';

/** A `laco` record: one continent of the original's table (record 0 is the void). */
export interface ContinentRecord {
  /** 0 void, 1 land, 2 water. */
  readonly type: number;
  /** A node inside the continent. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/**
 * The terrain a `map.dat` holds, unpacked into lanes an edit changes in place
 * (`patternNames` and `continentTable` are replaced whole). Cell lanes hold `width * height` values
 * and node lanes `(2 * width) * (2 * height)`.
 */
export interface TerrainLanes {
  readonly width: number;
  readonly height: number;
  /** `lmhe`: the height of each cell. */
  readonly heights: Uint8Array;
  /** `embr`: the baked brightness of each cell. */
  readonly brightness: Uint8Array;
  /** `eapd`: the pattern names `patternsA` and `patternsB` index. */
  patternNames: readonly string[];
  /** `empa`, `empb`: the pattern of each cell's two triangles. */
  readonly patternsA: Uint16Array;
  readonly patternsB: Uint16Array;
  /** `eatd`: the transition names the `transitions*` lanes index (value `/ 6`). */
  transitionTypes: readonly string[];
  /**
   * `emt1`, `emt2`, `emt3`, `emt4`: the transition on each cell's triangle A and B, first layer
   * (`transitionsA1`, `transitionsB1`) and second (`transitionsA2`, `transitionsB2`); 255 is none.
   */
  readonly transitionsA1: Uint8Array;
  readonly transitionsB1: Uint8Array;
  readonly transitionsA2: Uint8Array;
  readonly transitionsB2: Uint8Array;
  /** `lmpa`, `lmpb`: the logic type of each triangle. */
  readonly logicA: Uint8Array;
  readonly logicB: Uint8Array;
  /** `lmco`: the continent of each node, 0 for none. */
  readonly continents: Uint8Array;
  continentTable: readonly ContinentRecord[];
  /** `lmtw`: the six walk-edge bits of each node. */
  readonly walkEdges: Uint8Array;
  /** `lmpr`: the walking roughness of each node. */
  readonly roughness: Uint8Array;
  /** `lmms`: the largest unit that can stand on each node, capped at 7. */
  readonly moveableSize: Uint8Array;
  /** Lanes the landscape objects make and terrain edits only read. */
  readonly walkBlocked: Uint8Array;
  readonly buildBlocked: Uint8Array;
  readonly roads: Uint8Array;
}

const CONTINENT_RECORD_BYTES = 16;

function required(map: MapDat, tag: string): MapDatChunk {
  const chunk = findChunk(map, tag);
  if (chunk === undefined) throw new MapEditError('invalid-value', `map.dat has no ${tag} chunk`);
  return chunk;
}

function nodeLane(map: MapDat, tag: string, length: number): Uint8Array {
  const cells = unpackMapLayer(required(map, tag), length).cells;
  if (cells.length !== length) {
    throw new MapEditError('invalid-value', `${tag} holds ${cells.length} values, expected ${length}`);
  }
  return cells;
}

function readContinents(chunk: MapDatChunk): ContinentRecord[] {
  const view = new DataView(chunk.payload.buffer, chunk.payload.byteOffset, chunk.payload.byteLength);
  const count = view.getUint32(0, true);
  if (4 + count * CONTINENT_RECORD_BYTES > chunk.payload.length) {
    throw new MapEditError('invalid-value', 'laco holds fewer records than it counts');
  }
  const records: ContinentRecord[] = [];
  for (let i = 0; i < count; i++) {
    const at = 4 + i * CONTINENT_RECORD_BYTES;
    records.push({
      type: view.getUint32(at, true),
      x: view.getUint16(at + 4, true),
      y: view.getUint16(at + 6, true),
      size: view.getInt32(at + 8, true),
    });
  }
  return records;
}

/** Unpacks the terrain lanes of `bytes`, a `map.dat`. */
export function readTerrainLanes(bytes: Uint8Array): TerrainLanes {
  const map = decodeMapDat(bytes);
  const { width, height } = decodeMapSize(map);
  const cells = width * height;
  const nodes = cells * 4;
  const cellLane = (tag: string): Uint8Array => nodeLane(map, tag, cells);
  const patterns = (tag: string): Uint16Array => unpackX6elLayer(required(map, tag), cells).cells;
  return {
    width,
    height,
    heights: cellLane('lmhe'),
    brightness: cellLane('embr'),
    patternNames: decodeStringListChunk(required(map, 'eapd')),
    patternsA: patterns('empa'),
    patternsB: patterns('empb'),
    transitionTypes: decodeStringListChunk(required(map, 'eatd')),
    transitionsA1: cellLane('emt1'),
    transitionsB1: cellLane('emt2'),
    transitionsA2: cellLane('emt3'),
    transitionsB2: cellLane('emt4'),
    logicA: cellLane('lmpa'),
    logicB: cellLane('lmpb'),
    continents: nodeLane(map, 'lmco', nodes),
    continentTable: readContinents(required(map, 'laco')),
    walkEdges: nodeLane(map, 'lmtw', nodes),
    roughness: nodeLane(map, 'lmpr', nodes),
    moveableSize: nodeLane(map, 'lmms', nodes),
    walkBlocked: nodeLane(map, 'lmwb', nodes),
    buildBlocked: nodeLane(map, 'lmbb', nodes),
    roads: nodeLane(map, 'lmro', nodes),
  };
}
