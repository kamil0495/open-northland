import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../map-import/test/support/maps.js';
import { missionEdgesOf } from '../../src/missions/graph.js';
import { remapMissionIndexes } from '../../src/missions/lines.js';
import {
  applyMissionEdit,
  emptyMission,
  formatMissionFile,
  readMapMissions,
} from '../../src/missions/missions.js';
import { MapEditError, type MapSource, openMapSource, readSourceFile } from '../../src/source/source.js';
import { validateMapSource } from '../../src/validate.js';

function sourceOf(files: Record<string, string | Uint8Array>): MapSource {
  return openMapSource(treeOf(files));
}

function bytesOf(source: MapSource, path: string): string | undefined {
  const bytes = readSourceFile(source, path.split('/'));
  return bytes === undefined ? undefined : Buffer.from(bytes).toString('latin1');
}

function refusal(edit: () => unknown): string {
  try {
    edit();
  } catch (err) {
    if (err instanceof MapEditError) return err.kind;
    throw err;
  }
  return 'accepted';
}

const TWO_MISSIONS = {
  ...plaintextMap('Wyspa'),
  'mission.inc':
    '[MissionData]\n' +
    'debuginfo "Start"\n' +
    'description -1\n' +
    'active 1\n' +
    'goal "True"\n' +
    'result "ActivateMission" 1\n' +
    '\n' +
    '[MissionData]\n' +
    'debuginfo "Win"\n' +
    'description -1\n' +
    'goal "PlayerDied" 1\n' +
    'goal "CheckMission" 0\n' +
    'result "MissionWon" 0\n',
};

describe('readMapMissions', () => {
  it('reads plaintext mission.inc triggers', () => {
    const view = readMapMissions(sourceOf(TWO_MISSIONS));
    expect(view.editable).toBe(true);
    expect(view.missions).toHaveLength(2);
    expect(view.missions[0]).toMatchObject({
      debugName: 'Start',
      active: true,
      goals: [{ opcode: 'True', args: [] }],
      results: [{ opcode: 'ActivateMission', args: ['1'] }],
    });
    expect(view.missions[1]?.goals).toEqual([
      { opcode: 'PlayerDied', args: ['1'] },
      { opcode: 'CheckMission', args: ['0'] },
    ]);
  });

  it('marks packed-only scripts read-only', () => {
    const view = readMapMissions(
      sourceOf({
        'map.dat': plaintextMap('x')['map.dat']!,
        'map.cif': new Uint8Array([1, 2, 3]),
      }),
    );
    expect(view.editable).toBe(false);
    expect(view.missions).toEqual([]);
  });
});

describe('applyMissionEdit', () => {
  it('writes mission description text into the string table and allocates an id', () => {
    const source = sourceOf(plaintextMap('Wyspa'));
    const edited = applyMissionEdit(source, {
      kind: 'set',
      index: 0,
      mission: {
        ...emptyMission(),
        debugName: 'Goal',
        descriptionStringId: -1,
        description: { pol: 'Zniszcz wroga' },
      },
    });
    const view = readMapMissions(edited);
    expect(view.missions[0]?.descriptionStringId).toBeGreaterThanOrEqual(0);
    expect(view.missions[0]?.description.pol).toBe('Zniszcz wroga');
    expect(bytesOf(edited, 'text/pol/strings.ini')).toContain('Zniszcz wroga');
  });

  it('rewrites meta and goal/result lines and round-trips through the reader', () => {
    const source = sourceOf(plaintextMap('Wyspa'));
    const edited = applyMissionEdit(source, {
      kind: 'set',
      index: 0,
      mission: {
        ...emptyMission(),
        debugName: 'Victory',
        descriptionStringId: -1,
        successfullIf: 1,
        goals: [
          { opcode: 'PlayerDied', args: ['1'] },
          { opcode: 'True', args: [] },
        ],
        results: [
          { opcode: 'MissionWon', args: ['0'] },
          { opcode: 'ActivateMission', args: ['0'] },
        ],
      },
    });

    const text = bytesOf(edited, 'mission.inc');
    expect(text).toContain('debuginfo "Victory"');
    expect(text).toContain('successfullif 1');
    expect(text).toContain('goal "PlayerDied" 1');
    expect(text).toContain('goal "True"');
    expect(text).toContain('result "MissionWon" 0');
    expect(readMapMissions(edited).missions[0]).toMatchObject({
      debugName: 'Victory',
      successfullIf: 1,
      goals: [
        { opcode: 'PlayerDied', args: ['1'] },
        { opcode: 'True', args: [] },
      ],
    });
    for (const path of ['map.dat', 'player.inc', 'text/pol/strings.ini']) {
      expect(readSourceFile(edited, path.split('/'))).toBe(readSourceFile(source, path.split('/')));
    }
  });

  it('remaps missionIndex args when missions are reordered', () => {
    const edited = applyMissionEdit(sourceOf(TWO_MISSIONS), { kind: 'move', from: 0, to: 1 });
    const view = readMapMissions(edited);
    expect(view.missions.map((m) => m.debugName)).toEqual(['Win', 'Start']);
    // Start was 0, now 1; Win was 1, now 0. ActivateMission 1 → 0; CheckMission 0 → 1.
    expect(view.missions[1]?.results).toEqual([{ opcode: 'ActivateMission', args: ['0'] }]);
    expect(view.missions[0]?.goals).toEqual([
      { opcode: 'PlayerDied', args: ['1'] },
      { opcode: 'CheckMission', args: ['1'] },
    ]);
  });

  it('remaps indexes when a mission is removed', () => {
    const edited = applyMissionEdit(sourceOf(TWO_MISSIONS), { kind: 'remove', index: 0 });
    const view = readMapMissions(edited);
    expect(view.missions).toHaveLength(1);
    expect(view.missions[0]?.debugName).toBe('Win');
    // CheckMission 0 pointed at removed Start; the remap drops old 0 and shifts 1→0, so the dangling
    // reference to the removed mission stays as 0 only if it was never remapped — order was [1],
    // so old 1 → 0 and old 0 is unmapped (left as 0).
    expect(view.missions[0]?.goals).toContainEqual({ opcode: 'CheckMission', args: ['0'] });
  });

  it('adds a mission and refuses packed-only maps', () => {
    const added = applyMissionEdit(sourceOf(plaintextMap('x')), {
      kind: 'add',
      mission: { ...emptyMission(), debugName: 'Wave', goals: [{ opcode: 'True', args: [] }] },
    });
    expect(readMapMissions(added).missions.map((m) => m.debugName)).toEqual(['Win', 'Wave']);

    expect(
      refusal(() =>
        applyMissionEdit(
          sourceOf({
            'map.dat': plaintextMap('x')['map.dat']!,
            'map.cif': new Uint8Array([1]),
          }),
          { kind: 'add' },
        ),
      ),
    ).toBe('packed-file');
  });

  it('returns the same source when nothing changes', () => {
    const source = sourceOf(plaintextMap('Wyspa'));
    const current = readMapMissions(source).missions[0]!;
    expect(applyMissionEdit(source, { kind: 'set', index: 0, mission: current })).toBe(source);
  });

  it('still converts after an edit', async () => {
    const edited = applyMissionEdit(sourceOf(TWO_MISSIONS), {
      kind: 'set',
      index: 1,
      mission: {
        ...readMapMissions(sourceOf(TWO_MISSIONS)).missions[1]!,
        debugName: 'Victory',
      },
    });
    const validation = await validateMapSource(edited);
    expect(validation.problems.filter((p) => p.severity === 'error')).toEqual([]);
    expect(validation.map?.script?.missions).toHaveLength(2);
  });
});

describe('mission graph helpers', () => {
  it('collects ActivateMission and CheckMission edges', () => {
    const edges = missionEdgesOf(readMapMissions(sourceOf(TWO_MISSIONS)).missions);
    expect(edges).toEqual([
      { from: 0, to: 1, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 1, to: 0, kind: 'CheckMission', where: 'goal', line: 1 },
    ]);
  });

  it('remaps only missionIndex tokens', () => {
    const map = new Map([
      [0, 2],
      [1, 0],
      [2, 1],
    ]);
    expect(
      remapMissionIndexes(
        [
          { opcode: 'ActivateMission', args: ['1'] },
          { opcode: 'ExploreArea', args: ['8', '0', '0', '0'] },
          { opcode: 'CheckMission', args: ['0'] },
        ],
        map,
      ),
    ).toEqual([
      { opcode: 'ActivateMission', args: ['0'] },
      { opcode: 'ExploreArea', args: ['8', '0', '0', '0'] },
      { opcode: 'CheckMission', args: ['2'] },
    ]);
  });
});

describe('formatMissionFile', () => {
  it('emits blank-line-separated MissionData sections', () => {
    expect(
      formatMissionFile(
        [
          { ...emptyMission(), debugName: 'A', goals: [{ opcode: 'True', args: [] }] },
          { ...emptyMission(), debugName: 'B', results: [{ opcode: 'Exit', args: [] }] },
        ],
        '\n',
      ),
    ).toBe(
      '[MissionData]\n' +
        'debuginfo "A"\n' +
        'description -1\n' +
        'goal "True"\n' +
        '\n' +
        '[MissionData]\n' +
        'debuginfo "B"\n' +
        'description -1\n' +
        'result "Exit"\n',
    );
  });
});
