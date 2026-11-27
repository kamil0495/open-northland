import type { GfxPattern, GfxPatternTransition, GfxPointType } from '@open-northland/data';

/**
 * Point types from the top of a vertex's stack to the bottom: where two families meet, the higher one
 * is drawn first and the lower ones are laid under it. The order was ranked from the transitions of
 * the owned corpus and is checked against them in `docs/formats/MAPDAT.md`, "Transition lanes".
 * Point types the list omits (`road`, `house`) never draw an edge.
 */
export const TRANSITION_PRIORITY: readonly string[] = [
  'ice',
  'snow',
  'meadow megadark',
  'meadow',
  'meadow dark',
  'mountain',
  'swamp',
  'concrete',
  'desertbrown d',
  'desertbrown',
  'desertbrown c',
  'desertbrown b',
  'desertbrown a',
  'mud',
  'sand',
  'water bright',
  'water',
];

/** What the content says about the edges where ground families meet. */
export interface TransitionRules {
  /** The rank of the point type the pattern named `patternName` belongs to, or null when it draws no edge. */
  rankOfPattern(patternName: string): number | null;
  /** The transition names of the point type of `rank`, in file order. */
  transitionsOfRank(rank: number): readonly string[];
}

/** A pattern's point type is the first of its `EditGroups` some `[pointtype]` names as its pattern group. */
export function transitionRulesOf(
  patterns: readonly GfxPattern[],
  pointTypes: readonly GfxPointType[],
  transitions: readonly GfxPatternTransition[],
): TransitionRules {
  const rankOfPoint = new Map(TRANSITION_PRIORITY.map((name, rank) => [name, rank]));
  const pointOfGroup = new Map(
    pointTypes.map((point) => [point.patternGroup.toLowerCase(), point.name.toLowerCase()]),
  );
  const rankByPattern = new Map<string, number | null>();
  for (const pattern of patterns) {
    let rank: number | null = null;
    for (const group of pattern.editGroups) {
      const point = pointOfGroup.get(group.toLowerCase());
      if (point === undefined) continue;
      rank = rankOfPoint.get(point) ?? null;
      break;
    }
    rankByPattern.set((pattern.editName ?? '').toLowerCase(), rank);
  }
  const namesByRank = TRANSITION_PRIORITY.map((point) =>
    transitions
      .filter((row) => (row.pointType ?? '').toLowerCase() === point && row.editName !== undefined)
      .map((row) => row.editName as string),
  );
  return {
    rankOfPattern: (name) => rankByPattern.get(name.toLowerCase()) ?? null,
    transitionsOfRank: (rank) => namesByRank[rank] ?? [],
  };
}
