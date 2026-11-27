import type { BrushShape } from '@open-northland/map-editor';
import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';

export interface Slider {
  readonly row: HTMLElement;
  set(value: number): void;
}

/** A labelled range input that shows its value. */
export function slider(
  label: string,
  min: number,
  max: number,
  value: number,
  onInput: (value: number) => void,
): Slider {
  const input = node('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  const shown = node('b', '', String(value));
  input.addEventListener('input', () => {
    shown.textContent = input.value;
    onInput(Number(input.value));
  });
  const row = node('label', 'ed-slider');
  row.append(node('span', '', label), input, shown);
  return {
    row,
    set(next) {
      input.value = String(next);
      shown.textContent = String(next);
    },
  };
}

const SHAPES: readonly BrushShape[] = ['circle', 'square'];

/** The brush shape choice: two buttons, `initial` pressed. */
export function shapeChoice(initial: BrushShape, onChoose: (shape: BrushShape) => void): HTMLElement {
  const copy = messages().editor.terrain;
  const row = node('div', 'ed-brush-shapes');
  row.append(node('span', '', copy.shape));
  const buttons = new Map<BrushShape, HTMLButtonElement>();
  for (const shape of SHAPES) {
    const button = node('button', 'ed-btn', shape === 'circle' ? copy.circle : copy.square);
    button.type = 'button';
    button.addEventListener('click', () => {
      for (const [other, el] of buttons) el.classList.toggle('on', other === shape);
      onChoose(shape);
    });
    buttons.set(shape, button);
    row.append(button);
  }
  buttons.get(initial)?.classList.add('on');
  return row;
}
