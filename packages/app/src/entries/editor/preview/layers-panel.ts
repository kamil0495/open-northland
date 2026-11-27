import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import type { LayerCounts, LayerVisibility } from './layers.js';

export interface LayersPanel {
  readonly element: HTMLElement;
  /** Shows how many objects of each kind the map holds; `null` hides the panel. */
  update(counts: LayerCounts | null): void;
}

const LAYER_KEYS = ['landscape', 'buildings', 'people', 'animalsAndVehicles'] as const;

/** One checkbox per kind of placed object, each saying how many the map has. */
export function createLayersPanel(
  initial: LayerVisibility,
  onChange: (next: LayerVisibility) => void,
): LayersPanel {
  const copy = messages().editor.layers;
  const element = node('div', 'ed-layers');
  element.hidden = true;
  element.append(node('b', '', copy.title));
  let visibility = initial;
  const rows = LAYER_KEYS.map((key) => {
    const box = node('input');
    box.type = 'checkbox';
    box.checked = visibility[key];
    box.addEventListener('change', () => {
      visibility = { ...visibility, [key]: box.checked };
      onChange(visibility);
    });
    const count = node('span', 'ed-layer-count');
    const label = node('label', 'ed-layer');
    label.append(box, node('span', '', copy[key]), count);
    element.append(label);
    return { key, box, count };
  });
  return {
    element,
    update(counts) {
      element.hidden = counts === null;
      if (counts === null) return;
      for (const { key, box, count } of rows) {
        count.textContent = String(counts[key]);
        box.disabled = counts[key] === 0;
      }
    },
  };
}
