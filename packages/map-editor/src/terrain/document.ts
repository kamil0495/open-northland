import { MAP_DAT_FILE } from '@open-northland/map-import';
import { MapEditError, type MapSource, readSourceFile } from '../source/source.js';
import { brightnessAt } from './derive/brightness.js';
import { type EditSurface, GroundEdit } from './ground-edit.js';
import { readTerrainLanes, type TerrainLanes } from './lanes.js';
import {
  applyPatch,
  type CellRegion,
  type PatchLane,
  PatchRecorder,
  patchRegion,
  type TerrainPatch,
} from './patch.js';
import type { TerrainRules } from './rules.js';

/** Brightness at a vertex reads the heights and grounds up to two rows and columns around it. */
const BRIGHTNESS_REACH = 2;
export const HEIGHT_MAX = 255;

type RegionListener = (region: CellRegion) => void;

/**
 * The terrain of the map being edited as live lanes. Every edit is written through one stroke, which
 * records what it changed as a {@link TerrainPatch}; history keeps the patches, and {@link seek}
 * rolls the lanes to the patch list of whichever map state history shows.
 */
export class TerrainDocument {
  private patches: readonly TerrainPatch[];
  private recorder: PatchRecorder | null = null;
  private readonly bake = new Set<number>();
  private dirty: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private readonly listeners = new Set<RegionListener>();
  private readonly ground: GroundEdit | null;

  private constructor(
    readonly lanes: TerrainLanes,
    readonly rules: TerrainRules | null,
    patches: readonly TerrainPatch[],
  ) {
    this.patches = patches;
    this.ground = rules === null ? null : new GroundEdit(this.surface(), rules);
  }

  private surface(): EditSurface {
    return {
      lanes: this.lanes,
      write: (lane, index, value) => this.write(lane, index, value),
      replacePatternNames: (names) => this.recorder?.replacePatternNames(this.lanes, names),
      replaceTransitionTypes: (types) => this.recorder?.replaceTransitionTypes(this.lanes, types),
      replaceContinentTable: (table) => this.recorder?.replaceContinentTable(this.lanes, table),
      queueBrightness: (x, y) => this.queueBrightness(x, y),
      touch: (x, y) => this.touch(x, y),
    };
  }

  /** The terrain of `source`: its `map.dat` as saved, with its patches applied. */
  static open(source: MapSource, rules: TerrainRules | null = null): TerrainDocument {
    const bytes = readSourceFile(source, [MAP_DAT_FILE]);
    if (bytes === undefined) throw new MapEditError('no-map', `the map has no ${MAP_DAT_FILE}`);
    const lanes = readTerrainLanes(bytes);
    const patches = source.terrain ?? [];
    for (const patch of patches) applyPatch(lanes, patch, 'forward');
    return new TerrainDocument(lanes, rules, patches);
  }

  /** A document over lanes that came from no map file, for edits that need no map.dat. */
  static fromLanes(lanes: TerrainLanes, rules: TerrainRules | null = null): TerrainDocument {
    return new TerrainDocument(lanes, rules, []);
  }

  get width(): number {
    return this.lanes.width;
  }

  get height(): number {
    return this.lanes.height;
  }

  /** Called with the cells a change touched, after the lanes already hold it. */
  onChange(listener: RegionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Starts one edit; its writes become one patch at {@link commit}. */
  begin(): void {
    this.recorder = new PatchRecorder();
  }

  get editing(): boolean {
    return this.recorder !== null;
  }

  write(lane: PatchLane, index: number, value: number): void {
    this.recorder?.write(this.lanes, lane, index, value);
  }

  /** Sets one cell's height and queues the brightness around it for {@link flush}. */
  setHeight(x: number, y: number, value: number): void {
    const { width } = this.lanes;
    const clamped = Math.max(0, Math.min(HEIGHT_MAX, Math.round(value)));
    this.write('heights', y * width + x, clamped);
    this.queueBrightness(x, y);
    this.touch(x, y);
  }

  /** Paints cell `(x, y)` with the ground pattern `patternName`; its transitions settle at the next {@link flush}. */
  paintGround(x: number, y: number, patternName: string): void {
    if (this.ground === null)
      throw new MapEditError('invalid-value', 'painting ground needs the ground rules');
    if (this.recorder === null) throw new Error('paint inside begin() and commit()');
    this.ground.paint(x, y, patternName);
  }

  /** Queues the brightness lane entries a change of the cell `(x, y)` can alter. */
  queueBrightness(x: number, y: number): void {
    const { width, height } = this.lanes;
    for (let dy = -BRIGHTNESS_REACH; dy <= BRIGHTNESS_REACH; dy++) {
      for (let dx = -BRIGHTNESS_REACH; dx <= BRIGHTNESS_REACH; dx++) {
        const cx = (((x + dx) % width) + width) % width;
        const cy = (((y + dy) % height) + height) % height;
        this.bake.add(cy * width + cx);
      }
    }
  }

  touch(x: number, y: number): void {
    const d = this.dirty;
    if (d === null) this.dirty = { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    else {
      d.x0 = Math.min(d.x0, x);
      d.y0 = Math.min(d.y0, y);
      d.x1 = Math.max(d.x1, x + 1);
      d.y1 = Math.max(d.y1, y + 1);
    }
  }

  /** Re-bakes the queued brightness and tells listeners which cells changed since the last flush. */
  flush(): void {
    const lanes = this.lanes;
    const { width } = lanes;
    this.ground?.settle();
    for (const index of this.bake) {
      const x = index % width;
      const y = (index - x) / width;
      this.write('brightness', index, brightnessAt(lanes, x, y));
    }
    this.bake.clear();
    const dirty = this.dirty;
    this.dirty = null;
    if (dirty === null) return;
    const region = {
      x0: Math.max(0, dirty.x0 - BRIGHTNESS_REACH),
      y0: Math.max(0, dirty.y0 - BRIGHTNESS_REACH),
      x1: Math.min(width, dirty.x1 + BRIGHTNESS_REACH),
      y1: Math.min(lanes.height, dirty.y1 + BRIGHTNESS_REACH),
    };
    for (const listener of this.listeners) listener(region);
  }

  /** Ends the edit; its patch, or null when nothing changed. The caller appends it to history. */
  commit(): TerrainPatch | null {
    this.flush();
    this.ground?.finish();
    const patch = this.recorder?.finish() ?? null;
    this.recorder = null;
    if (patch !== null) this.patches = [...this.patches, patch];
    return patch;
  }

  /** Takes back everything written since {@link begin}. */
  cancel(): void {
    const patch = this.recorder?.finish();
    this.recorder = null;
    this.bake.clear();
    this.dirty = null;
    this.ground?.discard();
    if (patch === undefined || patch === null) return;
    applyPatch(this.lanes, patch, 'back');
    this.notify(patch);
  }

  /** Rolls the lanes to `target`, the patch list history now shows (a prefix of it, or one that shares one). */
  seek(target: readonly TerrainPatch[]): void {
    if (this.recorder !== null) throw new Error('cannot seek in the middle of an edit');
    let shared = 0;
    while (
      shared < this.patches.length &&
      shared < target.length &&
      this.patches[shared] === target[shared]
    ) {
      shared++;
    }
    for (let i = this.patches.length - 1; i >= shared; i--)
      this.roll(this.patches[i] as TerrainPatch, 'back');
    for (let i = shared; i < target.length; i++) this.roll(target[i] as TerrainPatch, 'forward');
    this.patches = target;
  }

  private roll(patch: TerrainPatch, direction: 'forward' | 'back'): void {
    applyPatch(this.lanes, patch, direction);
    this.notify(patch);
  }

  private notify(patch: TerrainPatch): void {
    const region = patchRegion(patch, this.lanes.width);
    if (region === null) return;
    for (const listener of this.listeners) listener(region);
  }
}
