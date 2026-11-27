import { HeightStroke, type TerrainDocument } from '@open-northland/map-editor';
import type { CellPick, PointerTool } from '../preview/map-preview.js';
import type { HeightPanel } from './height-panel.js';

/** A held brush keeps working while the pointer rests, at this pace. */
const HOLD_INTERVAL_MS = 40;
/** The first application of a stroke counts as this much held time, so a click already does something. */
const FIRST_STEP_SECONDS = 0.05;
/** Longest held time one application counts, so a stalled frame does not leap. */
const MAX_STEP_SECONDS = 0.1;

export interface HeightToolHost {
  /** The live terrain, or null with no map open. */
  document(): TerrainDocument | null;
  /** Ends the stroke as one undoable step called `label`. */
  endStroke(label: string): void;
  /** What the undo button says for a stroke of `tool`. */
  label(tool: string): string;
}

/** The brush of the height panel as the pointer tool the map preview hands the left button to. */
export function createHeightTool(panel: HeightPanel, host: HeightToolHost): PointerTool {
  let stroke: HeightStroke | null = null;
  let tool = '';
  let last: CellPick | null = null;
  let clock = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const step = (seconds: number): void => {
    if (stroke === null || last === null) return;
    stroke.apply(last.x, last.y, Math.min(MAX_STEP_SECONDS, seconds));
  };
  const tick = (): void => {
    const now = performance.now();
    step((now - clock) / 1000);
    clock = now;
  };

  return {
    radius: () => panel.brush().radius,
    resize: (direction) => panel.resize(direction),
    down(cell) {
      const document = host.document();
      if (document === null) return;
      const brush = panel.brush();
      document.begin();
      stroke = new HeightStroke(document, brush);
      tool = brush.tool;
      last = cell;
      step(FIRST_STEP_SECONDS);
      clock = performance.now();
      timer = setInterval(tick, HOLD_INTERVAL_MS);
    },
    move(cell) {
      if (stroke === null) return;
      last = cell;
      tick();
    },
    up() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      if (stroke === null) return;
      stroke = null;
      last = null;
      host.endStroke(host.label(tool));
    },
  };
}
