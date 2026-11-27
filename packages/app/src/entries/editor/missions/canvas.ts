import { type MissionEdge, type MissionView, missionEdgesOf } from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import {
  layoutMissionGraph,
  MISSION_LAYOUT_STYLES,
  MISSION_NODE_H,
  MISSION_NODE_W,
  type MissionLayoutStyle,
  missionEdgeFlowsReversed,
} from './layout.js';

export interface MissionCanvas {
  readonly element: HTMLElement;
  update(missions: readonly MissionView[], selected: number | null, onSelect: (index: number) => void): void;
  /** Call when the host shows or resizes the canvas so fit-to-view can use the real size. */
  relayout(): void;
}

/** Always drawn: activation, visibility and done-join pipelines. Other checks when selected. */
const ALWAYS: ReadonlySet<MissionEdge['kind']> = new Set([
  'ActivateMission',
  'DeactivateMission',
  'SetVisible',
  'IsMissionDone',
]);

/**
 * Pan/zoom canvas of mission blocks linked by activation and visibility edges so authors can follow
 * cause and effect left to right from every start.
 */
export function createMissionCanvas(onAdd: () => void): MissionCanvas {
  const element = node('div', 'ed-mission-canvas');
  const toolbar = node('div', 'ed-mission-canvas-toolbar');
  const viewport = node('div', 'ed-mission-canvas-viewport');
  const world = node('div', 'ed-mission-canvas-world');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ed-mission-canvas-edges');
  const nodesLayer = node('div', 'ed-mission-canvas-nodes');
  world.append(svg, nodesLayer);
  viewport.append(world);
  element.append(toolbar, viewport);

  let missions: readonly MissionView[] = [];
  let selected: number | null = null;
  let onSelect: (index: number) => void = () => {};
  let edges: MissionEdge[] = [];
  let layoutStyle: MissionLayoutStyle = 'flow';
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let fitted = false;

  const applyTransform = (): void => {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  };

  const fit = (): boolean => {
    const layout = layoutMissionGraph(missions, edges, layoutStyle);
    const rect = viewport.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40 || missions.length === 0) return false;
    const pad = 20;
    const sx = (rect.width - pad * 2) / Math.max(layout.width, 1);
    const sy = (rect.height - pad * 2) / Math.max(layout.height, 1);
    scale = Math.min(1, Math.max(0.12, Math.min(sx, sy)));
    panX = pad + (rect.width - pad * 2 - layout.width * scale) / 2;
    panY = pad + (rect.height - pad * 2 - layout.height * scale) / 2;
    applyTransform();
    fitted = true;
    return true;
  };

  const edgeClass = (kind: MissionEdge['kind']): string => {
    switch (kind) {
      case 'ActivateMission':
        return 'ed-mission-edge activate';
      case 'DeactivateMission':
        return 'ed-mission-edge deactivate';
      case 'SetVisible':
        return 'ed-mission-edge visible';
      case 'IsMissionDone':
        return 'ed-mission-edge done';
      default:
        return 'ed-mission-edge check';
    }
  };

  const edgeTip = (kind: MissionEdge['kind']): string => {
    switch (kind) {
      case 'ActivateMission':
        return 'activate';
      case 'DeactivateMission':
        return 'deactivate';
      case 'SetVisible':
        return 'visible';
      case 'IsMissionDone':
        return 'done';
      default:
        return 'check';
    }
  };

  const render = (): void => {
    const copy = messages().editor.missions;
    toolbar.replaceChildren();
    const title = node('div', 'ed-mission-canvas-title', copy.canvasTitle);

    const layoutSelect = node('select');
    layoutSelect.ariaLabel = copy.layoutStyle;
    for (const style of MISSION_LAYOUT_STYLES) {
      layoutSelect.append(new Option(copy.layouts[style], style));
    }
    layoutSelect.value = layoutStyle;
    layoutSelect.addEventListener('change', () => {
      layoutStyle = layoutSelect.value as MissionLayoutStyle;
      fitted = false;
      render();
    });

    const legend = node('div', 'ed-mission-legend');
    legend.append(
      node('span', 'ed-mission-legend-item activate', copy.legendActivate),
      node('span', 'ed-mission-legend-item done', copy.legendDone),
      node('span', 'ed-mission-legend-item visible', copy.legendVisible),
      node('span', 'ed-mission-legend-item deactivate', copy.legendDeactivate),
    );

    const fitBtn = node('button', 'ed-btn', copy.fitView);
    fitBtn.type = 'button';
    fitBtn.addEventListener('click', () => {
      fitted = false;
      fit();
    });
    const addBtn = node('button', 'ed-btn primary', copy.addMission);
    addBtn.type = 'button';
    addBtn.addEventListener('click', onAdd);
    toolbar.append(title, layoutSelect, legend, node('span', 'ed-spacer'), fitBtn, addBtn);

    nodesLayer.replaceChildren();
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    if (missions.length === 0) {
      world.style.width = '100%';
      world.style.height = '100%';
      nodesLayer.append(node('p', 'ed-mission-canvas-empty', copy.noMissions));
      applyTransform();
      return;
    }

    const layout = layoutMissionGraph(missions, edges, layoutStyle);
    world.style.width = `${layout.width}px`;
    world.style.height = `${layout.height}px`;
    svg.setAttribute('width', String(layout.width));
    svg.setAttribute('height', String(layout.height));
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    for (const id of ['activate', 'deactivate', 'visible', 'done', 'check'] as const) {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', `ed-arrow-${id}`);
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '9');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '7');
      marker.setAttribute('markerHeight', '7');
      marker.setAttribute('orient', 'auto-start-reverse');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
      path.setAttribute('class', `ed-mission-arrow ${id}`);
      marker.append(path);
      defs.append(marker);
    }
    svg.append(defs);

    const showSecondary =
      selected !== null
        ? edges.filter((edge) => !ALWAYS.has(edge.kind) && (edge.from === selected || edge.to === selected))
        : [];
    const drawEdges = [...edges.filter((edge) => ALWAYS.has(edge.kind)), ...showSecondary];

    for (const edge of drawEdges) {
      const scriptFrom = layout.positions.get(edge.from);
      const scriptTo = layout.positions.get(edge.to);
      if (scriptFrom === undefined || scriptTo === undefined) continue;
      // IsMissionDone / Check* are stored waiter→prerequisite; draw prerequisite→waiter LTR.
      const reverse = missionEdgeFlowsReversed(edge.kind);
      const start = reverse ? scriptTo : scriptFrom;
      const end = reverse ? scriptFrom : scriptTo;
      const x1 = start.x + MISSION_NODE_W;
      const y1 = start.y + MISSION_NODE_H / 2;
      const x2 = end.x;
      const y2 = end.y + MISSION_NODE_H / 2;
      const span = Math.abs(x2 - x1);
      const dx = Math.max(48, span * 0.45);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
      path.setAttribute('class', edgeClass(edge.kind));
      path.setAttribute('marker-end', `url(#ed-arrow-${edgeTip(edge.kind)})`);
      svg.append(path);
      if (edge.from === selected || edge.to === selected) {
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('x', String((x1 + x2) / 2));
        label.setAttribute('y', String((y1 + y2) / 2 - 6));
        label.setAttribute('class', 'ed-mission-edge-label');
        label.textContent = edge.kind;
        svg.append(label);
      }
    }

    for (let index = 0; index < missions.length; index++) {
      const mission = missions[index]!;
      const pos = layout.positions.get(index);
      if (pos === undefined) continue;
      const card = node(
        'button',
        `ed-mission-node${selected === index ? ' on' : ''}${pos.start ? ' start' : ''}${pos.terminal ? ' terminal' : ''}${pos.orphan ? ' orphan' : ''}`,
      );
      card.type = 'button';
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
      card.style.width = `${MISSION_NODE_W}px`;
      card.style.height = `${MISSION_NODE_H}px`;
      const head = node('div', 'ed-mission-node-head');
      head.append(
        node('span', 'ed-mission-node-index', `#${index}`),
        node('span', 'ed-mission-node-name', mission.debugName.trim() || copy.unnamed),
      );
      const chips = node('div', 'ed-mission-node-chips');
      if (pos.start) chips.append(node('span', 'ed-chip start', copy.chipStart));
      if (pos.orphan) chips.append(node('span', 'ed-chip orphan', copy.chipOrphan));
      if (pos.terminal) chips.append(node('span', 'ed-chip terminal', copy.chipTerminal));
      if (mission.visible) chips.append(node('span', 'ed-chip', copy.chipVisible));
      const summary = node(
        'div',
        'ed-mission-node-summary',
        formatMessage(copy.nodeSummary, {
          goals: mission.goals.length,
          results: mission.results.length,
        }),
      );
      card.append(head, chips, summary);
      card.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelect(index);
      });
      nodesLayer.append(card);
    }

    if (!fitted) {
      if (!fit()) {
        requestAnimationFrame(() => {
          if (!fitted) fit();
        });
      }
    } else {
      applyTransform();
    }
  };

  viewport.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const beforeX = (mx - panX) / scale;
      const beforeY = (my - panY) / scale;
      const next = Math.min(2, Math.max(0.1, scale * (event.deltaY < 0 ? 1.1 : 0.9)));
      scale = next;
      panX = mx - beforeX * scale;
      panY = my - beforeY * scale;
      applyTransform();
    },
    { passive: false },
  );

  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest?.('.ed-mission-node')) return;
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('panning');
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    panX += event.clientX - lastX;
    panY += event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    applyTransform();
  });
  const endPan = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    viewport.classList.remove('panning');
    try {
      viewport.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  };
  viewport.addEventListener('pointerup', endPan);
  viewport.addEventListener('pointercancel', endPan);

  return {
    element,
    update(nextMissions, nextSelected, select) {
      const same =
        missions === nextMissions ||
        (missions.length === nextMissions.length &&
          missions.every((mission, i) => mission === nextMissions[i]));
      if (!same) fitted = false;
      missions = nextMissions;
      selected = nextSelected;
      onSelect = select;
      edges = missionEdgesOf(nextMissions);
      render();
    },
    relayout() {
      fitted = false;
      if (!fit()) {
        requestAnimationFrame(() => {
          fitted = false;
          fit();
        });
      }
    },
  };
}
