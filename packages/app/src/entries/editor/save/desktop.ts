import type { ExportedFile } from '@open-northland/map-editor';
import type {
  DesktopMapFiles,
  DesktopMapTarget,
  DesktopWriteResult,
} from '../../../view/platform/desktop-map-files.js';
import {
  type ArchiveDestination,
  type FolderDestination,
  PartialWriteError,
  type SaveDestination,
} from './origin.js';

function check(result: DesktopWriteResult): void {
  if (result.kind === 'failed') {
    throw new PartialWriteError(result.written, result.failed, result.total, result.message);
  }
}

export function desktopFolder(files: DesktopMapFiles, target: DesktopMapTarget): FolderDestination {
  return {
    kind: 'folder',
    name: target.name,
    write: async (exported: readonly ExportedFile[]): Promise<void> => {
      check(await files.writeFolder(target.token, exported));
    },
  };
}

export function desktopArchive(files: DesktopMapFiles, target: DesktopMapTarget): ArchiveDestination {
  return {
    kind: 'archive',
    name: target.name,
    write: async (bytes: Uint8Array): Promise<void> => {
      check(await files.writeFile(target.token, bytes));
    },
  };
}

/** The place the shell remembered for a pick, as the editor writes to it. */
export function desktopDestination(
  files: DesktopMapFiles,
  kind: 'folder' | 'archive',
  target: DesktopMapTarget | undefined,
): SaveDestination | null {
  if (target === undefined) return null;
  return kind === 'folder' ? desktopFolder(files, target) : desktopArchive(files, target);
}
