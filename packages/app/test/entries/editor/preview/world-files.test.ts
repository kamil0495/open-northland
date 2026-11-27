import { applyHeaderEdit, openMapSource, writeSourceFile } from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../../../map-import/test/support/maps.js';
import { sameWorldFiles, worldFilesOf } from '../../../../src/entries/editor/preview/world-files.js';

describe('world files', () => {
  const source = openMapSource(treeOf(plaintextMap('Wyspa')));

  it('is unchanged by a header edit, which touches no file the world is built from', () => {
    const edited = applyHeaderEdit(source, { name: { pol: 'Nowa' }, musicType: 5 });

    expect(sameWorldFiles(worldFilesOf(source), worldFilesOf(edited))).toBe(true);
  });

  it('changes when the terrain file or the placed entities change', () => {
    const terrain = writeSourceFile(source, ['map.dat'], Uint8Array.of(1));
    const placed = writeSourceFile(
      source,
      ['staticobjects.inc'],
      new TextEncoder().encode('[StaticObjects]\n'),
    );

    expect(sameWorldFiles(worldFilesOf(source), worldFilesOf(terrain))).toBe(false);
    expect(sameWorldFiles(worldFilesOf(source), worldFilesOf(placed))).toBe(false);
  });
});
