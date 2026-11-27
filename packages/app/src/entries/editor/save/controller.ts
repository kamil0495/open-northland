import { type LostFeature, lostInFormat, type MapSource, type SaveFormat } from '@open-northland/map-editor';
import type { EditorView } from '../session.js';
import { acceptsFormat, type MapOrigin, type SaveDestination } from './origin.js';
import type { DestinationPicker } from './picker.js';
import { writeMap } from './write-map.js';

export type LossChoice = 'anyway' | 'opennorthland' | 'cancel';

/** The questions a save may ask the author. */
export interface SaveDialogs {
  /** The type to save as, starting from `current`; `null` when dismissed. */
  chooseFormat(current: SaveFormat, downloadsOnly: boolean): Promise<SaveFormat | null>;
  /** What to do when `format` would drop `lost`. */
  confirmLoss(format: SaveFormat, lost: readonly LostFeature[]): Promise<LossChoice>;
}

export type SaveOutcome =
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'saved'; readonly destination: SaveDestination }
  | { readonly kind: 'failed'; readonly error: unknown };

/** What the controller needs of the session. */
export interface SaveSession {
  readonly view: EditorView | null;
  markSaved(source: MapSource, origin: MapOrigin): void;
}

export interface SaveController {
  /** Writes to the origin in its format; asks where when the map has no origin to write back to. */
  save(): Promise<SaveOutcome>;
  /** Asks for a type and a place, then writes the whole map there. */
  saveAs(): Promise<SaveOutcome>;
}

/**
 * Save and Save as. Nothing reaches the disk before the author has answered every question, the map
 * stays unsaved unless the write finished, and a map that would lose its additions asks first.
 */
export function createSaveController(
  session: SaveSession,
  dialogs: SaveDialogs,
  picker: DestinationPicker,
): SaveController {
  /** The format to write, or `null` when the author cancels. May switch to `opennorthland`. */
  async function settleLoss(source: MapSource, format: SaveFormat): Promise<SaveFormat | null> {
    const lost = lostInFormat(source, format);
    if (lost.length === 0) return format;
    const choice = await dialogs.confirmLoss(format, lost);
    if (choice === 'cancel') return null;
    return choice === 'opennorthland' ? 'opennorthland' : format;
  }

  async function write(
    view: EditorView,
    format: SaveFormat,
    destination: SaveDestination,
    held: MapSource | null,
  ): Promise<SaveOutcome> {
    const source = view.source;
    try {
      await writeMap(source, format, destination, held);
    } catch (error) {
      return { kind: 'failed', error };
    }
    session.markSaved(source, { format, destination: destination.download === true ? null : destination });
    return { kind: 'saved', destination };
  }

  async function saveTo(view: EditorView, wanted: SaveFormat): Promise<SaveOutcome> {
    const format = await settleLoss(view.source, wanted);
    if (format === null) return { kind: 'cancelled' };
    const destination = await picker.choose(format, view.folderName);
    return destination === null ? { kind: 'cancelled' } : write(view, format, destination, null);
  }

  async function saveAs(): Promise<SaveOutcome> {
    const view = session.view;
    if (view === null) return { kind: 'cancelled' };
    const format = await dialogs.chooseFormat(view.origin.format, picker.downloadsOnly);
    return format === null ? { kind: 'cancelled' } : saveTo(view, format);
  }

  return {
    saveAs,
    async save() {
      const view = session.view;
      if (view === null) return { kind: 'cancelled' };
      const { format, destination } = view.origin;
      if (destination === null) return saveAs();
      const final = await settleLoss(view.source, format);
      if (final === null) return { kind: 'cancelled' };
      if (final === format) return write(view, format, destination, view.held);
      // The author chose to keep the additions: the same folder takes them, a `.c2m` cannot.
      if (acceptsFormat(destination, final)) return write(view, final, destination, null);
      const elsewhere = await picker.choose(final, view.folderName);
      return elsewhere === null ? { kind: 'cancelled' } : write(view, final, elsewhere, null);
    },
  };
}
