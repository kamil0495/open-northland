import type { SceneGround, SceneTransitions } from '@open-northland/render';

/** The lanes of the live terrain an edit changes, which the scene shows. */
export interface TerrainLaneView {
  readonly width: number;
  readonly heights: Uint8Array;
  readonly brightness: Uint8Array;
  /** `eapd` and the two triangle lanes over it. */
  readonly patternNames: readonly string[];
  readonly patternsA: Uint16Array;
  readonly patternsB: Uint16Array;
  /** `eatd` and the four transition lanes over it. */
  readonly transitionTypes: readonly string[];
  readonly transitionsA1: Uint8Array;
  readonly transitionsB1: Uint8Array;
  readonly transitionsA2: Uint8Array;
  readonly transitionsB2: Uint8Array;
}

/** Moves the ground and transition lanes of one cell from the live terrain into the scene's copies. */
export interface SceneGroundLanes {
  /** Copies cell `at`; true when the scene's ground or transitions changed. */
  copy(lanes: TerrainLaneView, at: number): boolean;
}

interface MutableGround {
  patterns: string[];
  a: number[];
  b: number[];
}

interface MutableTransitions {
  types: string[];
  a1: number[];
  b1: number[];
  a2: number[];
  b2: number[];
}

/**
 * The scene's own copies of the ground lanes, or null for a map without them. The scene numbers the
 * patterns it uses, not the map's whole dictionary, so a pattern is found by name and added when new.
 */
export function sceneGroundLanes(terrain: {
  readonly ground?: SceneGround | undefined;
  readonly transitions?: SceneTransitions | undefined;
}): SceneGroundLanes | null {
  const ground = terrain.ground as MutableGround | undefined;
  if (ground === undefined) return null;
  const transitions = terrain.transitions as MutableTransitions | undefined;
  const indexOf = new Map(ground.patterns.map((name, index) => [name.toLowerCase(), index]));
  const sceneIndex = (name: string): number => {
    const lower = name.toLowerCase();
    let index = indexOf.get(lower);
    if (index === undefined) {
      index = ground.patterns.length;
      ground.patterns.push(name);
      indexOf.set(lower, index);
    }
    return index;
  };
  return {
    copy(lanes, at) {
      let changed = false;
      const a = sceneIndex(lanes.patternNames[lanes.patternsA[at] as number] as string);
      const b = sceneIndex(lanes.patternNames[lanes.patternsB[at] as number] as string);
      if (ground.a[at] !== a || ground.b[at] !== b) {
        ground.a[at] = a;
        ground.b[at] = b;
        changed = true;
      }
      if (transitions === undefined) return changed;
      while (transitions.types.length < lanes.transitionTypes.length) {
        transitions.types.push(lanes.transitionTypes[transitions.types.length] as string);
      }
      for (const [scene, live] of [
        [transitions.a1, lanes.transitionsA1],
        [transitions.b1, lanes.transitionsB1],
        [transitions.a2, lanes.transitionsA2],
        [transitions.b2, lanes.transitionsB2],
      ] as const) {
        const value = live[at] as number;
        if (scene[at] === value) continue;
        scene[at] = value;
        changed = true;
      }
      return changed;
    },
  };
}
