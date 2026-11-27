import { messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import {
  GOAL_GROUPS,
  GOAL_OTHER,
  isUnsupported,
  type OpcodeKind,
  RESULT_GROUPS,
  RESULT_OTHER,
} from './opcodes.js';

export interface OpcodePalette {
  readonly element: HTMLElement;
  show(kind: OpcodeKind, onPick: (opcode: string) => void): void;
  hide(): void;
}

type GroupCopy = ReturnType<typeof messages>['editor']['missions']['groups'];

function groupTitle(groups: GroupCopy, id: string): string {
  return id in groups ? groups[id as keyof GroupCopy] : id;
}

/** Searchable opcode list grouped for the mission flowchart's add action. */
export function createOpcodePalette(): OpcodePalette {
  const element = node('div', 'ed-palette');
  element.hidden = true;
  const search = node('input');
  search.type = 'search';
  const list = node('div', 'ed-palette-list');
  element.append(search, list);

  let onPick: ((opcode: string) => void) | null = null;
  let kind: OpcodeKind = 'goal';

  const render = (): void => {
    const copy = messages().editor.missions;
    search.placeholder = copy.paletteSearch;
    search.ariaLabel = copy.paletteSearch;
    const query = search.value.trim().toLowerCase();
    const groups = kind === 'goal' ? GOAL_GROUPS : RESULT_GROUPS;
    const other = kind === 'goal' ? GOAL_OTHER : RESULT_OTHER;
    list.replaceChildren();

    const addGroup = (id: string, opcodes: readonly string[]): void => {
      const matched = opcodes.filter((name) => query === '' || name.toLowerCase().includes(query));
      if (matched.length === 0) return;
      const box = node('div', 'ed-palette-group');
      box.append(node('h3', '', groupTitle(copy.groups, id)));
      for (const opcode of matched) {
        const button = node('button', 'ed-palette-item', opcode);
        button.type = 'button';
        if (isUnsupported(kind, opcode)) {
          button.append(node('span', 'ed-badge', copy.unsupported));
        }
        button.addEventListener('click', () => onPick?.(opcode));
        box.append(button);
      }
      list.append(box);
    };

    for (const group of groups) addGroup(group.id, group.opcodes);
    if (other.length > 0) addGroup('other', other);
  };

  search.addEventListener('input', render);

  return {
    element,
    show(nextKind, pick) {
      kind = nextKind;
      onPick = pick;
      search.value = '';
      element.hidden = false;
      render();
      search.focus();
    },
    hide() {
      onPick = null;
      element.hidden = true;
    },
  };
}
