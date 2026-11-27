import { MISSION_PARAMS, type MissionParamKind } from '@open-northland/data';
import { type MissionOpcodeLine, paramKindsOf } from '@open-northland/map-editor';
import { messages } from '../../../i18n/index.js';
import { node, setValue } from '../dom.js';
import type { OpcodeKind } from './opcodes.js';
import type { MissionResources } from './resources.js';

export interface OpcodeForm {
  readonly element: HTMLElement;
  /** Rebinds the form to `line`; `onChange` receives the committed tokens. */
  bind(
    kind: OpcodeKind,
    line: MissionOpcodeLine,
    onChange: (line: MissionOpcodeLine) => void,
    missionChoices?: readonly { readonly index: number; readonly label: string }[],
    resources?: MissionResources | null,
  ): void;
  clear(): void;
}

type KindCopy = ReturnType<typeof messages>['editor']['missions']['kinds'];

function labelOf(kinds: KindCopy, kind: MissionParamKind): string {
  return kinds[kind];
}

function nameChoices(
  resources: MissionResources | null | undefined,
  param: MissionParamKind,
): readonly string[] {
  if (resources === null || resources === undefined) return [];
  switch (param) {
    case 'tribeName':
      return resources.tribes;
    case 'jobName':
      return resources.jobs;
    case 'goodName':
      return resources.goods;
    case 'vehicleTypeName':
      return resources.vehicles;
    case 'houseTypeName':
    case 'houseName':
      return resources.houses;
    case 'landscapeName':
      return resources.landscapes;
    default:
      return [];
  }
}

function bindSelect(
  select: HTMLSelectElement,
  value: string,
  options: readonly { readonly value: string; readonly label: string }[],
): void {
  for (const option of options) select.append(new Option(option.label, option.value));
  setValue(select, value);
  if (select.selectedIndex < 0 && value !== '') {
    select.append(new Option(value, value));
    select.value = value;
  }
}

/**
 * A form whose fields follow one opcode's parameter kinds. Id and name parameters use resource
 * pickers when a catalogue is available; otherwise they fall back to free text / numbers.
 */
export function createOpcodeForm(): OpcodeForm {
  const element = node('div', 'ed-opcode-form');
  let generation = 0;

  const clear = (): void => {
    generation++;
    element.replaceChildren();
  };

  const bind = (
    kind: OpcodeKind,
    line: MissionOpcodeLine,
    onChange: (next: MissionOpcodeLine) => void,
    missionChoices: readonly { readonly index: number; readonly label: string }[] = [],
    resources: MissionResources | null = null,
  ): void => {
    const gen = ++generation;
    element.replaceChildren();
    const copy = messages().editor.missions;
    const params = paramKindsOf(kind, line.opcode);
    if (params.length === 0) {
      element.append(node('p', 'ed-muted', copy.noParams));
      return;
    }

    const args = [...line.args];
    const ensure = (at: number, width: number): void => {
      while (args.length < at + width) args.push('0');
    };

    const commit = (): void => {
      if (gen !== generation) return;
      onChange({ opcode: line.opcode, args: [...args] });
    };

    let at = 0;
    for (const param of params) {
      const width = MISSION_PARAMS[param].tokens;
      ensure(at, width);
      const row = node('label', 'ed-field');
      row.append(node('span', '', labelOf(copy.kinds, param)));

      if (param === 'point') {
        const hx = node('input');
        hx.type = 'number';
        hx.step = '1';
        const hy = node('input');
        hy.type = 'number';
        hy.step = '1';
        setValue(hx, args[at] ?? '0');
        setValue(hy, args[at + 1] ?? '0');
        const pair = node('div', 'ed-point');
        pair.append(hx, hy);
        row.append(pair);
        const write = (): void => {
          args[at] = hx.value === '' ? '0' : hx.value;
          args[at + 1] = hy.value === '' ? '0' : hy.value;
          commit();
        };
        hx.addEventListener('change', write);
        hy.addEventListener('change', write);
      } else if (
        param === 'builtFlag' ||
        param === 'flag' ||
        param === 'replayFlag' ||
        param === 'captainFlag'
      ) {
        const box = node('input');
        box.type = 'checkbox';
        box.checked = (args[at] ?? '0') !== '0';
        row.append(box);
        box.addEventListener('change', () => {
          args[at] = box.checked ? '1' : '0';
          commit();
        });
      } else if (param === 'diplomacyName') {
        const select = node('select');
        for (const state of ['friend', 'neutral', 'enemy'] as const) {
          select.append(new Option(copy.diplomacy[state], state));
        }
        const raw = (args[at] ?? 'friend').toLowerCase();
        select.value = raw === '1' ? 'friend' : raw === '2' ? 'neutral' : raw === '3' ? 'enemy' : raw;
        if (select.selectedIndex < 0) select.value = 'friend';
        row.append(select);
        select.addEventListener('change', () => {
          args[at] = select.value;
          commit();
        });
      } else if (param === 'missionIndex' && missionChoices.length > 0) {
        const select = node('select');
        bindSelect(
          select,
          args[at] ?? '0',
          missionChoices.map((choice) => ({ value: String(choice.index), label: choice.label })),
        );
        row.append(select);
        select.addEventListener('change', () => {
          args[at] = select.value;
          commit();
        });
      } else if (param === 'stringId' && (resources?.strings.length ?? 0) > 0) {
        const select = node('select');
        bindSelect(select, args[at] ?? '0', [
          { value: '-1', label: copy.stringNone },
          ...resources!.strings.map((entry) => ({
            value: String(entry.id),
            label: entry.preview === '' ? `#${entry.id}` : `#${entry.id} — ${entry.preview}`,
          })),
        ]);
        row.append(select);
        select.addEventListener('change', () => {
          args[at] = select.value;
          commit();
        });
      } else if (param === 'cutsceneId' && (resources?.cutscenes.length ?? 0) > 0) {
        const select = node('select');
        bindSelect(
          select,
          args[at] ?? '0',
          resources!.cutscenes.map((entry) => ({ value: String(entry.id), label: entry.label })),
        );
        row.append(select);
        select.addEventListener('change', () => {
          args[at] = select.value;
          commit();
        });
      } else if (
        param === 'tribeName' ||
        param === 'jobName' ||
        param === 'goodName' ||
        param === 'vehicleTypeName' ||
        param === 'houseTypeName' ||
        param === 'houseName' ||
        param === 'landscapeName'
      ) {
        const choices = nameChoices(resources, param);
        if (choices.length > 0) {
          const select = node('select');
          bindSelect(
            select,
            args[at] ?? '',
            choices.map((name) => ({ value: name, label: name })),
          );
          row.append(select);
          select.addEventListener('change', () => {
            args[at] = select.value;
            commit();
          });
        } else {
          const input = node('input');
          input.type = 'text';
          input.placeholder = copy.namePlaceholder;
          setValue(input, args[at] ?? '');
          row.append(input);
          input.addEventListener('change', () => {
            args[at] = input.value.trim();
            commit();
          });
        }
      } else {
        const input = node('input');
        input.type = 'number';
        input.step = '1';
        setValue(input, args[at] ?? '0');
        row.append(input);
        input.addEventListener('change', () => {
          args[at] = input.value === '' ? '0' : input.value;
          commit();
        });
      }

      element.append(row);
      at += width;
    }
  };

  return { element, bind, clear };
}
