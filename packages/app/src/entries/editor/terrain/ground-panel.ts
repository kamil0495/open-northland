import {
  BRUSH_RADIUS_MAX,
  BRUSH_RADIUS_MIN,
  type BrushShape,
  type GroundBrush,
  type GroundFamily,
} from '@open-northland/map-editor';
import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import type { PaletteEntry } from '../preview/terrain-rules.js';
import { shapeChoice, slider } from './controls.js';

export interface GroundPanel {
  readonly element: HTMLElement;
  /** The ground the author picked, or null with no content installed. */
  family(): GroundFamily | null;
  brush(): GroundBrush;
  resize(direction: 1 | -1): void;
}

/** The ground tools' controls: the palette, the brush's size and its shape. */
export function createGroundPanel(palette: readonly PaletteEntry[]): GroundPanel {
  const copy = messages().editor.terrain;
  const state = { shape: 'circle' as BrushShape, radius: 3 };
  let picked: GroundFamily | null = palette[0]?.family ?? null;
  const element = node('div', 'ed-terrain-ground');

  const list = node('div', 'ed-palette');
  const entries = new Map<GroundFamily, HTMLButtonElement>();
  for (const { family, colour } of palette) {
    const button = node('button', 'ed-btn ed-swatch-btn');
    button.type = 'button';
    const swatch = node('i', 'ed-swatch');
    swatch.style.background = colour;
    button.append(swatch, node('span', '', family.group.replace(/ all$/i, '')));
    button.addEventListener('click', () => {
      picked = family;
      for (const [other, el] of entries) el.classList.toggle('on', other === family);
    });
    entries.set(family, button);
    list.append(button);
  }
  if (picked !== null) entries.get(picked)?.classList.add('on');

  const size = slider(copy.size, BRUSH_RADIUS_MIN, BRUSH_RADIUS_MAX, state.radius, (v) => {
    state.radius = v;
  });
  element.append(
    node('h3', '', copy.palette),
    palette.length === 0 ? node('p', 'ed-notice warn', copy.noRules) : list,
    size.row,
    shapeChoice(state.shape, (shape) => {
      state.shape = shape;
    }),
    node('p', 'ed-hint', copy.hint),
    node('p', 'ed-notice warn', copy.groundNote),
  );
  return {
    element,
    family: () => picked,
    brush: () => ({ ...state }),
    resize(direction) {
      state.radius = Math.max(BRUSH_RADIUS_MIN, Math.min(BRUSH_RADIUS_MAX, state.radius + direction));
      size.set(state.radius);
    },
  };
}
