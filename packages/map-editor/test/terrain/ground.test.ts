import type { GfxPattern, GfxPointType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { type GroundFamily, groundFamilies, patternFor } from '../../src/terrain/tools/ground.js';

function pattern(editName: string, group: string, logicType: number): GfxPattern {
  return { editName, editGroups: [group], logicType } as GfxPattern;
}

const point = (patternGroup: string): GfxPointType => ({ patternGroup }) as GfxPointType;

describe('groundFamilies', () => {
  it('takes the commonest logic type of a group and leaves the overlay groups out', () => {
    const patterns = [
      pattern('sand 01', 'sand all', 2),
      pattern('block beach 00 01 00', 'sand all', 8),
      pattern('block beach 00 02 00', 'sand all', 8),
      pattern('road 01', 'road all', 2),
    ];
    const families = groundFamilies(patterns, [point('sand all'), point('road all')]);
    expect(families).toEqual([
      { group: 'sand all', logicType: 8, patterns: ['block beach 00 01 00', 'block beach 00 02 00'] },
    ]);
  });
});

describe('patternFor', () => {
  const tiled: GroundFamily = {
    group: 'mud all',
    logicType: 2,
    patterns: [
      'block mud 00 01 00',
      'block mud 00 02 00',
      'block mud 00 01 01',
      'block mud 00 02 01',
      'block mud 01 01 00',
    ],
  };

  it('repeats the tiles of the first block along both axes', () => {
    expect(patternFor(tiled, 0, 0)).toBe('block mud 00 01 00');
    expect(patternFor(tiled, 1, 0)).toBe('block mud 00 02 00');
    expect(patternFor(tiled, 2, 1)).toBe('block mud 00 01 01');
    expect(patternFor(tiled, 4, 3)).toBe(patternFor(tiled, 0, 1));
  });

  it('picks a plain pattern by cell, the same every time', () => {
    const plain: GroundFamily = {
      group: 'meadow',
      logicType: 2,
      patterns: ['meadow 01', 'meadow 02', 'meadow 03'],
    };
    expect(patternFor(plain, 7, 9)).toBe(patternFor(plain, 7, 9));
    const seen = new Set<string>();
    for (let x = 0; x < 40; x++) seen.add(patternFor(plain, x, 3));
    expect(seen.size).toBeGreaterThan(1);
  });
});
