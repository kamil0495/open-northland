import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  GfxPattern,
  GfxPatternTransition,
  GfxPointType,
  TrianglePatternType,
} from '@open-northland/data';
import { TRANSITION_NONE, TRANSITION_PAIRS } from '@open-northland/data';
import {
  deriveTerrain,
  groundRulesOf,
  readTerrainLanes,
  TransitionPlanner,
  transitionRulesOf,
} from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { checkoutRoot } from '../../support/checkout-root.js';
import { corpusAvailable, corpusMapDats } from './corpus.js';

const ir = JSON.parse(readFileSync(resolve(checkoutRoot(), 'content/ir.json'), 'utf8')) as {
  gfxPatterns: GfxPattern[];
  trianglePatternTypes: TrianglePatternType[];
  gfxPointTypes: GfxPointType[];
  gfxPatternTransitions: GfxPatternTransition[];
};
const rules = groundRulesOf(ir.gfxPatterns, ir.trianglePatternTypes);
const transitions = transitionRulesOf(ir.gfxPatterns, ir.gfxPointTypes, ir.gfxPatternTransitions);

/** Lanes a derivation reproduces byte for byte on every map of the corpus. */
const EXACT = ['brightness', 'logicA', 'logicB', 'walkEdges'] as const;

/**
 * How the stored continent lane relates to the derived one: whether the continents the two both name
 * match one to one, and the share of nodes that one lane leaves void and the other does not. The
 * original keeps or drops a continent of a handful of nodes by a rule the corpus does not pin down.
 */
function continentAgreement(a: Uint8Array, b: Uint8Array): { bijective: boolean; voidShare: number } {
  const forward = new Map<number, number>();
  const back = new Map<number, number>();
  let bijective = true;
  let voidDiffers = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    if ((x === 0) !== (y === 0)) {
      voidDiffers++;
      continue;
    }
    if (x === 0) continue;
    if (forward.get(x) === undefined) forward.set(x, y);
    if (back.get(y) === undefined) back.set(y, x);
    if (forward.get(x) !== y || back.get(y) !== x) bijective = false;
  }
  return { bijective, voidShare: voidDiffers / a.length };
}
function differing(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff;
}

describe.skipIf(!corpusAvailable)('terrain derivations against the owned corpus', () => {
  it('derives the lanes the original editor stored, as far as they are derivable', () => {
    const exact = new Map<string, number>();
    let maps = 0;
    let bijectiveMaps = 0;
    let voidShare = 0;
    let roughness = 0;
    let moveable = 0;
    for (const { name, bytes } of corpusMapDats()) {
      const stored = readTerrainLanes(bytes);
      const derived = deriveTerrain(stored, rules);
      maps++;
      const continents = continentAgreement(stored.continents, derived.continents);
      if (continents.bijective) bijectiveMaps++;
      expect.soft(continents.voidShare, `${name} continents left void differently`).toBeLessThan(0.02);
      voidShare += continents.voidShare;
      for (const lane of EXACT) {
        if (differing(stored[lane], derived[lane]) === 0) exact.set(lane, (exact.get(lane) ?? 0) + 1);
        else expect.soft(0, `${name} ${lane}`).toBe(1);
      }
      roughness += differing(stored.roughness, derived.roughness) / stored.roughness.length;
      moveable += differing(stored.moveableSize, derived.moveableSize) / stored.moveableSize.length;
    }
    for (const lane of EXACT) expect(exact.get(lane), lane).toBe(maps);
    expect(bijectiveMaps / maps, 'maps whose continents match one to one').toBeGreaterThanOrEqual(0.95);
    expect(voidShare / maps, 'continent nodes left void differently').toBeLessThan(0.003);
    expect(roughness / maps, 'roughness mean difference').toBeLessThan(0.08);
    expect(moveable / maps, 'moveable size mean difference').toBeLessThan(0.02);
  }, 600000);

  it('lays transitions the way the stored ones show: the same edges, the same cover variant', () => {
    let triangles = 0;
    let agreeing = 0;
    let stored = 0;
    let storedAgreeing = 0;
    for (const { bytes } of corpusMapDats()) {
      const lanes = readTerrainLanes(bytes);
      const names = [...lanes.transitionTypes];
      const typeIndex = (name: string): number => {
        const known = names.indexOf(name);
        if (known >= 0) return known;
        names.push(name);
        return names.length - 1;
      };
      const planner = new TransitionPlanner(transitions, lanes);
      const { width, height } = lanes;
      const lanesOf = {
        a: [lanes.transitionsA1, lanes.transitionsA2],
        b: [lanes.transitionsB1, lanes.transitionsB2],
      } as const;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (const kind of ['a', 'b'] as const) {
            const planned = planner.plan(x, y, kind, typeIndex);
            for (let layer = 0; layer < 2; layer++) {
              const have = (lanesOf[kind][layer] as Uint8Array)[y * width + x] as number;
              const want = planned[layer] as number;
              const same =
                have === TRANSITION_NONE || want === TRANSITION_NONE
                  ? have === want
                  : have % TRANSITION_PAIRS === want % TRANSITION_PAIRS;
              triangles++;
              if (same) agreeing++;
              if (have !== TRANSITION_NONE) {
                stored++;
                if (same) storedAgreeing++;
              }
            }
          }
        }
      }
    }
    expect(agreeing / triangles, 'all layers').toBeGreaterThanOrEqual(0.99);
    expect(storedAgreeing / stored, 'layers the original filled').toBeGreaterThanOrEqual(0.95);
  }, 600000);
});
