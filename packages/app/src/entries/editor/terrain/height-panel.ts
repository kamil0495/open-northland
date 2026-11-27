import {
  BRUSH_RADIUS_MAX,
  BRUSH_RADIUS_MIN,
  BRUSH_STRENGTH_MAX,
  type BrushShape,
  type HeightBrush,
  type HeightToolKind,
} from '@open-northland/map-editor';
import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import { shapeChoice, slider } from './controls.js';

const TOOLS: readonly HeightToolKind[] = ['raise', 'lower', 'smooth', 'flatten', 'set'];
const HEIGHT_MAX = 255;

export interface HeightPanel {
  readonly element: HTMLElement;
  /** The brush as the author has set it now. */
  brush(): HeightBrush;
  /** One notch larger or smaller, from the wheel over the map. */
  resize(direction: 1 | -1): void;
}

/** The height tools' controls: which tool, the brush's size, strength and shape, and the height `Set` paints. */
export function createHeightPanel(): HeightPanel {
  const copy = messages().editor.terrain;
  const state = {
    tool: 'raise' as HeightToolKind,
    shape: 'circle' as BrushShape,
    radius: 5,
    strength: 5,
    target: 100,
  };
  const element = node('div', 'ed-terrain-height');

  const toolButtons = new Map<HeightToolKind, HTMLButtonElement>();
  const tools = node('div', 'ed-brush-tools');
  for (const kind of TOOLS) {
    const button = node('button', 'ed-btn', copy.tools[kind]);
    button.type = 'button';
    button.addEventListener('click', () => {
      state.tool = kind;
      for (const [other, el] of toolButtons) el.classList.toggle('on', other === kind);
    });
    toolButtons.set(kind, button);
    tools.append(button);
  }
  toolButtons.get(state.tool)?.classList.add('on');

  const size = slider(copy.size, BRUSH_RADIUS_MIN, BRUSH_RADIUS_MAX, state.radius, (v) => {
    state.radius = v;
  });
  const strength = slider(copy.strength, 1, BRUSH_STRENGTH_MAX, state.strength, (v) => {
    state.strength = v;
  });
  const target = slider(copy.target, 0, HEIGHT_MAX, state.target, (v) => {
    state.target = v;
  });

  element.append(
    tools,
    size.row,
    strength.row,
    target.row,
    shapeChoice(state.shape, (shape) => {
      state.shape = shape;
    }),
    node('p', 'ed-hint', copy.hint),
    node('p', 'ed-notice warn', copy.note),
  );
  return {
    element,
    brush: () => ({ ...state }),
    resize(direction) {
      state.radius = Math.max(BRUSH_RADIUS_MIN, Math.min(BRUSH_RADIUS_MAX, state.radius + direction));
      size.set(state.radius);
    },
  };
}
