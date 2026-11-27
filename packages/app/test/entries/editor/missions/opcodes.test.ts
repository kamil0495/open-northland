import { MISSION_GOALS, MISSION_RESULTS } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  GOAL_GROUPS,
  GOAL_OTHER,
  RESULT_GROUPS,
  RESULT_OTHER,
} from '../../../../src/entries/editor/missions/opcodes.js';

describe('mission opcode palette coverage', () => {
  it('lists every goal exactly once across groups and other', () => {
    const listed = [...GOAL_GROUPS.flatMap((group) => group.opcodes), ...GOAL_OTHER];
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(listed)).toEqual(new Set(MISSION_GOALS.map((row) => row[0])));
  });

  it('lists every result exactly once across groups and other', () => {
    const listed = [...RESULT_GROUPS.flatMap((group) => group.opcodes), ...RESULT_OTHER];
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(listed)).toEqual(new Set(MISSION_RESULTS.map((row) => row[0])));
  });
});
