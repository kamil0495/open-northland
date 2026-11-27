import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import type { PaletteEntry } from '../preview/terrain-rules.js';
import { createGroundPanel, type GroundPanel } from './ground-panel.js';
import { createHeightPanel, type HeightPanel } from './height-panel.js';

export type TerrainTab = 'height' | 'ground';

export interface TerrainPanel {
  readonly element: HTMLElement;
  readonly height: HeightPanel;
  readonly ground: GroundPanel;
  tab(): TerrainTab;
}

/** The terrain tool's panel: a Height tab and a Ground tab, each with its own brush. */
export function createTerrainPanel(palette: readonly PaletteEntry[]): TerrainPanel {
  const copy = messages().editor.terrain;
  const height = createHeightPanel();
  const ground = createGroundPanel(palette);
  const element = node('div', 'ed-terrain');
  let current: TerrainTab = 'height';

  const heightTab = node('button', 'ed-btn on', copy.heightTab);
  const groundTab = node('button', 'ed-btn', copy.groundTab);
  heightTab.type = groundTab.type = 'button';
  const show = (tab: TerrainTab): void => {
    current = tab;
    heightTab.classList.toggle('on', tab === 'height');
    groundTab.classList.toggle('on', tab === 'ground');
    height.element.hidden = tab !== 'height';
    ground.element.hidden = tab !== 'ground';
  };
  heightTab.addEventListener('click', () => show('height'));
  groundTab.addEventListener('click', () => show('ground'));
  const tabs = node('div', 'ed-brush-tools ed-two');
  tabs.append(heightTab, groundTab);
  element.append(node('h2', '', copy.title), tabs, height.element, ground.element);
  show('height');
  return { element, height, ground, tab: () => current };
}
