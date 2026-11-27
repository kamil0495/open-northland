import type { MapTextLanguage } from '@open-northland/data';
import { emptyMission, type MissionOpcodeLine, type MissionView } from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node, setValue } from '../dom.js';
import { createOpcodeForm } from './opcode-form.js';
import { blankOpcode, isUnsupported, type OpcodeKind } from './opcodes.js';
import { createOpcodePalette } from './palette.js';
import type { MissionResources } from './resources.js';

export interface MissionFlowchart {
  readonly element: HTMLElement;
  update(
    mission: MissionView | null,
    index: number,
    missionChoices: readonly { readonly index: number; readonly label: string }[],
    editable: boolean,
    resources?: MissionResources | null,
    descriptionLanguage?: MapTextLanguage,
  ): void;
}

/**
 * Vertical block diagram for one mission: meta → successfullIf gate → goals → ordered results.
 * Edits go through `onChange` as a full {@link MissionView}.
 */
export function createMissionFlowchart(
  onChange: (mission: MissionView) => void,
  onDelete: () => void,
): MissionFlowchart {
  const element = node('div', 'ed-flow');
  const form = createOpcodeForm();
  const palette = createOpcodePalette();
  let mission: MissionView | null = null;
  let missionIndex = 0;
  let choices: readonly { readonly index: number; readonly label: string }[] = [];
  let editable = false;
  let resources: MissionResources | null = null;
  let descriptionLanguage: MapTextLanguage = 'eng';
  let selected: { kind: OpcodeKind; index: number } | null = null;
  let adding: OpcodeKind | null = null;

  const commit = (next: MissionView): void => {
    mission = next;
    onChange(next);
  };

  const selectLine = (kind: OpcodeKind, index: number): void => {
    selected = { kind, index };
    adding = null;
    palette.hide();
    render();
  };

  const openPalette = (kind: OpcodeKind): void => {
    adding = kind;
    selected = null;
    form.clear();
    palette.show(kind, (opcode) => {
      if (mission === null) return;
      const line = blankOpcode(kind, opcode);
      const next =
        kind === 'goal'
          ? { ...mission, goals: [...mission.goals, line] }
          : { ...mission, results: [...mission.results, line] };
      const index = kind === 'goal' ? next.goals.length - 1 : next.results.length - 1;
      commit(next);
      selected = { kind, index };
      adding = null;
      palette.hide();
      render();
    });
    render();
  };

  const moveLine = (kind: OpcodeKind, index: number, delta: number): void => {
    if (mission === null) return;
    const list = [...(kind === 'goal' ? mission.goals : mission.results)];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const [row] = list.splice(index, 1);
    if (row === undefined) return;
    list.splice(target, 0, row);
    commit(kind === 'goal' ? { ...mission, goals: list } : { ...mission, results: list });
    selected = { kind, index: target };
    render();
  };

  const removeLine = (kind: OpcodeKind, index: number): void => {
    if (mission === null) return;
    const list = (kind === 'goal' ? mission.goals : mission.results).filter((_, i) => i !== index);
    commit(kind === 'goal' ? { ...mission, goals: list } : { ...mission, results: list });
    selected = null;
    form.clear();
    render();
  };

  const block = (kind: OpcodeKind, line: MissionOpcodeLine, index: number): HTMLElement => {
    const copy = messages().editor.missions;
    const active = selected?.kind === kind && selected.index === index;
    const card = node('button', `ed-block ed-block-${kind}${active ? ' on' : ''}`);
    card.type = 'button';
    const title = node('div', 'ed-block-title', line.opcode);
    if (isUnsupported(kind, line.opcode)) title.append(node('span', 'ed-badge', copy.unsupported));
    card.append(title);
    if (line.args.length > 0) {
      card.append(node('div', 'ed-block-args', line.args.join(' · ')));
    }
    card.addEventListener('click', () => selectLine(kind, index));
    return card;
  };

  const connector = (): HTMLElement => node('div', 'ed-flow-connector');

  const render = (): void => {
    const copy = messages().editor.missions;
    element.replaceChildren();
    if (mission === null) {
      element.append(node('p', 'ed-muted', copy.pickOnCanvas));
      return;
    }
    const current = mission;

    const meta = node('div', 'ed-block ed-block-meta');
    meta.append(node('div', 'ed-block-title', formatMessage(copy.missionTitle, { index: missionIndex })));

    const name = node('input');
    name.type = 'text';
    name.maxLength = 30;
    name.ariaLabel = copy.debugName;
    name.disabled = !editable;
    setValue(name, current.debugName);
    name.addEventListener('change', () => commit({ ...current, debugName: name.value }));

    const description = node('textarea');
    description.rows = 3;
    description.ariaLabel = copy.description;
    description.disabled = !editable;
    setValue(description, current.description[descriptionLanguage] ?? '');
    description.addEventListener('change', () => {
      commit({
        ...current,
        description: { ...current.description, [descriptionLanguage]: description.value },
      });
    });

    const active = node('input');
    active.type = 'checkbox';
    active.checked = current.active;
    active.disabled = !editable;
    active.addEventListener('change', () => commit({ ...current, active: active.checked }));
    const activeLabel = node('label', 'ed-check');
    activeLabel.append(active, node('span', '', copy.active));

    const visible = node('input');
    visible.type = 'checkbox';
    visible.checked = current.visible;
    visible.disabled = !editable;
    visible.addEventListener('change', () => commit({ ...current, visible: visible.checked }));
    const visibleLabel = node('label', 'ed-check');
    visibleLabel.append(visible, node('span', '', copy.visible));

    const nameField = node('label', 'ed-field');
    nameField.append(node('span', '', copy.debugName), name);
    const descField = node('label', 'ed-field');
    descField.append(
      node('span', '', formatMessage(copy.descriptionLang, { language: descriptionLanguage })),
      description,
    );
    meta.append(nameField, descField, activeLabel, visibleLabel);

    if (editable) {
      const remove = node('button', 'ed-btn ed-btn-danger', copy.deleteMission);
      remove.type = 'button';
      remove.addEventListener('click', onDelete);
      meta.append(remove);
    }

    const gate = node('div', 'ed-block ed-block-gate');
    gate.append(node('div', 'ed-block-title', copy.successfullIf));
    const rule = node('select');
    rule.disabled = !editable;
    const rules = [
      [0, copy.rules.all],
      [1, copy.rules.any],
      [2, copy.rules.half],
      [3, copy.rules.none],
    ] as const;
    for (const [value, label] of rules) rule.append(new Option(label, String(value)));
    setValue(rule, String(current.successfullIf));
    rule.addEventListener('change', () => {
      commit({ ...current, successfullIf: Number.parseInt(rule.value, 10) || 0 });
    });
    gate.append(rule);

    element.append(meta, connector(), gate, connector());

    const goalsHead = node('div', 'ed-flow-section');
    goalsHead.append(node('h3', '', copy.goals));
    if (editable) {
      const add = node('button', 'ed-btn', copy.addGoal);
      add.type = 'button';
      add.addEventListener('click', () => openPalette('goal'));
      goalsHead.append(add);
    }
    element.append(goalsHead);
    if (current.goals.length === 0) {
      element.append(node('p', 'ed-muted', copy.noGoals));
    } else {
      current.goals.forEach((line, i) => {
        element.append(block('goal', line, i));
        if (i < current.goals.length - 1) element.append(connector());
      });
    }

    element.append(connector());
    const resultsHead = node('div', 'ed-flow-section');
    resultsHead.append(node('h3', '', copy.results));
    if (editable) {
      const add = node('button', 'ed-btn', copy.addResult);
      add.type = 'button';
      add.addEventListener('click', () => openPalette('result'));
      resultsHead.append(add);
    }
    element.append(resultsHead);
    if (current.results.length === 0) {
      element.append(node('p', 'ed-muted', copy.noResults));
    } else {
      current.results.forEach((line, i) => {
        element.append(block('result', line, i));
        if (i < current.results.length - 1) element.append(connector());
      });
    }

    if (adding !== null) {
      element.append(node('h3', '', adding === 'goal' ? copy.addGoal : copy.addResult), palette.element);
      palette.element.hidden = false;
    }

    if (selected !== null) {
      const list = selected.kind === 'goal' ? current.goals : current.results;
      const line = list[selected.index];
      if (line !== undefined) {
        const inspector = node('div', 'ed-flow-inspector');
        inspector.append(node('h3', '', formatMessage(copy.editLine, { opcode: line.opcode })));
        if (editable) {
          const tools = node('div', 'ed-flow-tools');
          const up = node('button', 'ed-btn', copy.moveUp);
          up.type = 'button';
          up.disabled = selected.index === 0;
          up.addEventListener('click', () => moveLine(selected!.kind, selected!.index, -1));
          const down = node('button', 'ed-btn', copy.moveDown);
          down.type = 'button';
          down.disabled = selected.index >= list.length - 1;
          down.addEventListener('click', () => moveLine(selected!.kind, selected!.index, 1));
          const drop = node('button', 'ed-btn ed-btn-danger', copy.removeLine);
          drop.type = 'button';
          drop.addEventListener('click', () => removeLine(selected!.kind, selected!.index));
          tools.append(up, down, drop);
          inspector.append(tools);
          form.bind(
            selected.kind,
            line,
            (next) => {
              const rows = [...list];
              rows[selected!.index] = next;
              commit(selected!.kind === 'goal' ? { ...current, goals: rows } : { ...current, results: rows });
            },
            choices,
            resources,
          );
          inspector.append(form.element);
        } else {
          form.clear();
        }
        element.append(inspector);
      }
    }
  };

  return {
    element,
    update(next, index, missionChoices, canEdit, nextResources = null, nextLanguage = 'eng') {
      mission = next;
      missionIndex = index;
      choices = missionChoices;
      editable = canEdit;
      resources = nextResources;
      descriptionLanguage = nextLanguage;
      if (next === null) {
        selected = null;
        adding = null;
        form.clear();
        palette.hide();
      } else if (
        selected !== null &&
        selected.index >= (selected.kind === 'goal' ? next.goals.length : next.results.length)
      ) {
        selected = null;
        form.clear();
      }
      render();
    },
  };
}

export { emptyMission };
