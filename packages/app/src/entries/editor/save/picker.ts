import type { SaveFormat } from '@open-northland/map-editor';
import { desktopMapFiles } from '../../../view/platform/desktop-map-files.js';
import { desktopArchive, desktopFolder } from './desktop.js';
import { c2mDownload, zipDownload } from './download.js';
import {
  archiveDestination,
  folderDestination,
  fsaAvailable,
  pickSaveFile,
  pickWritableFolder,
} from './fsa.js';
import type { SaveDestination } from './origin.js';

/** Asks the author where a map is saved, in the way this host can write. */
export interface DestinationPicker {
  /** True where nothing can be written in place and every save is a download. */
  readonly downloadsOnly: boolean;
  /** The place for a map saved as `format`, or `null` when the dialog was dismissed. */
  choose(format: SaveFormat, name: string): Promise<SaveDestination | null>;
}

/** The desktop shell's dialogs, else the File System Access pickers, else downloads. */
export function platformPicker(): DestinationPicker {
  const shell = desktopMapFiles();
  if (shell !== null) {
    return {
      downloadsOnly: false,
      async choose(format, name) {
        if (format === 'c2m') {
          const chosen = await shell.chooseFile(`${name}.c2m`);
          return chosen.kind === 'chosen' ? desktopArchive(shell, chosen.target) : null;
        }
        const chosen = await shell.chooseFolder();
        return chosen.kind === 'chosen' ? desktopFolder(shell, chosen.target) : null;
      },
    };
  }
  if (fsaAvailable()) {
    return {
      downloadsOnly: false,
      async choose(format, name) {
        if (format === 'c2m') {
          const handle = await pickSaveFile(`${name}.c2m`);
          return handle === undefined ? null : archiveDestination(handle);
        }
        const root = await pickWritableFolder();
        return root === undefined ? null : folderDestination(root);
      },
    };
  }
  return {
    downloadsOnly: true,
    choose: async (format, name) => (format === 'c2m' ? c2mDownload(`${name}.c2m`) : zipDownload(name)),
  };
}
