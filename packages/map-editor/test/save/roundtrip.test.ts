import { openC2m } from '@open-northland/map-import';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../map-import/test/support/folder.js';
import { plaintextMap, under } from '../../../map-import/test/support/maps.js';
import { applyHeaderEdit } from '../../src/header/header.js';
import { exportMapSource, type SaveFormat } from '../../src/save/export.js';
import { type MapSource, openMapSource } from '../../src/source/source.js';
import { validateMapSource } from '../../src/validate.js';

const ADDITIONS = '{"version":1,"mode":{"of":"x","name":1}}\n';

/** Every file of the map folder, by lower-cased path relative to it, with its bytes as text. */
function contents(source: MapSource): Map<string, number[]> {
  const prefix = source.folder === '' ? '' : `${source.folder}/`;
  return new Map(
    [...source.tree.files]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, bytes]) => [key.slice(prefix.length), Array.from(bytes)]),
  );
}

async function reopened(source: MapSource, format: SaveFormat): Promise<MapSource> {
  const out = exportMapSource(source, format);
  if (out.kind === 'c2m') return openMapSource(await openC2m(out.bytes));
  return openMapSource(treeOf(Object.fromEntries(out.files.map((file) => [`map/${file.path}`, file.bytes]))));
}

const LAYOUTS: Record<string, Record<string, string | Uint8Array>> = {
  'at the root': plaintextMap('Wyspa'),
  'in a folder': under('Wyspa', plaintextMap('Wyspa')),
  'with its own spelling': Object.fromEntries(
    Object.entries(plaintextMap('Wyspa')).map(([path, data]) => [
      path.replace('player.inc', 'Player.INC'),
      data,
    ]),
  ),
};

describe('saving a map and opening it again', () => {
  for (const [layout, files] of Object.entries(LAYOUTS)) {
    for (const format of ['folder', 'opennorthland', 'c2m'] as const) {
      it(`keeps every file of a map ${layout} saved as ${format}`, async () => {
        const source = openMapSource(treeOf(files));
        const expected = contents(source);
        if (format === 'opennorthland')
          expected.set('opennorthland.json', Array.from(new TextEncoder().encode('{"version":1}\n')));

        const again = await reopened(source, format);

        expect(contents(again)).toEqual(expected);
        expect((await validateMapSource(again)).problems).toEqual([]);
      });
    }
  }

  it('keeps an edit, and converts to the same map the edited source does', async () => {
    const source = applyHeaderEdit(openMapSource(treeOf(plaintextMap('Wyspa'))), {
      name: { pol: 'Nowa Wyspa' },
    });
    const direct = (await validateMapSource(source)).map;

    for (const format of ['folder', 'opennorthland', 'c2m'] as const) {
      const again = await reopened(source, format);
      expect((await validateMapSource(again)).map?.meta).toEqual(direct?.meta);
    }
  });

  it('keeps the spelling of a file name, in a folder and in a c2m', async () => {
    const source = openMapSource(treeOf(LAYOUTS['with its own spelling'] ?? {}));

    const folder = exportMapSource(source, 'folder');
    const c2m = await reopened(source, 'c2m');

    expect(folder.kind === 'folder' && folder.files.map((file) => file.path)).toContain('Player.INC');
    expect([...c2m.tree.names.values()]).toContain('Player.INC');
  });

  it('holds opennorthland.json only in the opennorthland layout, with its bytes untouched', async () => {
    const source = openMapSource(treeOf({ ...plaintextMap('Wyspa'), 'opennorthland.json': ADDITIONS }));

    const kept = await reopened(source, 'opennorthland');
    const dropped = await reopened(source, 'folder');
    const droppedFromC2m = await reopened(source, 'c2m');

    expect(new TextDecoder().decode(Uint8Array.from(contents(kept).get('opennorthland.json') ?? []))).toBe(
      ADDITIONS,
    );
    expect(contents(dropped).has('opennorthland.json')).toBe(false);
    expect(contents(droppedFromC2m).has('opennorthland.json')).toBe(false);
  });

  it('keeps a packed map.cif byte for byte though no edit can touch it', async () => {
    const cif = Uint8Array.of(9, 8, 7, 0, 255);
    const source = openMapSource(treeOf({ ...plaintextMap('Wyspa'), 'map.cif': cif }));

    for (const format of ['folder', 'c2m'] as const) {
      expect(contents(await reopened(source, format)).get('map.cif')).toEqual(Array.from(cif));
    }
  });
});
