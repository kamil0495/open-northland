import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../map-import/test/support/folder.js';
import { mapDat, plaintextMap } from '../../../map-import/test/support/maps.js';
import { applyHeaderEdit, readMapHeader } from '../../src/header/header.js';
import { MapEditError, type MapSource, openMapSource, readSourceFile } from '../../src/source/source.js';

function sourceOf(files: Record<string, string | Uint8Array>): MapSource {
  return openMapSource(treeOf(files));
}

/** A file's bytes as the characters they are, one per byte. */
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

describe('applyHeaderEdit', () => {
  it('writes a name in the code page of its table and leaves every other file as it was', () => {
    const source = sourceOf(plaintextMap('Wyspa'));
    const edited = applyHeaderEdit(source, { name: { pol: 'Wyspa Łowców' } });

    // CP1250: Ł is A3, ó is F3.
    expect(bytesOf(edited, 'text/pol/strings.ini')).toBe(
      '[text]\nstring "Wyspa \xa3owc\xf3w"\nstring "Opis"\n',
    );
    expect(readMapHeader(edited).name.pol).toBe('Wyspa Łowców');
    for (const path of ['map.dat', 'player.inc', 'mission.inc']) {
      expect(readSourceFile(edited, [path])).toBe(readSourceFile(source, [path]));
    }
  });

  it('adds a language the map has no table for, and a description through its own id', () => {
    const edited = applyHeaderEdit(sourceOf(plaintextMap('Wyspa')), {
      name: { eng: 'Island' },
      description: { pol: 'Nowy opis' },
    });

    expect(bytesOf(edited, 'text/eng/strings.ini')).toBe('[text]\r\nstringn 0 "Island"\r\n');
    expect(bytesOf(edited, 'text/pol/strings.ini')).toBe('[text]\nstring "Wyspa"\nstring "Nowy opis"\n');
  });

  it('follows the string ids a [misc_mapname] header names', () => {
    const edited = applyHeaderEdit(
      sourceOf({
        ...plaintextMap('x'),
        'misc.inc': '[misc_mapname]\nmapnamestringid 5\nmapdescriptionstringid 6\n',
        'text/pol/strings.ini': '[text]\nstringn 5 "Old"\nstringn 6 "Desc"\n',
      }),
      { name: { pol: 'New' } },
    );

    expect(bytesOf(edited, 'text/pol/strings.ini')).toBe('[text]\nstringn 5 "New"\nstringn 6 "Desc"\n');
  });

  it('writes music and listing into the sections where they stand, keeping the rest of the file', () => {
    const edited = applyHeaderEdit(
      sourceOf({
        ...plaintextMap('Wyspa'),
        'misc.inc':
          '// mine\n[misc_music]\nmusictype #DM_MUSIC_TYPE_CULTURE_VIKING\n[misc_maptype]\nmaptype 2\n',
      }),
      { musicType: 21, mapTypes: [4, 6], multiplayerOnly: true },
    );

    expect(bytesOf(edited, 'misc.inc')).toBe(
      '// mine\n[misc_music]\nmusictype 21\n[misc_maptype]\nmaptype 4\nmaptype 6\nmapmultiplayeronly\n',
    );
    expect(readMapHeader(edited)).toMatchObject({ musicType: 21, mapTypes: [4, 6], multiplayerOnly: true });
  });

  it('removes the music line and creates misc.inc when the folder has no header file', () => {
    const music = applyHeaderEdit(
      sourceOf({ ...plaintextMap('x'), 'misc.inc': '[misc_music]\nmusictype 5\n' }),
      {
        musicType: null,
      },
    );
    expect(bytesOf(music, 'misc.inc')).toBe('[misc_music]\n');
    expect(readMapHeader(music).musicType).toBeUndefined();

    const created = applyHeaderEdit(sourceOf(plaintextMap('x')), { mapTypes: [2] });
    expect(bytesOf(created, 'misc.inc')).toBe('[misc_maptype]\nmaptype 2\n');
  });

  it('returns the same map when every value is already held', () => {
    const source = sourceOf({
      ...plaintextMap('Wyspa'),
      'misc.inc': '[misc_music]\nmusictype #DM_MUSIC_TYPE_CULTURE_VIKING\n',
    });
    expect(applyHeaderEdit(source, { name: { pol: 'Wyspa' }, musicType: 2 })).toBe(source);
  });

  it('refuses a header that exists only in the packed map.cif', () => {
    const { 'player.inc': _roster, ...files } = plaintextMap('x');
    const packed = sourceOf({ ...files, 'map.cif': new Uint8Array(4) });
    expect(readMapHeader(packed).editable).toBe(false);
    expect(refusal(() => applyHeaderEdit(packed, { musicType: 3 }))).toBe('packed-file');
  });

  it('refuses a language whose texts are only in a packed strings.cif', () => {
    const source = sourceOf({ map: '', 'map.dat': mapDat(), 'text/eng/strings.cif': new Uint8Array(4) });
    expect(refusal(() => applyHeaderEdit(source, { name: { eng: 'Island' } }))).toBe('packed-file');
  });

  it('refuses text its code page cannot hold and values outside the format', () => {
    const source = sourceOf(plaintextMap('Wyspa'));
    expect(refusal(() => applyHeaderEdit(source, { name: { pol: 'Остров' } }))).toBe('unencodable');
    expect(refusal(() => applyHeaderEdit(source, { name: { pol: 'say "hi"' } }))).toBe('invalid-value');
    expect(refusal(() => applyHeaderEdit(source, { musicType: 39 }))).toBe('invalid-value');
    expect(refusal(() => applyHeaderEdit(source, { mapTypes: [7] }))).toBe('invalid-value');
    expect(refusal(() => applyHeaderEdit(source, { mapTypes: [4, 4] }))).toBe('invalid-value');
  });
});
