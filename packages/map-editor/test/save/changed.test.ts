import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../map-import/test/support/maps.js';
import { lostInFormat } from '../../src/save/capabilities.js';
import { changedFiles } from '../../src/save/export.js';
import { openMapSource, writeSourceFile } from '../../src/source/source.js';

const encode = (text: string) => new TextEncoder().encode(text);
const withAdditions = (json: string) =>
  openMapSource(treeOf({ ...plaintextMap('Wyspa'), 'opennorthland.json': json }));

describe('changedFiles', () => {
  it('lists only the files an edit replaced or added', () => {
    const saved = openMapSource(treeOf(plaintextMap('Wyspa')));
    const edited = writeSourceFile(
      writeSourceFile(saved, ['player.inc'], encode('x')),
      ['new.inc'],
      encode('y'),
    );

    expect(changedFiles(saved, edited, 'folder').map((file) => file.path)).toEqual(['player.inc', 'new.inc']);
    expect(changedFiles(saved, saved, 'folder')).toEqual([]);
  });

  it('does not count the additions marker it supplies as a change', () => {
    const saved = openMapSource(treeOf(plaintextMap('Wyspa')));
    const edited = writeSourceFile(saved, ['player.inc'], encode('x'));

    expect(changedFiles(saved, edited, 'opennorthland').map((file) => file.path)).toEqual(['player.inc']);
  });
});

describe('lostInFormat', () => {
  it('reports nothing for a map without additions, and nothing when they are kept', () => {
    const plain = openMapSource(treeOf(plaintextMap('Wyspa')));
    expect(lostInFormat(plain, 'c2m')).toEqual([]);
    expect(lostInFormat(withAdditions('{"version":1,"mode":{"of":"x","name":1}}'), 'opennorthland')).toEqual(
      [],
    );
  });

  it('names what the other layouts would drop', () => {
    const source = withAdditions(
      JSON.stringify({
        version: 1,
        mode: { of: 'x', name: 1 },
        roomDefaults: { oreYield: 3 },
        objects: [{ from: 'a', to: 'b', hx: 1, hy: 2 }],
        modules: { siege: { version: 1 }, heroes: { version: 1 } },
      }),
    );

    for (const format of ['folder', 'c2m'] as const) {
      expect(lostInFormat(source, format)).toEqual([
        'mode',
        'roomDefaults',
        'objects',
        'module:siege',
        'module:heroes',
      ]);
    }
  });

  it('ignores empty sections and reports a file it cannot read as unreadable', () => {
    expect(lostInFormat(withAdditions('{"version":1,"objects":[],"roomDefaults":{}}'), 'folder')).toEqual([]);
    expect(lostInFormat(withAdditions('{nope'), 'folder')).toEqual(['unreadable']);
  });
});
