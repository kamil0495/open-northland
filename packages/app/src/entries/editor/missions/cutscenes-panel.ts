import { MAP_TEXT_LANGUAGES, type MapTextLanguage } from '@open-northland/data';
import {
  listCutscenePages,
  type MapBriefingEdit,
  type MapSource,
  readCutscene,
} from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node, setValue } from '../dom.js';

export interface CutscenesPanel {
  readonly element: HTMLElement;
  update(source: MapSource | null, language: MapTextLanguage, editable: boolean): void;
}

/**
 * Lists the map's `NNNN.hlt` cutscene pages and edits the labelled `briefings.txt` blocks each page
 * includes.
 */
export function createCutscenesPanel(
  initialLanguage: MapTextLanguage,
  onEdit: (label: string, edit: MapBriefingEdit) => void,
): CutscenesPanel {
  const element = node('div', 'ed-cutscenes');
  let source: MapSource | null = null;
  let language = initialLanguage;
  let selectedId: number | null = null;
  let editable = false;

  const render = (): void => {
    const copy = messages().editor.missions;
    element.replaceChildren();
    element.append(node('h3', '', copy.cutscenesTitle));

    if (source === null) {
      element.append(node('p', 'ed-muted', copy.noMap));
      return;
    }

    const pages = listCutscenePages(source);
    if (pages.length === 0) {
      element.append(node('p', 'ed-muted', copy.noCutscenes));
      return;
    }

    if (selectedId === null || !pages.some((page) => page.id === selectedId)) {
      selectedId = pages[0]!.id;
    }

    const picker = node('select');
    for (const page of pages) {
      const langs = page.languages.join(', ');
      picker.append(new Option(`#${page.id} (${langs})`, String(page.id)));
    }
    setValue(picker, String(selectedId));
    picker.addEventListener('change', () => {
      selectedId = Number.parseInt(picker.value, 10);
      render();
    });
    const pickField = node('label', 'ed-field');
    pickField.append(node('span', '', copy.cutscenePage), picker);
    element.append(pickField);

    const page = pages.find((entry) => entry.id === selectedId);
    if (page === undefined) return;

    const langTabs = node('div', 'ed-tabs');
    for (const lang of MAP_TEXT_LANGUAGES) {
      if (!page.languages.includes(lang)) continue;
      const tab = node('button', `ed-tab${lang === language ? ' on' : ''}`, lang);
      tab.type = 'button';
      tab.addEventListener('click', () => {
        language = lang;
        render();
      });
      langTabs.append(tab);
    }
    if (!page.languages.includes(language) && page.languages[0] !== undefined) {
      language = page.languages[0];
    }
    element.append(langTabs);

    const view = readCutscene(source, language, selectedId);
    if (view === null) {
      element.append(node('p', 'ed-muted', copy.cutsceneMissing));
      return;
    }
    if (!view.editable) {
      element.append(node('p', 'ed-muted', copy.cutscenePacked));
    }
    if (view.blocks.length === 0) {
      element.append(node('p', 'ed-muted', copy.cutsceneNoBlocks));
      return;
    }

    for (const block of view.blocks) {
      const field = node('label', 'ed-field');
      field.append(node('span', '', formatMessage(copy.cutsceneBlock, { label: block.label })));
      const area = node('textarea');
      area.rows = 4;
      area.disabled = !editable || !view.editable;
      setValue(area, block.text);
      area.addEventListener('change', () => {
        onEdit(formatMessage(copy.edit.cutscene, { id: selectedId!, label: block.label }), {
          language,
          label: block.label,
          text: area.value,
        });
      });
      field.append(area);
      element.append(field);
    }
  };

  return {
    element,
    update(next, nextLanguage, canEdit) {
      source = next;
      language = nextLanguage;
      editable = canEdit;
      render();
    },
  };
}
