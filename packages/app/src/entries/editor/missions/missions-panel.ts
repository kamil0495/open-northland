import type { ContentSet, MapTextLanguage } from '@open-northland/data';
import {
  emptyMission,
  type MapBriefingEdit,
  type MapMissionEdit,
  type MissionView,
} from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import type { EditorView } from '../session.js';
import { createMissionCanvas } from './canvas.js';
import { createCutscenesPanel } from './cutscenes-panel.js';
import { createMissionFlowchart } from './flowchart.js';
import { missionResourcesOf } from './resources.js';

export interface MissionsPanel {
  /** Inspector in the right props column. */
  readonly element: HTMLElement;
  /** Cause-and-effect canvas mounted on the editor stage. */
  readonly canvas: HTMLElement;
  update(view: EditorView | null, content?: ContentSet | null, language?: MapTextLanguage): void;
  /** Refit the canvas after the missions tool is shown or the stage resizes. */
  relayout(): void;
}

/**
 * Missions tool: a stage canvas of activation chains, and a right-hand inspector for the selected
 * mission's meta, goals and results, plus cutscene pages.
 */
export function createMissionsPanel(
  onEdit: (label: string, edit: MapMissionEdit) => void,
  onBriefingEdit: (label: string, edit: MapBriefingEdit) => void,
  initialLanguage: MapTextLanguage,
): MissionsPanel {
  const element = node('div', 'ed-missions');
  const banner = node('div', 'ed-banner');
  const inspector = node('div', 'ed-missions-inspector');
  element.append(banner, inspector);

  let view: EditorView | null = null;
  let content: ContentSet | null = null;
  let language: MapTextLanguage = initialLanguage;
  let selected: number | null = null;

  const addMission = (): void => {
    if (view === null || !view.missions.editable) return;
    const copy = messages().editor.missions;
    const at = view.missions.missions.length;
    selected = at;
    onEdit(copy.edit.add, {
      kind: 'add',
      mission: { ...emptyMission(), debugName: `Mission ${at}` },
    });
  };

  const canvas = createMissionCanvas(addMission);
  const cutscenes = createCutscenesPanel(initialLanguage, onBriefingEdit);

  const flowchart = createMissionFlowchart(
    (mission) => {
      if (selected === null) return;
      const copy = messages().editor.missions;
      onEdit(formatMessage(copy.edit.mission, { index: selected }), {
        kind: 'set',
        index: selected,
        mission,
      });
    },
    () => {
      if (selected === null) return;
      const copy = messages().editor.missions;
      const index = selected;
      selected = null;
      onEdit(formatMessage(copy.edit.delete, { index }), { kind: 'remove', index });
    },
  );
  inspector.append(flowchart.element, cutscenes.element);

  const choicesOf = (
    missions: readonly MissionView[],
  ): readonly { readonly index: number; readonly label: string }[] =>
    missions.map((mission, index) => ({
      index,
      label: mission.debugName.trim() ? `#${index} ${mission.debugName}` : `#${index}`,
    }));

  const render = (): void => {
    const copy = messages().editor.missions;
    banner.replaceChildren();
    banner.hidden = true;

    if (view === null) {
      flowchart.update(null, 0, [], false, null, language);
      cutscenes.update(null, language, false);
      canvas.update([], null, () => {});
      return;
    }

    if (!view.missions.editable) {
      banner.hidden = false;
      banner.className = 'ed-banner warn';
      banner.append(node('strong', '', copy.packedTitle), node('div', '', copy.packedDetail));
    }

    if (selected !== null && selected >= view.missions.missions.length) {
      selected = view.missions.missions.length > 0 ? 0 : null;
    }
    if (selected === null && view.missions.missions.length > 0) selected = 0;

    const missions = view.missions.missions;
    const mission = selected === null ? null : (missions[selected] ?? null);
    const resources = missionResourcesOf(view.source, content, language);
    flowchart.update(
      mission,
      selected ?? 0,
      choicesOf(missions),
      view.missions.editable,
      resources,
      language,
    );
    cutscenes.update(view.source, language, view.missions.editable);
    canvas.update(missions, selected, (index) => {
      selected = index;
      render();
    });
  };

  return {
    element,
    canvas: canvas.element,
    update(next, nextContent = null, nextLanguage = language) {
      view = next;
      content = nextContent;
      language = nextLanguage;
      render();
    },
    relayout() {
      canvas.relayout();
    },
  };
}
