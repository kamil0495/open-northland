import {
  applyBriefingEdit,
  applyHeaderEdit,
  applyMissionEdit,
  type CellRegion,
  EditHistory,
  folderLayoutOf,
  type MapBriefingEdit,
  MapEditError,
  type MapHeaderEdit,
  type MapHeaderView,
  type MapMissionEdit,
  type MapMissionsView,
  type MapSource,
  type MapValidation,
  openMapSource,
  readMapHeader,
  readMapMissions,
  TerrainDocument,
  type TerrainPatch,
  type TerrainRules,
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
  readonly missions: MapMissionsView;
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

function withTerrainPatch(source: MapSource, patch: TerrainPatch): MapSource {
  return { ...source, terrain: [...(source.terrain ?? []), patch] };
}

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
  private missions: MapMissionsView | null = null;
  private validation: MapValidation | null = null;
  private validatedSource: MapSource | null = null;
  private refusal: string | null = null;
  private generation = 0;
  private document: TerrainDocument | null = null;
  private stopTerrainEvents: (() => void) | null = null;
  private readonly terrainListeners = new Set<(region: CellRegion) => void>();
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
    this.closeTerrain();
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
    this.applyEdit(label, (source) => applyHeaderEdit(source, edit));
  }

  /** One undoable mission-script step; same refusal path as {@link editHeader}. */
  editMissions(label: string, edit: MapMissionEdit): void {
    this.applyEdit(label, (source) => applyMissionEdit(source, edit));
  }

  /** One undoable briefing-block step (`text/<lang>/briefings/briefings.txt`). */
  editBriefing(label: string, edit: MapBriefingEdit): void {
    this.applyEdit(label, (source) => applyBriefingEdit(source, edit));
  }

  /**
   * The live terrain of the open map, read from its `map.dat` on first use; null with no map open. `rules`
   * say what each ground pattern is and are needed only by ground edits.
   */
  terrainDocument(rules: TerrainRules | null = null): TerrainDocument | null {
    const history = this.history;
    if (history === null) return null;
    if (this.document === null) {
      const document = TerrainDocument.open(history.current, rules);
      this.stopTerrainEvents = document.onChange((region) => {
        for (const listener of this.terrainListeners) listener(region);
      });
      this.document = document;
    }
    return this.document;
  }

  /** Calls `listener` with the cells every terrain change touches, stroke, undo or redo alike. */
  onTerrainChange(listener: (region: CellRegion) => void): () => void {
    this.terrainListeners.add(listener);
    return () => this.terrainListeners.delete(listener);
  }

  /** True while a stroke is being drawn: the map shown can lag the lanes until it ends. */
  get strokeOpen(): boolean {
    return this.document?.editing === true;
  }

  /** Ends the stroke begun on {@link terrainDocument} as one undoable step; a stroke that changed nothing records none. */
  endTerrainStroke(label: string): void {
    const patch = this.document?.commit() ?? null;
    if (patch === null) return;
    this.applyEdit(label, (source) => withTerrainPatch(source, patch));
  }

  private closeTerrain(): void {
    this.stopTerrainEvents?.();
    this.stopTerrainEvents = null;
    this.document = null;
  }

  private applyEdit(label: string, edit: (source: MapSource) => MapSource): void {
    const history = this.history;
    if (history === null) return;
    try {
      history.apply(label, edit);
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
    this.document?.seek(this.history.current.terrain ?? []);
    this.changed();
  }

  redo(): void {
    if (this.history?.redo() !== true) return;
    this.refusal = null;
    this.document?.seek(this.history.current.terrain ?? []);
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
    this.missions = readMapMissions(source);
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
    const missions = this.missions;
    if (history === null || header === null || missions === null) return;
    this.current = {
      folderName: this.folderName,
      source: history.current,
      header,
      missions,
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
