import { GroundStroke, type TerrainDocument } from '@open-northland/map-editor';
import type { CellPick, PointerTool } from '../preview/map-preview.js';
import type { GroundPanel } from './ground-panel.js';

export interface GroundToolHost {
  /** The live terrain, or null with no map open. */
  document(): TerrainDocument | null;
  /** Ends the stroke as one undoable step called `label`. */
  endStroke(label: string): void;
  label: string;
}

/** The brush of the ground panel as the pointer tool the map preview hands the left button to. */
export function createGroundTool(panel: GroundPanel, host: GroundToolHost): PointerTool {
  let stroke: GroundStroke | null = null;
  let last: CellPick | null = null;

  return {
    radius: () => panel.brush().radius,
    resize: (direction) => panel.resize(direction),
    down(cell) {
      const document = host.document();
      const family = panel.family();
      if (document === null || family === null) return;
      document.begin();
      stroke = new GroundStroke(document, family, panel.brush());
      last = cell;
      stroke.apply(cell.x, cell.y);
    },
    move(cell) {
      if (stroke === null || (last?.x === cell.x && last.y === cell.y)) return;
      last = cell;
      stroke.apply(cell.x, cell.y);
    },
    up() {
      if (stroke === null) return;
      stroke = null;
      last = null;
      host.endStroke(host.label);
    },
  };
}
