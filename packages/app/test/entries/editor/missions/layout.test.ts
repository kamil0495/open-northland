import type { MissionEdge, MissionView } from '@open-northland/map-editor';
import { emptyMission } from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { layoutMissionGraph } from '../../../../src/entries/editor/missions/layout.js';

function mission(partial: Partial<MissionView>): MissionView {
  return { ...emptyMission(), ...partial };
}

describe('layoutMissionGraph', () => {
  it('exposes flow, tree and wide styles that keep boot roots on the left', () => {
    const missions = [
      mission({ debugName: 'Boot', active: true }),
      mission({ debugName: 'Next' }),
      mission({ debugName: 'Idle' }),
    ];
    const edges: MissionEdge[] = [{ from: 0, to: 1, kind: 'ActivateMission', where: 'result', line: 0 }];
    for (const style of ['flow', 'tree', 'wide'] as const) {
      const layout = layoutMissionGraph(missions, edges, style);
      expect(layout.style).toBe(style);
      expect(layout.positions.get(0)?.layer).toBe(0);
      expect(layout.positions.get(1)?.layer).toBe(1);
      expect(layout.positions.get(0)!.x).toBeLessThan(layout.positions.get(1)!.x);
      expect(layout.positions.get(2)?.orphan).toBe(true);
    }
  });

  it('puts active boot missions on the left and activations to the right', () => {
    const missions = [
      mission({ debugName: 'BootA', active: true, results: [{ opcode: 'ActivateMission', args: ['2'] }] }),
      mission({ debugName: 'BootB', active: true, results: [{ opcode: 'ActivateMission', args: ['2'] }] }),
      mission({
        debugName: 'Win',
        results: [{ opcode: 'MissionWon', args: ['0'] }],
      }),
      mission({ debugName: 'Idle' }),
    ];
    const edges: MissionEdge[] = [
      { from: 0, to: 2, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 1, to: 2, kind: 'ActivateMission', where: 'result', line: 0 },
    ];
    const layout = layoutMissionGraph(missions, edges);
    expect(layout.starts).toEqual([0, 1]);
    expect(layout.positions.get(0)?.layer).toBe(0);
    expect(layout.positions.get(1)?.layer).toBe(0);
    expect(layout.positions.get(2)?.layer).toBe(1);
    expect(layout.positions.get(3)?.orphan).toBe(true);
    expect(layout.positions.get(2)!.x).toBeGreaterThan(layout.positions.get(0)!.x);
    expect(layout.positions.get(3)!.y).toBeGreaterThan(layout.positions.get(0)!.y);
  });

  it('uses longest-path layers so a join sits right of the longest feeder chain', () => {
    // 0 → 1 → 2 → 3 and also 0 → 3: longest path puts 3 at layer 3.
    const missions = [
      mission({ debugName: 'Boot', active: true }),
      mission({ debugName: 'A' }),
      mission({ debugName: 'B' }),
      mission({ debugName: 'C' }),
    ];
    const edges: MissionEdge[] = [
      { from: 0, to: 1, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 1, to: 2, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 2, to: 3, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 0, to: 3, kind: 'ActivateMission', where: 'result', line: 1 },
    ];
    const layout = layoutMissionGraph(missions, edges);
    expect(layout.positions.get(3)?.layer).toBe(3);
  });

  it('places an IsMissionDone join to the right of every prerequisite', () => {
    // Boot activates A and B; Join waits until both are done.
    const missions = [
      mission({ debugName: 'Boot', active: true }),
      mission({ debugName: 'A' }),
      mission({ debugName: 'B' }),
      mission({
        debugName: 'Join',
        goals: [
          { opcode: 'IsMissionDone', args: ['1'] },
          { opcode: 'IsMissionDone', args: ['2'] },
        ],
      }),
    ];
    const edges: MissionEdge[] = [
      { from: 0, to: 1, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 0, to: 2, kind: 'ActivateMission', where: 'result', line: 1 },
      { from: 3, to: 1, kind: 'IsMissionDone', where: 'goal', line: 0 },
      { from: 3, to: 2, kind: 'IsMissionDone', where: 'goal', line: 1 },
    ];
    const layout = layoutMissionGraph(missions, edges, 'flow');
    expect(layout.positions.get(1)?.layer).toBe(1);
    expect(layout.positions.get(2)?.layer).toBe(1);
    expect(layout.positions.get(3)?.layer).toBe(2);
    expect(layout.positions.get(3)!.x).toBeGreaterThan(layout.positions.get(1)!.x);
    expect(layout.positions.get(3)!.x).toBeGreaterThan(layout.positions.get(2)!.x);
    expect(layout.positions.get(3)?.orphan).toBe(false);
  });

  it('orders siblings by predecessor barycentre to reduce crossings', () => {
    const missions = [
      mission({ debugName: 'Boot', active: true }),
      mission({ debugName: 'Top' }),
      mission({ debugName: 'Bottom' }),
      mission({ debugName: 'ChildOfTop' }),
      mission({ debugName: 'ChildOfBottom' }),
    ];
    const edges: MissionEdge[] = [
      { from: 0, to: 1, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 0, to: 2, kind: 'ActivateMission', where: 'result', line: 1 },
      { from: 1, to: 3, kind: 'ActivateMission', where: 'result', line: 0 },
      { from: 2, to: 4, kind: 'ActivateMission', where: 'result', line: 0 },
    ];
    const layout = layoutMissionGraph(missions, edges);
    expect(layout.positions.get(1)!.y).toBeLessThan(layout.positions.get(2)!.y);
    expect(layout.positions.get(3)!.y).toBeLessThan(layout.positions.get(4)!.y);
  });
});
