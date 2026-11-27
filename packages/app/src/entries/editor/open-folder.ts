import { type MapTree, treeFromFolder } from '@open-northland/map-import';
import { pickDesktopMap } from '../../content/local-import/desktop.js';
import type { LocalMapInput } from '../../content/local-import/input.js';
import { localFilePicker } from '../../content/local-import/picker.js';
import { desktopMaps } from '../../view/platform/desktop-bridge.js';

/** A folder the author picked: its own name and the map files under it. */
export interface PickedFolder {
  readonly name: string;
  readonly tree: MapTree;
}

type PickedFolderInput = Extract<LocalMapInput, { readonly kind: 'folder' }>;

export async function treeOfFolder(input: PickedFolderInput): Promise<PickedFolder> {
  const files = new Map(input.files.map((item) => [item.path, item.file]));
  const tree = await treeFromFolder(files.keys(), async (path) => {
    const file = files.get(path);
    if (file === undefined) throw new Error(`Picked folder lost ${path}`);
    return new Uint8Array(await file.arrayBuffer());
  });
  return { name: input.name, tree };
}

async function folderFromInput(input: LocalMapInput): Promise<PickedFolder> {
  if (input.kind !== 'folder') throw new Error('Expected a folder');
  return treeOfFolder(input);
}

/**
 * Asks the author for a map folder: the desktop shell's native dialog, else the browser's folder
 * picker. A browser opens its picker only inside the click that asked, so call this from that handler.
 * A dismissed dialog reports nothing.
 */
export function pickMapFolder(
  onPicked: (folder: PickedFolder) => void,
  onFailed: (error: unknown) => void,
): void {
  const settle = (input: LocalMapInput): void => {
    folderFromInput(input).then(onPicked, onFailed);
  };
  if (desktopMaps() !== null) {
    pickDesktopMap('folder', new AbortController().signal).then(settle, (error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) onFailed(error);
    });
    return;
  }
  localFilePicker(true, settle, onFailed).click();
}
