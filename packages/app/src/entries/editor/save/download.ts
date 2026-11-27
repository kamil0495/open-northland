import type { ExportedFile } from '@open-northland/map-editor';
import { zipSync } from 'fflate';
import type { ArchiveDestination, FolderDestination } from './origin.js';

function download(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** A browser without a folder to write into hands the map over as a zip of its folder. */
export function zipDownload(folderName: string): FolderDestination {
  return {
    kind: 'folder',
    name: `${folderName}.zip`,
    download: true,
    write: async (files: readonly ExportedFile[]): Promise<void> => {
      download(
        `${folderName}.zip`,
        zipSync(Object.fromEntries(files.map((file) => [file.path, file.bytes]))),
      );
    },
  };
}

/** ...or as the `.c2m` itself. */
export function c2mDownload(fileName: string): ArchiveDestination {
  return {
    kind: 'archive',
    name: fileName,
    download: true,
    write: async (bytes: Uint8Array): Promise<void> => {
      download(fileName, bytes);
    },
  };
}
