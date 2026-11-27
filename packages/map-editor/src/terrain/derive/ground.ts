import { type GroundKind, type GroundLattice, groundLattice } from '@open-northland/data';
import type { GroundRules } from '../rules.js';

export interface TriangleGround {
  readonly width: number;
  readonly height: number;
  readonly patternNames: readonly string[];
  readonly patternsA: Uint16Array;
  readonly patternsB: Uint16Array;
}

/** The logic type of each pattern of a map's dictionary. */
export function logicTypesOfPatterns(names: readonly string[], rules: GroundRules): Uint8Array {
  return Uint8Array.from(names, (name) => rules.logicTypeOf(name));
}

/** `lmpa` or `lmpb`: the logic type of the pattern under each cell's triangle. */
export function deriveLogicTypes(patterns: Uint16Array, byPattern: Uint8Array): Uint8Array {
  const out = new Uint8Array(patterns.length);
  for (let i = 0; i < patterns.length; i++) out[i] = byPattern[patterns[i] as number] ?? 0;
  return out;
}

/** The walk lattice (`lmtw` in `edges`, each node's ground in `kinds`) of a map's two triangle lanes. */
export function deriveLattice(
  width: number,
  height: number,
  logicA: Uint8Array,
  logicB: Uint8Array,
  rules: GroundRules,
): GroundLattice {
  const kinds = new Map<number, GroundKind>();
  const kindOf = (type: number): GroundKind => {
    let kind = kinds.get(type);
    if (kind === undefined) {
      kind = rules.kindOf(type);
      kinds.set(type, kind);
    }
    return kind;
  };
  return groundLattice(width, height, Array.from(logicA, kindOf), Array.from(logicB, kindOf));
}
