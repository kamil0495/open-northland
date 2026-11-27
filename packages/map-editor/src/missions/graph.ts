import { MISSION_PARAMS } from '@open-northland/data';
import { type MissionOpcodeLine, paramKindsOf } from './lines.js';
import type { MissionView } from './missions.js';

/** How one mission names another through a goal or result argument. */
export type MissionEdgeKind =
  | 'ActivateMission'
  | 'DeactivateMission'
  | 'SetVisible'
  | 'CheckMission'
  | 'IfMissionIsActive'
  | 'IsMissionDone';

export interface MissionEdge {
  readonly from: number;
  readonly to: number;
  readonly kind: MissionEdgeKind;
  readonly where: 'goal' | 'result';
  readonly line: number;
}

const EDGE_KINDS = new Set<string>([
  'ActivateMission',
  'DeactivateMission',
  'SetVisible',
  'CheckMission',
  'IfMissionIsActive',
  'IsMissionDone',
]);

function edgeOf(
  from: number,
  where: 'goal' | 'result',
  line: number,
  opcodeLine: MissionOpcodeLine,
): MissionEdge | undefined {
  const kindName = opcodeLine.opcode.trim();
  const matched = [...EDGE_KINDS].find((name) => name.toLowerCase() === kindName.toLowerCase());
  if (matched === undefined) return undefined;
  const kinds = paramKindsOf(where, kindName);
  let at = 0;
  for (const kind of kinds) {
    const width = MISSION_PARAMS[kind].tokens;
    if (kind === 'missionIndex') {
      const to = Number.parseInt(opcodeLine.args[at] ?? '', 10);
      if (Number.isNaN(to)) return undefined;
      return { from, to, kind: matched as MissionEdgeKind, where, line };
    }
    at += width;
  }
  return undefined;
}

/** Every cross-mission reference in the script, in mission then line order. */
export function missionEdgesOf(missions: readonly MissionView[]): MissionEdge[] {
  const edges: MissionEdge[] = [];
  missions.forEach((mission, from) => {
    mission.goals.forEach((line, i) => {
      const edge = edgeOf(from, 'goal', i, line);
      if (edge !== undefined) edges.push(edge);
    });
    mission.results.forEach((line, i) => {
      const edge = edgeOf(from, 'result', i, line);
      if (edge !== undefined) edges.push(edge);
    });
  });
  return edges;
}

/** Edges that touch `index` as source or target. */
export function edgesTouching(edges: readonly MissionEdge[], index: number): MissionEdge[] {
  return edges.filter((edge) => edge.from === index || edge.to === index);
}
