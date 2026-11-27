import type { MissionEdge, MissionView } from '@open-northland/map-editor';

export const MISSION_NODE_W = 160;
export const MISSION_NODE_H = 62;

/**
 * How boot-active roots and causal chains are arranged.
 * `flow` is the default: wide columns, longest-path layers (joins sit right of every prerequisite).
 */
export type MissionLayoutStyle = 'tree' | 'wide' | 'flow';

export const MISSION_LAYOUT_STYLES: readonly MissionLayoutStyle[] = ['flow', 'tree', 'wide'];

interface Spacing {
  readonly gapX: number;
  readonly gapY: number;
  readonly layerGap: number;
  readonly orphanGap: number;
  readonly pad: number;
  readonly maxRows: number;
  /** Wrap a tall layer into side-by-side subcolumns (wide style). */
  readonly wrapLayers: boolean;
}

const SPACING: Readonly<Record<MissionLayoutStyle, Spacing>> = {
  flow: {
    gapX: 32,
    gapY: 28,
    layerGap: 120,
    orphanGap: 56,
    pad: 32,
    maxRows: 12,
    wrapLayers: false,
  },
  tree: {
    gapX: 28,
    gapY: 18,
    layerGap: 72,
    orphanGap: 48,
    pad: 28,
    maxRows: 10,
    wrapLayers: false,
  },
  wide: {
    gapX: 28,
    gapY: 20,
    layerGap: 96,
    orphanGap: 48,
    pad: 28,
    maxRows: 5,
    wrapLayers: true,
  },
};

const ORDER_PASSES = 8;

/** Edges that push the named mission further right of its prerequisites. */
const FLOW_FORWARD = new Set<MissionEdge['kind']>(['ActivateMission']);
/** Edges stored as waiter→prerequisite; flow runs prerequisite→waiter. */
const FLOW_REVERSE = new Set<MissionEdge['kind']>(['IsMissionDone', 'CheckMission', 'IfMissionIsActive']);

const TERMINAL_OPS = new Set([
  'MissionWon',
  'MissionFailed',
  'Exit',
  'Mission quit and play video',
  'EndSubMission',
]);

export interface MissionNodePos {
  readonly x: number;
  readonly y: number;
  readonly layer: number;
  /** Active at load — a left-hand tree root. */
  readonly start: boolean;
  /** Fires a win/fail/exit-style result. */
  readonly terminal: boolean;
  /** Active at load. */
  readonly boot: boolean;
  /** Not reachable from any boot mission via causal flow. */
  readonly orphan: boolean;
}

export interface MissionGraphLayout {
  readonly positions: ReadonlyMap<number, MissionNodePos>;
  readonly width: number;
  readonly height: number;
  readonly starts: readonly number[];
  readonly terminals: readonly number[];
  readonly style: MissionLayoutStyle;
}

export function isTerminalMission(mission: MissionView): boolean {
  return mission.results.some((line) => TERMINAL_OPS.has(line.opcode));
}

/** Whether this edge kind is drawn prerequisite → waiter (opposite of the script's from/to). */
export function missionEdgeFlowsReversed(kind: MissionEdge['kind']): boolean {
  return FLOW_REVERSE.has(kind);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function gridSize(
  count: number,
  spacing: Spacing,
): { cols: number; rows: number; width: number; height: number } {
  const cols = Math.max(1, Math.ceil(count / spacing.maxRows));
  const rows = Math.min(spacing.maxRows, Math.max(1, count));
  return {
    cols,
    rows,
    width: cols * MISSION_NODE_W + Math.max(0, cols - 1) * spacing.gapX,
    height: rows * MISSION_NODE_H + Math.max(0, rows - 1) * spacing.gapY,
  };
}

function placeGrid(
  indexes: readonly number[],
  left: number,
  top: number,
  spacing: Spacing,
  missions: readonly MissionView[],
  terminals: readonly number[],
  orphan: boolean,
  positions: Map<number, MissionNodePos>,
): void {
  indexes.forEach((index, i) => {
    const row = i % spacing.maxRows;
    const col = Math.floor(i / spacing.maxRows);
    positions.set(index, {
      x: left + col * (MISSION_NODE_W + spacing.gapX),
      y: top + row * (MISSION_NODE_H + spacing.gapY),
      layer: -1,
      start: !orphan && missions[index]?.active === true,
      terminal: terminals.includes(index),
      boot: missions[index]?.active === true,
      orphan,
    });
  });
}

/** Causal adjacency: ActivateMission as written; IsMissionDone / Check* as prerequisite → waiter. */
function flowAdjacency(
  edges: readonly MissionEdge[],
  n: number,
): { outs: Map<number, number[]>; ins: Map<number, number[]> } {
  const outs = new Map<number, number[]>();
  const ins = new Map<number, number[]>();
  const link = (pred: number, succ: number): void => {
    if (!(pred >= 0 && pred < n && succ >= 0 && succ < n) || pred === succ) return;
    const fromList = outs.get(pred) ?? [];
    if (!fromList.includes(succ)) {
      fromList.push(succ);
      outs.set(pred, fromList);
    }
    const toList = ins.get(succ) ?? [];
    if (!toList.includes(pred)) {
      toList.push(pred);
      ins.set(succ, toList);
    }
  };
  for (const edge of edges) {
    if (FLOW_FORWARD.has(edge.kind)) link(edge.from, edge.to);
    else if (FLOW_REVERSE.has(edge.kind)) link(edge.to, edge.from);
  }
  return { outs, ins };
}

/**
 * Longest-path layers from boot roots along the causal graph so a mission that waits on several
 * others (`IsMissionDone`) sits to the right of every prerequisite. Cycles are capped at `n`.
 */
function longestLayers(
  starts: readonly number[],
  outs: Map<number, number[]>,
  n: number,
): Map<number, number> {
  const layer = new Map<number, number>();
  for (const root of starts) layer.set(root, 0);
  let changed = true;
  let guard = 0;
  while (changed && guard++ < n * n) {
    changed = false;
    for (const [from, tos] of outs) {
      const fromLayer = layer.get(from);
      if (fromLayer === undefined) continue;
      for (const to of tos) {
        const next = fromLayer + 1;
        if (next > n) continue;
        const held = layer.get(to);
        if (held === undefined || held < next) {
          layer.set(to, next);
          changed = true;
        }
      }
    }
  }
  return layer;
}

/**
 * Left-to-right causal pipelines: boot missions on the left; ActivateMission and IsMissionDone
 * (plus Check*) define flow. Layers are longest-path so joins stay right of every feeder.
 */
export function layoutMissionGraph(
  missions: readonly MissionView[],
  edges: readonly MissionEdge[],
  style: MissionLayoutStyle = 'flow',
): MissionGraphLayout {
  const spacing = SPACING[style];
  const n = missions.length;
  if (n === 0) {
    return {
      positions: new Map(),
      width: spacing.pad * 2,
      height: spacing.pad * 2,
      starts: [],
      terminals: [],
      style,
    };
  }

  const { outs, ins } = flowAdjacency(edges, n);
  const starts = missions.map((_, i) => i).filter((i) => missions[i]?.active === true);
  const terminals = missions.map((mission, i) => (isTerminalMission(mission) ? i : -1)).filter((i) => i >= 0);

  if (starts.length === 0) {
    const grid = gridSize(n, spacing);
    const positions = new Map<number, MissionNodePos>();
    placeGrid(
      missions.map((_, i) => i),
      spacing.pad,
      spacing.pad,
      spacing,
      missions,
      terminals,
      true,
      positions,
    );
    return {
      positions,
      width: spacing.pad * 2 + grid.width,
      height: spacing.pad * 2 + grid.height,
      starts: [],
      terminals,
      style,
    };
  }

  const layer = longestLayers(starts, outs, n);
  const reached = [...layer.keys()];
  const orphans = missions.map((_, i) => i).filter((i) => !layer.has(i));

  const maxLayer = reached.length === 0 ? 0 : Math.max(...layer.values());
  const columns: number[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const index of reached) {
    columns[layer.get(index) ?? 0]!.push(index);
  }
  for (const column of columns) column.sort((a, b) => a - b);

  const rankInLayer = (index: number): number => {
    const L = layer.get(index) ?? 0;
    const column = columns[L] ?? [];
    const at = column.indexOf(index);
    return at < 0 ? 0 : at;
  };

  // Barycentre ordering over the causal graph to keep pipelines parallel and cut crossings.
  for (let pass = 0; pass < ORDER_PASSES; pass++) {
    for (let L = 1; L <= maxLayer; L++) {
      const column = columns[L]!;
      column.sort((a, b) => {
        const ma = median((ins.get(a) ?? []).filter((p) => layer.has(p)).map(rankInLayer));
        const mb = median((ins.get(b) ?? []).filter((p) => layer.has(p)).map(rankInLayer));
        return ma - mb || a - b;
      });
    }
    for (let L = maxLayer - 1; L >= 0; L--) {
      const column = columns[L]!;
      column.sort((a, b) => {
        const ma = median((outs.get(a) ?? []).filter((s) => layer.has(s)).map(rankInLayer));
        const mb = median((outs.get(b) ?? []).filter((s) => layer.has(s)).map(rankInLayer));
        return ma - mb || a - b;
      });
    }
  }

  const positions = new Map<number, MissionNodePos>();
  let x = spacing.pad;
  let treeBottom = spacing.pad + MISSION_NODE_H;

  // Column height for vertical centering within the tree band.
  const columnHeights = columns.map(
    (column) => column.length * MISSION_NODE_H + Math.max(0, column.length - 1) * spacing.gapY,
  );
  const treeInnerHeight = Math.max(MISSION_NODE_H, ...columnHeights);

  for (let L = 0; L <= maxLayer; L++) {
    const column = columns[L] ?? [];
    if (column.length === 0) continue;

    if (spacing.wrapLayers && column.length > spacing.maxRows) {
      const subCols = Math.ceil(column.length / spacing.maxRows);
      const layerWidth = subCols * MISSION_NODE_W + Math.max(0, subCols - 1) * spacing.gapX;
      column.forEach((index, i) => {
        const row = i % spacing.maxRows;
        const sub = Math.floor(i / spacing.maxRows);
        positions.set(index, {
          x: x + sub * (MISSION_NODE_W + spacing.gapX),
          y: spacing.pad + row * (MISSION_NODE_H + spacing.gapY),
          layer: L,
          start: missions[index]?.active === true,
          terminal: terminals.includes(index),
          boot: missions[index]?.active === true,
          orphan: false,
        });
      });
      const rows = Math.min(spacing.maxRows, column.length);
      treeBottom = Math.max(
        treeBottom,
        spacing.pad + rows * MISSION_NODE_H + Math.max(0, rows - 1) * spacing.gapY,
      );
      x += layerWidth + spacing.layerGap;
      continue;
    }

    const columnHeight = columnHeights[L] ?? MISSION_NODE_H;
    const y0 = spacing.pad + Math.max(0, (treeInnerHeight - columnHeight) / 2);
    column.forEach((index, row) => {
      positions.set(index, {
        x,
        y: y0 + row * (MISSION_NODE_H + spacing.gapY),
        layer: L,
        start: missions[index]?.active === true,
        terminal: terminals.includes(index),
        boot: missions[index]?.active === true,
        orphan: false,
      });
    });
    treeBottom = Math.max(treeBottom, spacing.pad + treeInnerHeight);
    x += MISSION_NODE_W + spacing.layerGap;
  }
  if (reached.length > 0) x -= spacing.layerGap;

  let width = Math.max(spacing.pad * 2 + MISSION_NODE_W, x + spacing.pad);
  let height = treeBottom + spacing.pad;

  if (orphans.length > 0) {
    orphans.sort((a, b) => a - b);
    const grid = gridSize(orphans.length, spacing);
    const orphanLeft = spacing.pad;
    const orphanTop = treeBottom + spacing.orphanGap;
    placeGrid(orphans, orphanLeft, orphanTop, spacing, missions, terminals, true, positions);
    width = Math.max(width, orphanLeft + grid.width + spacing.pad);
    height = Math.max(height, orphanTop + grid.height + spacing.pad);
  }

  return {
    positions,
    width,
    height,
    starts,
    terminals,
    style,
  };
}
