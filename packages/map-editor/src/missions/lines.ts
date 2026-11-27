import { MISSION_GOALS, MISSION_PARAMS, MISSION_RESULTS, type MissionParamKind } from '@open-northland/data';

/** One goal or result as the editor holds it: opcode name plus the argument tokens after it. */
export interface MissionOpcodeLine {
  readonly opcode: string;
  readonly args: readonly string[];
}

const GOAL_BY_NAME = new Map(MISSION_GOALS.map((row) => [row[0].toLowerCase(), row]));
const RESULT_BY_NAME = new Map(MISSION_RESULTS.map((row) => [row[0].toLowerCase(), row]));

/** Opcodes whose signature carries a `missionIndex` kind. */
const MISSION_INDEX_OPS = new Set<string>();
for (const table of [MISSION_GOALS, MISSION_RESULTS] as const) {
  for (const row of table) {
    const [name, ...params] = row;
    for (const kind of params) {
      if (kind === 'missionIndex') {
        MISSION_INDEX_OPS.add(name.toLowerCase());
        break;
      }
    }
  }
}

/** Splits a lossless script line (`goal`/`result` values) into opcode + args. */
export function missionLineFromScript(line: { readonly values: readonly string[] }): MissionOpcodeLine {
  const [opcode = '', ...args] = line.values;
  return { opcode, args };
}

/** Quotes a token the way mission.inc authors content names; bare integers stay unquoted. */
export function formatMissionToken(value: string): string {
  if (/^-?\d+$/.test(value)) return value;
  return `"${value.replace(/"/g, '')}"`;
}

/** One authored `goal`/`result` row. */
export function formatMissionOpcodeRow(kind: 'goal' | 'result', line: MissionOpcodeLine): string {
  const tokens = [formatMissionToken(line.opcode), ...line.args.map(formatMissionToken)];
  return `${kind} ${tokens.join(' ')}`;
}

/** Parameter kinds for a goal or result opcode name; empty when the name is unknown. */
export function paramKindsOf(kind: 'goal' | 'result', opcode: string): readonly MissionParamKind[] {
  const row = (kind === 'goal' ? GOAL_BY_NAME : RESULT_BY_NAME).get(opcode.trim().toLowerCase());
  if (row === undefined) return [];
  const [, ...params] = row;
  return params;
}

/**
 * Remaps every `missionIndex` argument through `map` (old index → new index). An index the map does
 * not name is left unchanged so a dangling reference stays visible rather than silently becoming 0.
 */
export function remapMissionIndexes(
  lines: readonly MissionOpcodeLine[],
  map: ReadonlyMap<number, number>,
): MissionOpcodeLine[] {
  return lines.map((line) => {
    if (!MISSION_INDEX_OPS.has(line.opcode.trim().toLowerCase())) return line;
    const kinds = paramKindsOf(
      GOAL_BY_NAME.has(line.opcode.trim().toLowerCase()) ? 'goal' : 'result',
      line.opcode,
    );
    if (kinds.length === 0) return line;
    const args = [...line.args];
    let at = 0;
    for (const kind of kinds) {
      const width = MISSION_PARAMS[kind].tokens;
      if (kind === 'missionIndex') {
        const raw = Number.parseInt(args[at] ?? '', 10);
        if (!Number.isNaN(raw)) {
          const next = map.get(raw);
          if (next !== undefined) args[at] = String(next);
        }
      }
      at += width;
    }
    return { opcode: line.opcode, args };
  });
}

/** Builds old→new index map for a permutation of mission positions (`order[i]` was previously at i). */
export function indexMapForOrder(order: readonly number[]): Map<number, number> {
  const map = new Map<number, number>();
  order.forEach((from, to) => {
    map.set(from, to);
  });
  return map;
}
