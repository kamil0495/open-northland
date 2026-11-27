import { detectArchiveFormat, type MapTree, openArchive, treeFromFolder } from '@open-northland/map-import';
import wasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';
import type { LocalMapInput } from '../../content/local-import/input.js';
import { localFilePicker } from '../../content/local-import/picker.js';
import { desktopMapFiles } from '../../view/platform/desktop-map-files.js';
import { desktopDestination } from './save/desktop.js';
import {
  archiveDestination,
  folderDestination,
  fsaAvailable,
  isAbort,
  pickMapFile,
  pickWritableFolder,
  readFolderHandle,
} from './save/fsa.js';
import type { PickedMap } from './save/origin.js';

/** What the author opens: a folder of map files, or a single file (a `.c2m`, a zip or a rar). */
export type OpenKind = 'folder' | 'file';

/** The map files among iles, each read through ead. */
function treeOfFiles(files: ReadonlyMap<string, Blob | Uint8Array>): Promise<MapTree> {
  return treeFromFolder(files.keys(), async (path) => {
    const file = files.get(path);
    if (file === undefined) throw new Error(`Picked folder lost ${path}`);
    return file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  });
}

const unrarWasm = async (): Promise<ArrayBuffer> => (await fetch(wasmUrl)).arrayBuffer();

/** The map files of an archive's bytes, and whether it is a `.c2m`, which a save can write back over. */
async function openArchiveBytes(name: string, bytes: Uint8Array): Promise<{ tree: MapTree; c2m: boolean }> {
  const tree = await openArchive(bytes, { name, unrarWasm });
  return { tree, c2m: detectArchiveFormat(bytes) === 'c2m' };
}

const stem = (fileName: string): string => fileName.replace(/\.[^.]*$/, '');

async function fromLocalInput(input: LocalMapInput): Promise<PickedMap> {
  if (input.kind === 'folder') {
    return {
      name: input.name,
      tree: await treeOfFiles(new Map(input.files.map((item) => [item.path, item.file]))),
      from: 'folder',
      destination: null,
    };
  }
  const { tree } = await openArchiveBytes(input.name, new Uint8Array(await input.file.arrayBuffer()));
  return { name: stem(input.name), tree, from: 'archive', destination: null };
}

async function fromShell(
  kind: OpenKind,
  files: NonNullable<ReturnType<typeof desktopMapFiles>>,
): Promise<PickedMap | null> {
  const result = await files.open(kind === 'folder' ? 'folder' : 'archive');
  if (result.kind === 'cancelled') return null;
  if (result.kind === 'failed') throw new Error(result.message);
  const { input, target } = result;
  if (input.kind === 'folder') {
    const tree = await treeOfFiles(new Map(input.files.map((file) => [file.path, file.bytes])));
    return {
      name: input.name,
      tree,
      from: 'folder',
      destination: desktopDestination(files, 'folder', target),
    };
  }
  const opened = await openArchiveBytes(input.name, input.bytes);
  return {
    name: stem(input.name),
    tree: opened.tree,
    from: 'archive',
    destination: opened.c2m ? desktopDestination(files, 'archive', target) : null,
  };
}

async function fromHandles(kind: OpenKind): Promise<PickedMap | null> {
  if (kind === 'folder') {
    const root = await pickWritableFolder();
    if (root === undefined) return null;
    return {
      name: root.name,
      tree: await readFolderHandle(root),
      from: 'folder',
      destination: folderDestination(root),
    };
  }
  const handle = await pickMapFile();
  if (handle === undefined) return null;
  const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
  const opened = await openArchiveBytes(handle.name, bytes);
  return {
    name: stem(handle.name),
    tree: opened.tree,
    from: 'archive',
    destination: opened.c2m ? archiveDestination(handle) : null,
  };
}

/**
 * Asks the author for a map: the desktop shell's native dialog, else the browser's File System Access
 * pickers (which keep a way back for saving), else a plain file input (which cannot save in place). A
 * browser opens a picker only inside the click that asked, so call this from that handler. A dismissed
 * dialog reports nothing.
 */
export function pickMap(
  kind: OpenKind,
  onPicked: (map: PickedMap) => void,
  onFailed: (error: unknown) => void,
): void {
  const settle = (picked: PickedMap | null): void => {
    if (picked !== null) onPicked(picked);
  };
  const failed = (error: unknown): void => {
    if (!isAbort(error)) onFailed(error);
  };
  const files = desktopMapFiles();
  if (files !== null) {
    fromShell(kind, files).then(settle, failed);
    return;
  }
  if (fsaAvailable()) {
    fromHandles(kind).then(settle, failed);
    return;
  }
  localFilePicker(
    kind === 'folder',
    (input) => void fromLocalInput(input).then(settle, failed),
    failed,
  ).click();
}
