import type { ExportedFile, SaveFormat } from '@open-northland/map-editor';
import type { MapTree } from '@open-northland/map-import';

/** A folder the map is written into, file by file. */
export interface FolderDestination {
  readonly kind: 'folder';
  readonly name: string;
  /** Set when the write is a download: it leaves nothing a later Save could write back to. */
  readonly download?: true;
  /** Writes `files` in order; throws a {@link PartialWriteError} when one fails. */
  write(files: readonly ExportedFile[]): Promise<void>;
}

/** A single `.c2m` file the map is written to as a whole. */
export interface ArchiveDestination {
  readonly kind: 'archive';
  readonly name: string;
  readonly download?: true;
  write(bytes: Uint8Array): Promise<void>;
}

export type SaveDestination = FolderDestination | ArchiveDestination;

/** Where an open map came from and what a plain Save does with it. */
export interface MapOrigin {
  /** The format Save writes: the one the map was opened in. */
  readonly format: SaveFormat;
  /** Where Save writes it; `null` for an input that cannot be written back (a zip, a picked folder). */
  readonly destination: SaveDestination | null;
}

/** What a picker hands the editor: the map files and, when the browser or shell allows, a way back. */
export interface PickedMap {
  readonly name: string;
  readonly tree: MapTree;
  readonly from: 'folder' | 'archive';
  readonly destination: SaveDestination | null;
}

/** A folder write that stopped partway: `written` are the paths already on disk. */
export class PartialWriteError extends Error {
  constructor(
    readonly written: readonly string[],
    readonly failed: string,
    readonly total: number,
    reason: string,
  ) {
    super(reason);
    this.name = 'PartialWriteError';
  }
}

/** Whether `destination` takes a map saved as `format`. */
export function acceptsFormat(destination: SaveDestination, format: SaveFormat): boolean {
  return destination.kind === (format === 'c2m' ? 'archive' : 'folder');
}
