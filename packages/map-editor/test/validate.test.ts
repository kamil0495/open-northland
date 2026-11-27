import { describe, expect, it } from 'vitest';
import { treeOf } from '../../map-import/test/support/folder.js';
import { plaintextMap } from '../../map-import/test/support/maps.js';
import { applyHeaderEdit } from '../src/header/header.js';
import { openMapSource, writeSourceFile } from '../src/source/source.js';
import { validateMapSource } from '../src/validate.js';

describe('validateMapSource', () => {
  it('converts the map as an import does, so an edit shows in what the game loads', async () => {
    const source = applyHeaderEdit(openMapSource(treeOf(plaintextMap('Wyspa'))), {
      name: { pol: 'Nowa Wyspa' },
      musicType: 7,
    });

    const { map, problems } = await validateMapSource(source);

    expect(problems).toEqual([]);
    expect(map?.meta).toMatchObject({ name: { pol: 'Nowa Wyspa' }, musicType: 7 });
  });

  it('reports a map.dat that does not decode as an error', async () => {
    const source = writeSourceFile(
      openMapSource(treeOf(plaintextMap('Wyspa'))),
      ['map.dat'],
      Uint8Array.of(1, 2, 3),
    );

    const { map, problems } = await validateMapSource(source);

    expect(map).toBeUndefined();
    expect(problems).toHaveLength(1);
    expect(problems[0]?.severity).toBe('error');
  });
});
