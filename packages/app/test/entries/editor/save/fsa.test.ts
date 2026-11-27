import { describe, expect, it } from 'vitest';
import {
  archiveDestination,
  type DirectoryHandleLike,
  type FileHandleLike,
  folderDestination,
  readFolderHandle,
} from '../../../../src/entries/editor/save/fsa.js';
import { PartialWriteError } from '../../../../src/entries/editor/save/origin.js';

class FakeFile implements FileHandleLike {
  readonly kind = 'file' as const;
  writes = 0;
  constructor(
    readonly name: string,
    public bytes: Uint8Array,
    private readonly failOnWrite = false,
  ) {}
  async getFile(): Promise<Blob> {
    return new Blob([new Uint8Array(this.bytes)]);
  }
  async createWritable() {
    return {
      write: async (data: Uint8Array) => {
        if (this.failOnWrite) throw new Error('read-only');
        this.bytes = data;
        this.writes++;
      },
      close: async () => {},
    };
  }
}

class FakeDirectory implements DirectoryHandleLike {
  readonly kind = 'directory' as const;
  readonly entries = new Map<string, FakeDirectory | FakeFile>();
  constructor(readonly name: string) {}
  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDirectory> {
    const found = this.entries.get(name);
    if (found instanceof FakeDirectory) return found;
    if (options?.create !== true || found !== undefined) throw new Error(`no folder ${name}`);
    const made = new FakeDirectory(name);
    this.entries.set(name, made);
    return made;
  }
  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFile> {
    const found = this.entries.get(name);
    if (found instanceof FakeFile) return found;
    if (options?.create !== true || found !== undefined) throw new Error(`no file ${name}`);
    const made = new FakeFile(name, new Uint8Array());
    this.entries.set(name, made);
    return made;
  }
  async *values() {
    yield* this.entries.values();
  }
}

const bytes = (...values: number[]) => Uint8Array.from(values);

describe('folderDestination', () => {
  it('writes the files it is given, creating folders, and touches no other file of the folder', async () => {
    const root = new FakeDirectory('Wyspa');
    const untouched = new FakeFile('notes.txt', bytes(9));
    const mapDat = new FakeFile('map.dat', bytes(1));
    root.entries.set('notes.txt', untouched);
    root.entries.set('map.dat', mapDat);

    await folderDestination(root).write([
      { path: 'map.dat', bytes: bytes(2) },
      { path: 'text/pol/strings.ini', bytes: bytes(3) },
    ]);

    expect(Array.from(mapDat.bytes)).toEqual([2]);
    const text = await (await root.getDirectoryHandle('text')).getDirectoryHandle('pol');
    expect(Array.from((await text.getFileHandle('strings.ini')).bytes)).toEqual([3]);
    expect(untouched.writes).toBe(0);
    expect(Array.from(untouched.bytes)).toEqual([9]);
  });

  it('reports which files were written when one fails', async () => {
    const root = new FakeDirectory('Wyspa');
    root.entries.set('player.inc', new FakeFile('player.inc', bytes(1), true));

    const error = await folderDestination(root)
      .write([
        { path: 'map.dat', bytes: bytes(1) },
        { path: 'player.inc', bytes: bytes(2) },
        { path: 'mission.inc', bytes: bytes(3) },
      ])
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PartialWriteError);
    expect(error).toMatchObject({
      written: ['map.dat'],
      failed: 'player.inc',
      total: 3,
      message: 'read-only',
    });
  });
});

describe('archiveDestination', () => {
  it('replaces the whole file, asking for write permission first', async () => {
    const file = new FakeFile('map.c2m', bytes(1, 2, 3));
    const asked: unknown[] = [];
    Object.assign(file, {
      requestPermission: async (descriptor: unknown) => {
        asked.push(descriptor);
        return 'granted';
      },
    });

    await archiveDestination(file).write(bytes(7));

    expect(Array.from(file.bytes)).toEqual([7]);
    expect(asked).toEqual([{ mode: 'readwrite' }]);
  });

  it('writes nothing when the permission is denied', async () => {
    const file = new FakeFile('map.c2m', bytes(1));
    Object.assign(file, { requestPermission: async () => 'denied' });

    await expect(archiveDestination(file).write(bytes(7))).rejects.toThrow(/permission/);
    expect(file.writes).toBe(0);
  });
});

describe('readFolderHandle', () => {
  it('reads only the map files, nested ones too, spelled as the folder spells them', async () => {
    const root = new FakeDirectory('Wyspa');
    root.entries.set('Map.dat', new FakeFile('Map.dat', bytes(1)));
    root.entries.set('photo.jpg', new FakeFile('photo.jpg', bytes(2)));
    const text = new FakeDirectory('text');
    const pol = new FakeDirectory('pol');
    pol.entries.set('strings.ini', new FakeFile('strings.ini', bytes(3)));
    text.entries.set('pol', pol);
    root.entries.set('text', text);

    const tree = await readFolderHandle(root);

    expect([...tree.files.keys()].sort()).toEqual(['map.dat', 'text/pol/strings.ini']);
    expect(tree.names.get('map.dat')).toBe('Map.dat');
    expect(Array.from(tree.files.get('text/pol/strings.ini') ?? [])).toEqual([3]);
  });
});
