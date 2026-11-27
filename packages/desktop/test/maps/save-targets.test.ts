import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createMapTargets,
  parseFilesToWrite,
  withMapFileExtension,
  writeMapArchive,
  writeMapFolder,
} from '../../src/maps/save-targets.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'on-save-targets-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = async (...path: string[]) => Array.from(await readFile(join(root, ...path)));

describe('parseFilesToWrite', () => {
  it('refuses a path that leaves the folder, a file the editor does not know and a repeated path', () => {
    for (const path of [
      '../map.dat',
      'a/../../map.dat',
      '/map.dat',
      'C:/map.dat',
      'a//map.dat',
      'notes.txt',
    ]) {
      expect(() => parseFilesToWrite([{ path, bytes: bytes(1) }]), path).toThrow();
    }
    expect(() =>
      parseFilesToWrite([
        { path: 'map.dat', bytes: bytes(1) },
        { path: 'MAP.DAT', bytes: bytes(2) },
      ]),
    ).toThrow();
    expect(() => parseFilesToWrite([{ path: 'map.dat', bytes: 'text' }])).toThrow();
    expect(() => parseFilesToWrite('map.dat')).toThrow();
  });

  it('accepts the files of a map folder, nested ones too', () => {
    expect(
      parseFilesToWrite([
        { path: 'map.dat', bytes: bytes(1) },
        { path: 'text/pol/strings.ini', bytes: bytes(2) },
      ]).map((file) => file.path),
    ).toEqual(['map.dat', 'text/pol/strings.ini']);
  });
});

describe('writeMapFolder', () => {
  it('writes nested files, creating folders, and leaves the other files of the folder alone', async () => {
    await writeFile(join(root, 'other.txt'), 'keep');
    await writeFile(join(root, 'map.dat'), 'old');

    const result = await writeMapFolder(root, [
      { path: 'map.dat', bytes: bytes(1, 2) },
      { path: 'text/pol/strings.ini', bytes: bytes(3) },
    ]);

    expect(result).toEqual({ kind: 'written' });
    expect(await text('map.dat')).toEqual([1, 2]);
    expect(await text('text', 'pol', 'strings.ini')).toEqual([3]);
    expect((await readdir(root)).sort()).toEqual(['map.dat', 'other.txt', 'text']);
  });

  it('stops at a file it cannot write and reports what it wrote', async () => {
    await mkdir(join(root, 'text'));
    await writeFile(join(root, 'text', 'pol'), 'a file where a folder belongs');

    const result = await writeMapFolder(root, [
      { path: 'map.dat', bytes: bytes(1) },
      { path: 'text/pol/strings.ini', bytes: bytes(2) },
      { path: 'player.inc', bytes: bytes(3) },
    ]);

    expect(result).toMatchObject({
      kind: 'failed',
      written: ['map.dat'],
      failed: 'text/pol/strings.ini',
      total: 3,
    });
    expect(await readdir(root)).not.toContain('player.inc');
  });

  it('does not write through a link, in the folder or at a file', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'on-save-outside-'));
    try {
      await symlink(outside, join(root, 'text'), 'junction');
      const viaFolder = await writeMapFolder(root, [{ path: 'text/pol/strings.ini', bytes: bytes(1) }]);
      expect(viaFolder.kind).toBe('failed');
      expect(await readdir(outside)).toEqual([]);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('leaves no temporary file behind', async () => {
    await writeMapFolder(root, [{ path: 'map.dat', bytes: bytes(1) }]);
    expect(await readdir(root)).toEqual(['map.dat']);
  });

  it('reports a folder that is not there', async () => {
    const result = await writeMapFolder(join(root, 'missing'), [{ path: 'map.dat', bytes: bytes(1) }]);
    expect(result.kind).toBe('failed');
  });
});

describe('writeMapArchive', () => {
  it('replaces the file whole and refuses anything but bytes', async () => {
    const file = join(root, 'map.c2m');
    await writeFile(file, 'old');
    expect(await writeMapArchive(file, bytes(7, 8))).toEqual({ kind: 'written' });
    expect(Array.from(await readFile(file))).toEqual([7, 8]);
    expect((await writeMapArchive(file, 'text')).kind).toBe('failed');
    expect(await readdir(root)).toEqual(['map.c2m']);
  });
});

describe('createMapTargets', () => {
  it('hands out tokens that only name the kind of place they were made for', () => {
    const targets = createMapTargets();
    const folder = targets.remember(root, 'folder');

    expect(targets.path(folder.token, 'folder')).toBe(root);
    expect(() => targets.path(folder.token, 'file')).toThrow();
    expect(() => targets.path('made-up', 'folder')).toThrow();
    expect(() => targets.path(undefined, 'folder')).toThrow();
  });

  it('remembers a picked folder, and of the picked files only a c2m', () => {
    const targets = createMapTargets();
    expect(targets.rememberPick(join(root, 'maps'), 'folder')).toBeDefined();
    expect(targets.rememberPick(join(root, 'Map.C2M'), 'file')).toBeDefined();
    expect(targets.rememberPick(join(root, 'map.zip'), 'file')).toBeUndefined();
  });

  it('forgets the oldest token after sixteen', () => {
    const targets = createMapTargets();
    const first = targets.remember(root, 'folder');
    for (let i = 0; i < 16; i++) targets.remember(root, 'folder');
    expect(() => targets.path(first.token, 'folder')).toThrow();
  });
});

describe('withMapFileExtension', () => {
  it('adds the extension a save dialog left out', () => {
    expect(withMapFileExtension('maps/a')).toBe('maps/a.c2m');
    expect(withMapFileExtension('maps/a.C2M')).toBe('maps/a.C2M');
  });
});
