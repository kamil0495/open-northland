import {
  type GfxPattern,
  GROUND_LAND,
  GROUND_VOID,
  GROUND_WATER,
  type GroundKind,
  type TrianglePatternType,
} from '@open-northland/data';

import type { TransitionRules } from './transitions/rules.js';

/** The `trianglepatterntypes` row of the border and misc patterns, which no row describes. */
export const LOGIC_TYPE_VOID = 0;

/** What the content says about ground: the logic type of each pattern and what each type allows. */
export interface GroundRules {
  /** The logic type of the pattern a map's `eapd` dictionary names; an unknown name is void. */
  logicTypeOf(patternName: string): number;
  /** Water, land or void: `iswater`, then `humancanwalkon`, and void for the rest and for type 0. */
  kindOf(logicType: number): GroundKind;
  /** `moveresistance` of a logic type, 0 when it has no row. */
  moveResistanceOf(logicType: number): number;
}

/** Everything the content says that painting ground needs. */
export interface TerrainRules {
  readonly ground: GroundRules;
  readonly transitions: TransitionRules;
}

export function groundRulesOf(
  patterns: readonly GfxPattern[],
  triangleTypes: readonly TrianglePatternType[],
): GroundRules {
  const byName = new Map(
    patterns.map((pattern) => [(pattern.editName ?? '').toLowerCase(), pattern.logicType]),
  );
  const byType = new Map(triangleTypes.map((row) => [row.type, row]));
  return {
    logicTypeOf: (name) => byName.get(name.toLowerCase()) ?? LOGIC_TYPE_VOID,
    kindOf(logicType) {
      const row = byType.get(logicType);
      if (row === undefined) return GROUND_VOID;
      if (row.isWater) return GROUND_WATER;
      return row.humanCanWalkOn ? GROUND_LAND : GROUND_VOID;
    },
    moveResistanceOf: (logicType) => byType.get(logicType)?.moveResistance ?? 0,
  };
}
