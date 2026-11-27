import { describe, expect, it } from 'vitest';
import { MapEditError } from '../../src/source/source.js';
import { hasSection, setKeyLines, setStringText } from '../../src/text/ini-lines.js';

describe('setKeyLines', () => {
  const header =
    '// header\r\n[misc_mapname]\r\nmapnamestringid 5\r\n\r\n[misc_maptype]\r\n' +
    'maptype #CLEAN_MAP_TYPE_MULTI_PLAYER_FREE // mp\r\nmaptype 2\r\nmapmultiplayeronly\r\n';

  it('replaces a key in place, drops its repeats and keeps every other row and the line ending', () => {
    expect(setKeyLines(header, 'misc_maptype', 'maptype', ['maptype 1'])).toBe(
      '// header\r\n[misc_mapname]\r\nmapnamestringid 5\r\n\r\n[misc_maptype]\r\nmaptype 1\r\nmapmultiplayeronly\r\n',
    );
  });

  it('adds a missing key after the last row of its section, before the next section', () => {
    expect(
      setKeyLines(
        '[misc_maptype]\nmapmultiplayeronly\n\n[misc_music]\nmusictype 1\n',
        'misc_maptype',
        'maptype',
        ['maptype 4'],
      ),
    ).toBe('[misc_maptype]\nmapmultiplayeronly\nmaptype 4\n\n[misc_music]\nmusictype 1\n');
  });

  it('appends a missing section after a blank row', () => {
    expect(
      setKeyLines('[misc_music]\nmusictype 3\n\n[other]\nx 1\n', 'misc_maptype', 'maptype', ['maptype 4']),
    ).toBe('[misc_music]\nmusictype 3\n\n[other]\nx 1\n\n[misc_maptype]\nmaptype 4\n');
  });

  it('removes a key when given no lines, and does nothing for a key or section that is not there', () => {
    const text = '[misc_maptype]\nmaptype 2\nmapmultiplayeronly\n';
    expect(setKeyLines(text, 'misc_maptype', 'mapmultiplayeronly', [])).toBe('[misc_maptype]\nmaptype 2\n');
    expect(setKeyLines(text, 'misc_maptype', 'mapcampaignid', [])).toBe(text);
    expect(setKeyLines(text, 'misc_music', 'musictype', [])).toBe(text);
  });

  it('starts a file from nothing', () => {
    expect(setKeyLines('', 'misc_music', 'musictype', ['musictype 2'])).toBe('[misc_music]\nmusictype 2\n');
  });
});

describe('hasSection', () => {
  it('finds a section by name, ignoring a commented one', () => {
    expect(hasSection('[misc_music]\nmusictype 2\n', 'misc_music')).toBe(true);
    expect(hasSection('// [misc_music]\n[other]\n', 'misc_music')).toBe(false);
  });
});

describe('setStringText', () => {
  const table = '[text]\nstring "Name"\nstring "Desc" // d\nstringn 7 "Seven"\nstring "Eight"\n';

  it('rewrites the row an id lands on, numbering bare strings as the importer does', () => {
    expect(setStringText(table, 1, 'New')).toBe(
      '[text]\nstring "Name"\nstring "New" // d\nstringn 7 "Seven"\nstring "Eight"\n',
    );
    expect(setStringText(table, 8, 'E')).toBe(
      '[text]\nstring "Name"\nstring "Desc" // d\nstringn 7 "Seven"\nstring "E"\n',
    );
  });

  it('adds an id the table lacks as a stringn row at the end of [text]', () => {
    expect(setStringText(table, 20, 'Twenty')).toBe(`${table}stringn 20 "Twenty"\n`);
  });

  it('rewrites the last row of an id, the one a reader keeps', () => {
    expect(setStringText('[text]\nstringn 3 "a"\nstringn 3 "b"\n', 3, 'c')).toBe(
      '[text]\nstringn 3 "a"\nstringn 3 "c"\n',
    );
  });

  it('refuses a table whose ids a multiplier renumbers', () => {
    expect(() => setStringText('[control]\nstringidmultiplier 2\n[text]\nstring "a"\n', 0, 'b')).toThrow(
      MapEditError,
    );
  });
});
