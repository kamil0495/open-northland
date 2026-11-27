import {
  applyHeaderEdit,
  EditHistory,
  folderLayoutOf,
  MapEditError,
  type MapHeaderEdit,
  type MapHeaderView,
  type MapSource,
  type MapValidation,
  openMapSource,
  readMapHeader,
  validateMapSource,
} from '@open-northland/map-editor';
import type { MapTree } from '@open-northland/map-import';
import type { MapOrigin, SaveDestination } from './save/origin.js';

/** What the editor shows of the map it holds; replaced, never mutated, on every change. */
export interface EditorView {
  /** The folder the author picked, which titles a map whose header names none. */
  readonly folderName: string;
  readonly source: MapSource;
  readonly header: MapHeaderView;
  /** The importer's verdict on `source`, or on the previous map while the next one converts. */
  readonly validation: MapValidation | null;
  /** True while `validation` still describes an earlier map than `source`. */
  readonly validating: boolean;
  readonly dirty: boolean;
  /** What a plain Save does: the format and place the map came from, or was last saved to. */
  readonly origin: MapOrigin;
  /** The map as `origin` holds it, so a save can write only what changed; `null` when it holds none. */
  readonly held: MapSource | null;
  readonly undoLabel: string | undefined;
  readonly redoLabel: string | undefined;
  /** Why the last edit was turned down; the map stayed as it was. Cleared by the next change. */
  readonly refusal: string | null;
}

type Listener = (view: EditorView | null) => void;

/**
 * The map being edited, its history and the importer's verdict. The conversion behind the verdict is
 * asynchronous, so a result that arrives after a newer change is dropped.
 */
export class EditorSession {
  private history: EditHistory | null = null;
  private folderName = '';
  private origin: MapOrigin = { format: 'folder', destination: null };
  private held: MapSource | null = null;
  private header: MapHeaderView | null = null;
  private validation: MapValidation | null = null;
  private validatedSource: MapSource | null = null;
  private refusal: string | null = null;
  private generation = 0;
  private current: EditorView | null = null;
  private readonly listeners = new Set<Listener>();

  /** `validate` converts a source as the importer would, wherever the shell runs that. */
  constructor(private readonly validate: (source: MapSource) => Promise<MapValidation> = validateMapSource) {}

  get view(): EditorView | null {
    return this.current;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Opens the one map of `tree`; throws a {@link MapEditError} when it holds none or several. `from` and
   * `destination` say where it came from and whether a save can go back there.
   */
  open(
    folderName: string,
    tree: MapTree,
    from: 'folder' | 'archive' = 'folder',
    destination: SaveDestination | null = null,
  ): void {
    const source = openMapSource(tree);
    this.history = new EditHistory(source);
    this.folderName = folderName;
    this.origin = { format: from === 'archive' ? 'c2m' : folderLayoutOf(source), destination };
    this.held = destination === null ? null : source;
    this.validation = null;
    this.validatedSource = null;
    this.refusal = null;
    this.changed();
  }

  /** One undoable step. An edit the writer refuses leaves the map as it was and shows why. */
  editHeader(label: string, edit: MapHeaderEdit): void {
    const history = this.history;
    if (history === null) return;
    try {
      history.apply(label, (source) => applyHeaderEdit(source, edit));
    } catch (err) {
      if (!(err instanceof MapEditError)) throw err;
      this.refusal = err.message;
      this.publish();
      return;
    }
    this.refusal = null;
    this.changed();
  }

  undo(): void {
    if (this.history?.undo() !== true) return;
    this.refusal = null;
    this.changed();
  }

  redo(): void {
    if (this.history?.redo() !== true) return;
    this.refusal = null;
    this.changed();
  }

  /**
   * `source` was written to `origin`: it becomes the saved map, and a plain Save goes there from now on.
   * An edit made while it was written stays unsaved.
   */
  markSaved(source: MapSource, origin: MapOrigin): void {
    if (this.history === null) return;
    this.history.markSaved(source);
    this.origin = origin;
    this.held = origin.destination === null ? null : source;
    this.publish();
  }

  /** The map moved on: reread what is derived from it and convert it again. */
  private changed(): void {
    const history = this.history;
    if (history === null) return;
    const source = history.current;
    this.header = readMapHeader(source);
    this.publish();
    const generation = ++this.generation;
    const verdict = this.validate(source).catch(
      (err: unknown): MapValidation => ({
        problems: [{ severity: 'error', message: err instanceof Error ? err.message : String(err) }],
      }),
    );
    void verdict.then((validation) => {
      if (generation !== this.generation) return;
      this.validation = validation;
      this.validatedSource = source;
      this.publish();
    });
  }

  private publish(): void {
    const history = this.history;
    const header = this.header;
    if (history === null || header === null) return;
    this.current = {
      folderName: this.folderName,
      source: history.current,
      header,
      validation: this.validation,
      validating: this.validatedSource !== history.current,
      dirty: history.dirty,
      origin: this.origin,
      held: this.held,
      undoLabel: history.undoLabel,
      redoLabel: history.redoLabel,
      refusal: this.refusal,
    };
    for (const listener of this.listeners) listener(this.current);
  }
}
