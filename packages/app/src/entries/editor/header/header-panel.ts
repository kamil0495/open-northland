import { MAP_TEXT_LANGUAGES, MAP_TYPE, type MapTextLanguage } from '@open-northland/data';
import type { MapHeaderEdit } from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node, setValue } from '../dom.js';
import type { EditorView } from '../session.js';
import { musicChoices } from './music-names.js';

type TextField = 'name' | 'description';

const KEEP_TYPES = 'keep';
const NO_MUSIC = '';

type MapTypeLabel = keyof ReturnType<typeof messages>['editor']['header']['mapTypes'];

const MAP_TYPE_LABELS: readonly (readonly [number, MapTypeLabel])[] = [
  [MAP_TYPE.SINGLE_PLAYER_CAMPAIGN, 'singlePlayerCampaign'],
  [MAP_TYPE.SINGLE_PLAYER_FREE, 'singlePlayerFree'],
  [MAP_TYPE.SINGLE_PLAYER_DEMO, 'singlePlayerDemo'],
  [MAP_TYPE.MULTI_PLAYER_FREE, 'multiPlayerFree'],
  [MAP_TYPE.USER_SINGLE_PLAYER_FREE, 'userSinglePlayer'],
  [MAP_TYPE.USER_MULTI_PLAYER_FREE, 'userMultiPlayer'],
];

export interface HeaderPanel {
  readonly element: HTMLElement;
  update(view: EditorView | null): void;
}

interface TextEditor {
  readonly tabs: HTMLElement;
  readonly control: HTMLInputElement | HTMLTextAreaElement;
  readonly hint: HTMLElement;
  language: MapTextLanguage;
}

/**
 * The header form: name, description, music and listing of the open map. Each control writes one edit
 * when the author commits it. A refused edit leaves the typed text in its field with the reason under it
 * until the map changes again.
 */
export function createHeaderPanel(
  initialLanguage: MapTextLanguage,
  onEdit: (label: string, edit: MapHeaderEdit) => void,
): HeaderPanel {
  const copy = messages().editor;
  const element = node('div');
  const banner = node('div');
  const form = node('div');
  element.append(banner, form);

  const textEditor = (field: TextField): TextEditor => {
    const tabs = node('div', 'ed-tabs');
    const control = field === 'name' ? node('input') : node('textarea');
    if (control instanceof HTMLInputElement) control.type = 'text';
    const hint = node('span', 'ed-hint');
    return { tabs, control, hint, language: initialLanguage };
  };
  const editors: Record<TextField, TextEditor> = {
    name: textEditor('name'),
    description: textEditor('description'),
  };
  let lastField: TextField | 'music' | 'listing' | 'multiplayerOnly' | null = null;
  let view: EditorView | null = null;

  const group = (title: string, ...children: HTMLElement[]): HTMLElement => {
    const box = node('div', 'ed-group');
    box.append(node('h2', '', title), ...children);
    return box;
  };

  for (const field of ['name', 'description'] as const) {
    const editor = editors[field];
    const label = field === 'name' ? copy.header.name : copy.header.description;
    editor.control.ariaLabel = label;
    for (const language of MAP_TEXT_LANGUAGES) {
      const tab = node('button', 'ed-tab', language);
      tab.type = 'button';
      tab.dataset.language = language;
      tab.addEventListener('click', () => {
        editor.language = language;
        update(view);
      });
      editor.tabs.append(tab);
    }
    editor.control.addEventListener('change', () => {
      lastField = field;
      const text = { [editor.language]: editor.control.value };
      const label = formatMessage(field === 'name' ? copy.edit.name : copy.edit.description, {
        language: editor.language,
      });
      onEdit(label, field === 'name' ? { name: text } : { description: text });
    });
  }

  const music = node('select');
  music.ariaLabel = copy.header.music;
  music.append(new Option(copy.header.musicNotSet, NO_MUSIC));
  for (const { code, label } of musicChoices()) music.append(new Option(label, String(code)));
  music.addEventListener('change', () => {
    lastField = 'music';
    onEdit(copy.edit.music, { musicType: music.value === NO_MUSIC ? null : Number(music.value) });
  });

  const listing = node('select');
  listing.ariaLabel = copy.header.listedAs;
  const listingHint = node('span', 'ed-hint');
  listing.addEventListener('change', () => {
    if (listing.value === KEEP_TYPES) return;
    lastField = 'listing';
    onEdit(copy.edit.listing, { mapTypes: [Number(listing.value)] });
  });

  const multiplayerOnly = node('input');
  multiplayerOnly.type = 'checkbox';
  multiplayerOnly.addEventListener('change', () => {
    lastField = 'multiplayerOnly';
    onEdit(copy.edit.multiplayerOnly, { multiplayerOnly: multiplayerOnly.checked });
  });
  const multiplayerLabel = node('label', 'ed-check');
  multiplayerLabel.append(multiplayerOnly, node('span', '', copy.header.multiplayerOnly));

  const fieldBox = (...children: HTMLElement[]): HTMLElement => {
    const box = node('div', 'ed-field');
    box.append(...children);
    return box;
  };
  form.append(
    group(copy.header.name, editors.name.tabs, fieldBox(editors.name.control, editors.name.hint)),
    group(
      copy.header.description,
      editors.description.tabs,
      fieldBox(editors.description.control, editors.description.hint),
    ),
    group(copy.header.music, fieldBox(music)),
    group(copy.header.listedAs, fieldBox(listing, listingHint), multiplayerLabel),
  );

  function update(next: EditorView | null): void {
    view = next;
    form.hidden = next === null;
    banner.replaceChildren();
    if (next === null) return;
    const { header, refusal, validation } = next;
    form.classList.toggle('ed-locked', !header.editable);
    if (!header.editable) {
      const notice = node('div', 'ed-notice warn');
      notice.append(node('b', '', `${copy.header.packedTitle} `), copy.header.packedDetail);
      banner.append(notice);
    } else if (validation !== null && validation.map === undefined) {
      banner.append(node('div', 'ed-notice err', copy.problems.failedBanner));
    }

    for (const field of ['name', 'description'] as const) {
      const editor = editors[field];
      const texts = header[field];
      for (const tab of editor.tabs.children) {
        const language = (tab as HTMLElement).dataset.language as MapTextLanguage;
        tab.classList.toggle('on', language === editor.language);
        tab.classList.toggle('has', texts[language] !== undefined);
      }
      const refused = refusal !== null && lastField === field;
      editor.control.classList.toggle('invalid', refused);
      if (!refused) setValue(editor.control, texts[editor.language] ?? '');
      editor.hint.classList.toggle('err', refused);
      editor.hint.textContent = refused
        ? refusal
        : field === 'description'
          ? copy.header.descriptionHint
          : texts[editor.language] === undefined
            ? formatMessage(copy.header.nameMissing, { language: editor.language })
            : formatMessage(copy.header.nameWritten, { language: editor.language, id: header.nameStringId });
    }

    setValue(music, header.musicType === undefined ? NO_MUSIC : String(header.musicType));
    const several = header.mapTypes.length !== 1;
    const typeName = (code: number): string => {
      const key = MAP_TYPE_LABELS.find(([known]) => known === code)?.[1];
      return key === undefined ? String(code) : copy.header.mapTypes[key];
    };
    listing.replaceChildren(
      ...(several
        ? [
            new Option(
              header.mapTypes.length === 0
                ? copy.header.listedNone
                : formatMessage(copy.header.listedSeveral, {
                    types: header.mapTypes.map(typeName).join(' + '),
                  }),
              KEEP_TYPES,
            ),
          ]
        : []),
      ...MAP_TYPE_LABELS.map(
        ([code, key]) => new Option(`${code} - ${copy.header.mapTypes[key]}`, String(code)),
      ),
    );
    listing.value = several ? KEEP_TYPES : String(header.mapTypes[0]);
    listingHint.textContent = several ? copy.header.listedSeveralHint : '';
    multiplayerOnly.checked = header.multiplayerOnly;
  }

  update(null);
  return { element, update };
}
