import { type BrowserWindow, dialog, type IpcMainInvokeEvent, ipcMain } from 'electron';
import {
  CHOOSE_MAP_FILE_CHANNEL,
  CHOOSE_MAP_FOLDER_CHANNEL,
  OPEN_MAP_FILES_CHANNEL,
  WRITE_MAP_FILE_CHANNEL,
  WRITE_MAP_FOLDER_CHANNEL,
} from './channels.js';
import { createLocalMapPicker } from './local-input.js';
import {
  createMapTargets,
  type MapTarget,
  withMapFileExtension,
  writeMapArchive,
  writeMapFolder,
} from './save-targets.js';

type TargetChoice = { readonly kind: 'chosen'; readonly target: MapTarget } | { readonly kind: 'cancelled' };

/**
 * The map editor's file access: open a folder or `.c2m` the author picks and later write to the same
 * place, or to a folder or file picked for saving. The page names a place only by the token a dialog
 * handed it, and every write is bounded and stays below that place.
 */
export function registerMapFiles(win: BrowserWindow, fromGame: (event: IpcMainInvokeEvent) => boolean): void {
  const targets = createMapTargets();
  const refuse = (event: IpcMainInvokeEvent): void => {
    if (!fromGame(event)) throw new Error('Refused');
  };
  const picker = createLocalMapPicker(async (kind) => {
    const selected = await dialog.showOpenDialog(win, {
      properties: kind === 'folder' ? ['openDirectory', 'dontAddToRecent'] : ['openFile', 'dontAddToRecent'],
      ...(kind === 'folder' ? {} : { filters: [{ name: 'Maps', extensions: ['zip', 'rar', 'c2m', 'exe'] }] }),
    });
    return selected.canceled ? undefined : selected.filePaths[0];
  }, targets.rememberPick);
  win.on('closed', () => picker.cancel());

  ipcMain.handle(OPEN_MAP_FILES_CHANNEL, (event, kind: unknown) => {
    refuse(event);
    return picker.pick(kind);
  });
  ipcMain.handle(CHOOSE_MAP_FOLDER_CHANNEL, async (event): Promise<TargetChoice> => {
    refuse(event);
    const chosen = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'],
    });
    const path = chosen.canceled ? undefined : chosen.filePaths[0];
    return path === undefined
      ? { kind: 'cancelled' }
      : { kind: 'chosen', target: targets.remember(path, 'folder') };
  });
  ipcMain.handle(CHOOSE_MAP_FILE_CHANNEL, async (event, suggestedName: unknown): Promise<TargetChoice> => {
    refuse(event);
    if (typeof suggestedName !== 'string' || suggestedName.includes('\0')) throw new Error('Invalid name');
    const chosen = await dialog.showSaveDialog(win, {
      defaultPath: withMapFileExtension(suggestedName),
      filters: [{ name: 'Cultures map', extensions: ['c2m'] }],
      properties: ['showOverwriteConfirmation'],
    });
    return chosen.canceled || chosen.filePath === ''
      ? { kind: 'cancelled' }
      : { kind: 'chosen', target: targets.remember(withMapFileExtension(chosen.filePath), 'file') };
  });
  ipcMain.handle(WRITE_MAP_FOLDER_CHANNEL, (event, token: unknown, files: unknown) => {
    refuse(event);
    return writeMapFolder(targets.path(token, 'folder'), files);
  });
  ipcMain.handle(WRITE_MAP_FILE_CHANNEL, (event, token: unknown, bytes: unknown) => {
    refuse(event);
    return writeMapArchive(targets.path(token, 'file'), bytes);
  });
}
