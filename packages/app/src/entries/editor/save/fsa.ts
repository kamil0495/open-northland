import type { ExportedFile } from '@open-northland/map-editor';
import { type MapTree, treeFromFolder } from '@open-northland/map-import';
import { DEFAULT_IMPORT_LIMITS, MapImportError } from '@open-northland/map-import/input';
import { type ArchiveDestination, type FolderDestination, PartialWriteError } from './origin.js';

/** The parts of the File System Access API the editor uses, so a test can stand in a fake folder. */
export interface WritableFile {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}
export interface FileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<Blob>;
  createWritable(): Promise<WritableFile>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<string>;
}
export interface DirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  values(): AsyncIterable<DirectoryHandleLike | FileHandleLike>;
}

interface PickerWindow {
  showDirectoryPicker?(options: { mode: 'readwrite' }): Promise<DirectoryHandleLike>;
  showOpenFilePicker?(options: {
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileHandleLike[]>;
  showSaveFilePicker?(options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileHandleLike>;
}

const pickers = (): PickerWindow => window as unknown as PickerWindow;

export const fsaAvailable = (): boolean => typeof pickers().showDirectoryPicker === 'function';

export const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

const MAP_FILE_TYPES = [
  { description: 'Map', accept: { 'application/octet-stream': ['.c2m', '.zip', '.rar', '.exe'] } },
];
const C2M_FILE_TYPES = [{ description: 'Cultures map', accept: { 'application/octet-stream': ['.c2m'] } }];

/** A folder the author picked and agreed to let the editor change. A dismissed dialog gives `undefined`. */
export async function pickWritableFolder(): Promise<DirectoryHandleLike | undefined> {
  try {
    return await pickers().showDirectoryPicker?.({ mode: 'readwrite' });
  } catch (error) {
    if (isAbort(error)) return undefined;
    throw error;
  }
}

export async function pickMapFile(): Promise<FileHandleLike | undefined> {
  try {
    return (await pickers().showOpenFilePicker?.({ types: MAP_FILE_TYPES }))?.[0];
  } catch (error) {
    if (isAbort(error)) return undefined;
    throw error;
  }
}

export async function pickSaveFile(suggestedName: string): Promise<FileHandleLike | undefined> {
  try {
    return await pickers().showSaveFilePicker?.({ suggestedName, types: C2M_FILE_TYPES });
  } catch (error) {
    if (isAbort(error)) return undefined;
    throw error;
  }
}

/** The map files under `root`, read as a folder pick reads them. */
export async function readFolderHandle(root: DirectoryHandleLike): Promise<MapTree> {
  const files = new Map<string, FileHandleLike>();
  const visit = async (directory: DirectoryHandleLike, prefix: string, depth: number): Promise<void> => {
    if (depth > DEFAULT_IMPORT_LIMITS.depth) throw new MapImportError('too-large', 'Map folder is too deep');
    for await (const entry of directory.values()) {
      if (files.size >= DEFAULT_IMPORT_LIMITS.entries) {
        throw new MapImportError('too-large', 'Too many files in the map folder');
      }
      if (entry.kind === 'directory') await visit(entry, `${prefix}${entry.name}/`, depth + 1);
      else files.set(`${prefix}${entry.name}`, entry);
    }
  };
  await visit(root, '', 0);
  return treeFromFolder(files.keys(), async (path) => {
    const handle = files.get(path);
    if (handle === undefined) throw new Error(`The folder lost ${path}`);
    return new Uint8Array(await (await handle.getFile()).arrayBuffer());
  });
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Writes each file under `root`, creating the folders on the way. */
export function folderDestination(root: DirectoryHandleLike): FolderDestination {
  return {
    kind: 'folder',
    name: root.name,
    async write(files: readonly ExportedFile[]): Promise<void> {
      const written: string[] = [];
      for (const file of files) {
        try {
          const segments = file.path.split('/');
          const leaf = segments.pop() ?? file.path;
          let directory = root;
          for (const segment of segments) {
            directory = await directory.getDirectoryHandle(segment, { create: true });
          }
          const handle = await directory.getFileHandle(leaf, { create: true });
          const writable = await handle.createWritable();
          await writable.write(file.bytes);
          await writable.close();
          written.push(file.path);
        } catch (error) {
          throw new PartialWriteError(written, file.path, files.length, reasonOf(error));
        }
      }
    },
  };
}

/** Writes the whole `.c2m` over `handle`, asking for write permission first when it was only opened. */
export function archiveDestination(handle: FileHandleLike): ArchiveDestination {
  return {
    kind: 'archive',
    name: handle.name,
    async write(bytes: Uint8Array): Promise<void> {
      if ((await handle.requestPermission?.({ mode: 'readwrite' })) === 'denied') {
        throw new Error(`No permission to write ${handle.name}`);
      }
      const writable = await handle.createWritable();
      await writable.write(bytes);
      await writable.close();
    },
  };
}
