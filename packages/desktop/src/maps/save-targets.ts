import { randomUUID } from 'node:crypto';
import { lstat, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { DEFAULT_IMPORT_LIMITS, isMapTreePath } from '@open-northland/map-import/input';
import { localPath } from './local-input.js';

/** A place the author picked in a native dialog; the page only ever holds its `token`. */
export interface MapTarget {
  readonly token: string;
  readonly name: string;
}
export type MapTargetKind = 'folder' | 'file';

export type MapWriteResult =
  | { readonly kind: 'written' }
  | {
      readonly kind: 'failed';
      readonly written: readonly string[];
      readonly failed: string;
      readonly total: number;
      readonly message: string;
    };

const MAP_FILE_EXTENSION = '.c2m';
const REMEMBERED = 16;

/** Paths the native dialogs returned, by an opaque token: a page cannot name a path of its own. */
export function createMapTargets() {
  const targets = new Map<string, { path: string; kind: MapTargetKind }>();
  const remember = (path: string, kind: MapTargetKind): MapTarget => {
    const token = randomUUID();
    targets.set(token, { path, kind });
    const oldest = targets.keys().next().value;
    if (targets.size > REMEMBERED && oldest !== undefined) targets.delete(oldest);
    return { token, name: basename(path) };
  };
  return {
    remember,
    /** A picked map the editor can write back to: any folder, but of the files only a `.c2m`. */
    rememberPick: (path: string, kind: MapTargetKind): MapTarget | undefined =>
      kind === 'file' && !isMapFilePath(path) ? undefined : remember(path, kind),
    path(token: unknown, kind: MapTargetKind): string {
      const target = typeof token === 'string' ? targets.get(token) : undefined;
      if (target === undefined || target.kind !== kind) throw new Error('Unknown save target');
      return target.path;
    },
  };
}

const isMapFilePath = (path: string): boolean => path.toLowerCase().endsWith(MAP_FILE_EXTENSION);

/** A `.c2m` file name; the save dialog may return the name without it. */
export function withMapFileExtension(path: string): string {
  return isMapFilePath(path) ? path : `${path}${MAP_FILE_EXTENSION}`;
}

interface FileToWrite {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** The files of a folder write as the shell accepts them: map files only, bounded, each path once. */
export function parseFilesToWrite(raw: unknown): FileToWrite[] {
  if (!Array.isArray(raw) || raw.length > DEFAULT_IMPORT_LIMITS.entries) throw new Error('Invalid files');
  const seen = new Set<string>();
  let total = 0;
  return raw.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) throw new Error('Invalid file');
    const { path: rawPath, bytes } = item as Record<string, unknown>;
    const path = localPath(rawPath);
    if (!isMapTreePath(path) || seen.has(path.toLowerCase()) || !(bytes instanceof Uint8Array)) {
      throw new Error('Invalid file');
    }
    seen.add(path.toLowerCase());
    total += bytes.length;
    if (bytes.length > DEFAULT_IMPORT_LIMITS.entryBytes || total > DEFAULT_IMPORT_LIMITS.unpackedBytes) {
      throw new Error('Files exceed the limit');
    }
    return { path, bytes };
  });
}

/** Replaces `path` through a sibling temporary file, so a failed write never leaves half a file. */
async function replaceFile(path: string, bytes: Uint8Array): Promise<void> {
  const existing = await lstat(path).catch(() => null);
  if (existing !== null && !existing.isFile()) throw new Error('Expected a regular file');
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Creates the folders of `path` below `root`, refusing a link or a file where a folder belongs. */
async function ensureFolders(root: string, folders: readonly string[]): Promise<string> {
  let current = root;
  for (const folder of folders) {
    current = join(current, folder);
    const info = await lstat(current).catch(() => null);
    if (info === null) await mkdir(current);
    else if (!info.isDirectory()) throw new Error('Expected a folder');
  }
  return current;
}

function failure(written: string[], failed: string, total: number, error: unknown): MapWriteResult {
  return {
    kind: 'failed',
    written,
    failed,
    total,
    message: error instanceof Error ? error.message : String(error),
  };
}

/** Writes `files` below the folder `rootPath` in order, stopping at the first failure. */
export async function writeMapFolder(rootPath: string, raw: unknown): Promise<MapWriteResult> {
  const files = parseFilesToWrite(raw);
  const written: string[] = [];
  let failed = '';
  try {
    const root = await realpath(rootPath);
    if (!(await lstat(root)).isDirectory()) throw new Error('Expected a folder');
    for (const file of files) {
      failed = file.path;
      const parts = file.path.split('/');
      const leaf = parts.pop() ?? file.path;
      const directory = await ensureFolders(root, parts);
      await replaceFile(join(directory, leaf), file.bytes);
      written.push(file.path);
    }
    return { kind: 'written' };
  } catch (error) {
    return failure(written, failed, files.length, error);
  }
}

/** Writes the `.c2m` at `path` whole. */
export async function writeMapArchive(path: string, bytes: unknown): Promise<MapWriteResult> {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length > DEFAULT_IMPORT_LIMITS.archiveBytes) {
      throw new Error('Invalid archive bytes');
    }
    await replaceFile(path, bytes);
    return { kind: 'written' };
  } catch (error) {
    return failure([], basename(path), 1, error);
  }
}
