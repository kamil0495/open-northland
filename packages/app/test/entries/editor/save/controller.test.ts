import type { ExportedFile, SaveFormat } from '@open-northland/map-editor';
import { openC2m } from '@open-northland/map-import';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../../../map-import/test/support/maps.js';
import {
  createSaveController,
  type LossChoice,
  type SaveDialogs,
  type SaveOutcome,
} from '../../../../src/entries/editor/save/controller.js';
import type {
  ArchiveDestination,
  FolderDestination,
  SaveDestination,
} from '../../../../src/entries/editor/save/origin.js';
import type { DestinationPicker } from '../../../../src/entries/editor/save/picker.js';
import { EditorSession } from '../../../../src/entries/editor/session.js';

const ADDITIONS = '{"version":1,"mode":{"of":"x","name":1}}\n';

interface FolderLog {
  readonly destination: FolderDestination;
  readonly writes: ExportedFile[][];
}

function folder(name = 'out'): FolderLog {
  const writes: ExportedFile[][] = [];
  return {
    writes,
    destination: {
      kind: 'folder',
      name,
      write: async (files) => {
        writes.push([...files]);
      },
    },
  };
}

function archive(name = 'out.c2m'): { destination: ArchiveDestination; written: Uint8Array[] } {
  const written: Uint8Array[] = [];
  return {
    written,
    destination: {
      kind: 'archive',
      name,
      write: async (bytes) => {
        written.push(bytes);
      },
    },
  };
}

/** Dialogs that answer from a script and count how often they were asked. */
function dialogs(answers: { format?: SaveFormat | null; loss?: LossChoice } = {}) {
  const asked = { format: 0, loss: 0 };
  const double: SaveDialogs = {
    chooseFormat: async (current) => {
      asked.format++;
      return answers.format === undefined ? current : answers.format;
    },
    confirmLoss: async () => {
      asked.loss++;
      return answers.loss ?? 'anyway';
    },
  };
  return { double, asked };
}

function picker(...places: (SaveDestination | null)[]): DestinationPicker & { asked: SaveFormat[] } {
  const asked: SaveFormat[] = [];
  return {
    asked,
    downloadsOnly: false,
    choose: async (format) => {
      asked.push(format);
      return places.shift() ?? null;
    },
  };
}

function opened(
  files: Record<string, string | Uint8Array>,
  destination: SaveDestination | null,
  from: 'folder' | 'archive' = 'folder',
) {
  const session = new EditorSession();
  session.open('Wyspa', treeOf(files), from, destination);
  return session;
}

const saved = (outcome: SaveOutcome) => outcome.kind === 'saved';
const paths = (log: FolderLog) => log.writes.map((write) => write.map((file) => file.path));

describe('Save', () => {
  it('writes an unedited folder map nowhere, and only the changed files once edited', async () => {
    const out = folder();
    const session = opened(plaintextMap('Wyspa'), out.destination);
    const controller = createSaveController(session, dialogs().double, picker());

    expect(saved(await controller.save())).toBe(true);
    expect(out.writes).toEqual([]);

    session.editHeader('Rename', { name: { pol: 'Nowa' } });
    expect(session.view?.dirty).toBe(true);
    await controller.save();

    expect(paths(out)).toEqual([['text/pol/strings.ini']]);
    expect(session.view?.dirty).toBe(false);
  });

  it('writes the next edit against what the last save wrote', async () => {
    const out = folder();
    const session = opened(plaintextMap('Wyspa'), out.destination);
    const controller = createSaveController(session, dialogs().double, picker());

    session.editHeader('Rename', { name: { pol: 'Nowa' } });
    await controller.save();
    session.editHeader('Again', { name: { pol: 'Jeszcze' } });
    await controller.save();

    expect(paths(out)).toEqual([['text/pol/strings.ini'], ['text/pol/strings.ini']]);
  });

  it('keeps the map unsaved when the write fails, and says why', async () => {
    const failing: SaveDestination = {
      kind: 'folder',
      name: 'out',
      write: async () => {
        throw new Error('disk full');
      },
    };
    const session = opened(plaintextMap('Wyspa'), failing);
    session.editHeader('Rename', { name: { pol: 'Nowa' } });

    const outcome = await createSaveController(session, dialogs().double, picker()).save();

    expect(outcome).toMatchObject({ kind: 'failed' });
    expect(session.view?.dirty).toBe(true);
  });

  it('marks only the written state saved when an edit lands during the write', async () => {
    let session: EditorSession | undefined;
    const slow: SaveDestination = {
      kind: 'folder',
      name: 'out',
      write: async () => {
        session?.editHeader('During', { name: { pol: 'W trakcie' } });
      },
    };
    session = opened(plaintextMap('Wyspa'), slow);
    session.editHeader('Rename', { name: { pol: 'Nowa' } });

    await createSaveController(session, dialogs().double, picker()).save();

    expect(session.view?.dirty).toBe(true);
  });

  it('asks for a type and a place when the map has no place to go back to', async () => {
    const out = folder();
    const session = opened(plaintextMap('Wyspa'), null);
    const questions = dialogs({ format: 'folder' });
    const where = picker(out.destination);

    expect(saved(await createSaveController(session, questions.double, where).save())).toBe(true);

    expect(questions.asked.format).toBe(1);
    expect(where.asked).toEqual(['folder']);
    expect(paths(out)[0]).toContain('map.dat');
  });

  it('writes a c2m map back over its file as a whole, and opening that gives the same files', async () => {
    const source = archive();
    const session = opened(plaintextMap('Wyspa'), source.destination, 'archive');
    session.editHeader('Rename', { name: { pol: 'Nowa' } });

    await createSaveController(session, dialogs().double, picker()).save();

    const [bytes] = source.written;
    const again = await openC2m(bytes ?? new Uint8Array());
    expect(session.view?.origin.format).toBe('c2m');
    expect([...again.files.keys()].sort()).toEqual(
      [...(session.view?.source.tree.files.keys() ?? [])].sort(),
    );
    for (const [key, content] of session.view?.source.tree.files ?? []) {
      expect(Array.from(again.files.get(key) ?? [])).toEqual(Array.from(content));
    }
  });

  it('does not offer a download as the place to save to next time', async () => {
    const download: SaveDestination = { ...folder().destination, download: true };
    const session = opened(plaintextMap('Wyspa'), null);

    await createSaveController(session, dialogs({ format: 'folder' }).double, picker(download)).saveAs();

    expect(session.view?.dirty).toBe(false);
    expect(session.view?.origin.destination).toBeNull();
  });
});

describe('Save as', () => {
  it('writes everything to the new place and then saves there', async () => {
    const first = folder('first');
    const second = folder('second');
    const session = opened(plaintextMap('Wyspa'), first.destination);
    const controller = createSaveController(
      session,
      dialogs({ format: 'opennorthland' }).double,
      picker(second.destination),
    );

    await controller.saveAs();

    expect(paths(second)[0]).toEqual(expect.arrayContaining(['map.dat', 'opennorthland.json']));
    expect(session.view?.origin).toMatchObject({ format: 'opennorthland', destination: { name: 'second' } });
    expect(first.writes).toEqual([]);
  });

  it('writes nothing when the type or the place is dismissed, and the map stays unsaved', async () => {
    const out = folder();
    const session = opened(plaintextMap('Wyspa'), out.destination);
    session.editHeader('Rename', { name: { pol: 'Nowa' } });

    const noType = createSaveController(session, dialogs({ format: null }).double, picker(out.destination));
    expect((await noType.saveAs()).kind).toBe('cancelled');
    const noPlace = createSaveController(session, dialogs({ format: 'folder' }).double, picker());
    expect((await noPlace.saveAs()).kind).toBe('cancelled');

    expect(out.writes).toEqual([]);
    expect(session.view?.dirty).toBe(true);
  });
});

describe('a format without the additions of opennorthland', () => {
  const withAdditions = { ...plaintextMap('Wyspa'), 'opennorthland.json': ADDITIONS };

  it('never asks about a map that has none, nor when it is saved as opennorthland', async () => {
    const out = folder();
    const plain = opened(plaintextMap('Wyspa'), null);
    const questions = dialogs({ format: 'c2m' });
    await createSaveController(plain, questions.double, picker(archive().destination)).saveAs();

    const rich = opened(withAdditions, null);
    await createSaveController(rich, questions.double, picker(out.destination)).saveAs();
    const toOpennorthland = dialogs({ format: 'opennorthland' });
    await createSaveController(rich, toOpennorthland.double, picker(out.destination)).saveAs();

    expect(questions.asked.loss).toBe(1);
    expect(toOpennorthland.asked.loss).toBe(0);
  });

  it('writes nothing and leaves the map unsaved when the author cancels', async () => {
    const target = archive();
    const session = opened(withAdditions, null);
    session.editHeader('Rename', { name: { pol: 'Nowa' } });
    const questions = dialogs({ format: 'c2m', loss: 'cancel' });
    const where = picker(target.destination);

    const outcome = await createSaveController(session, questions.double, where).saveAs();

    expect(outcome.kind).toBe('cancelled');
    expect(target.written).toEqual([]);
    expect(where.asked).toEqual([]);
    expect(session.view?.dirty).toBe(true);
  });

  it('saves without the additions on "save anyway", and keeps them in the editor', async () => {
    const target = archive();
    const session = opened(withAdditions, null);
    const questions = dialogs({ format: 'c2m', loss: 'anyway' });

    await createSaveController(session, questions.double, picker(target.destination)).saveAs();

    const again = await openC2m(target.written[0] ?? new Uint8Array());
    expect(again.files.has('opennorthland.json')).toBe(false);
    expect(session.view?.source.tree.files.has('opennorthland.json')).toBe(true);
  });

  it('saves a c2m map as opennorthland in a folder when that is chosen', async () => {
    const out = folder();
    const session = opened(withAdditions, archive().destination, 'archive');
    const questions = dialogs({ loss: 'opennorthland' });
    const where = picker(out.destination);

    await createSaveController(session, questions.double, where).save();

    expect(where.asked).toEqual(['opennorthland']);
    const files = out.writes[0] ?? [];
    expect(new TextDecoder().decode(files.find((file) => file.path === 'opennorthland.json')?.bytes)).toBe(
      ADDITIONS,
    );
  });

  it('adds the additions file to the folder it came from when that is chosen', async () => {
    const out = folder();
    const session = opened({ ...withAdditions }, out.destination);
    // A folder map read without the file saves in the original layout; this one is read with it, so
    // force the lossy format through the origin.
    const source = session.view?.source;
    expect(session.view?.origin.format).toBe('opennorthland');
    if (source === undefined) throw new Error('no map open');
    session.markSaved(source, { format: 'folder', destination: out.destination });

    const questions = dialogs({ loss: 'opennorthland' });
    await createSaveController(session, questions.double, picker()).save();

    expect(paths(out)[0]).toContain('opennorthland.json');
  });
});
