import type { MapSource } from './source/source.js';

/** One change of the map: a pure function, so undo needs the previous value and no inverse. */
export type MapEdit = (source: MapSource) => MapSource;

interface Step {
  readonly label: string;
  readonly before: MapSource;
  readonly after: MapSource;
}

/** The map an editing session holds, with what it can undo and redo. */
export class EditHistory {
  private state: MapSource;
  private savedState: MapSource;
  private undoSteps: Step[] = [];
  private redoSteps: Step[] = [];

  /** `limit` bounds the undo stack; the oldest step is forgotten past it. */
  constructor(
    initial: MapSource,
    private readonly limit = 200,
  ) {
    this.state = initial;
    this.savedState = initial;
  }

  get current(): MapSource {
    return this.state;
  }

  /** Whether the map differs from the one last saved (or opened). */
  get dirty(): boolean {
    return this.state !== this.savedState;
  }

  /** The label of the step `undo` would take back. */
  get undoLabel(): string | undefined {
    return this.undoSteps.at(-1)?.label;
  }

  get redoLabel(): string | undefined {
    return this.redoSteps.at(-1)?.label;
  }

  /**
   * Applies `edit` as one undoable step and drops the redo stack. An edit that leaves the map as it was
   * records nothing. An edit that throws leaves the history untouched.
   */
  apply(label: string, edit: MapEdit): void {
    const before = this.state;
    const after = edit(before);
    if (after === before) return;
    this.undoSteps.push({ label, before, after });
    if (this.undoSteps.length > this.limit) this.undoSteps.shift();
    this.redoSteps = [];
    this.state = after;
  }

  undo(): boolean {
    const step = this.undoSteps.pop();
    if (step === undefined) return false;
    this.redoSteps.push(step);
    this.state = step.before;
    return true;
  }

  redo(): boolean {
    const step = this.redoSteps.pop();
    if (step === undefined) return false;
    this.undoSteps.push(step);
    this.state = step.after;
    return true;
  }

  /** Marks `source` as the saved map, as after writing it out; an edit made meanwhile stays unsaved. */
  markSaved(source: MapSource = this.state): void {
    this.savedState = source;
  }
}
