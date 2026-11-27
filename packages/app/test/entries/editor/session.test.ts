import { MapEditError } from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../../map-import/test/support/maps.js';
import { EditorSession, type EditorView } from '../../../src/entries/editor/session.js';

function openedSession(): EditorSession {
  const session = new EditorSession();
  session.open('Wyspa', treeOf(plaintextMap('Wyspa')));
  return session;
}

/** Resolves once the session publishes a view whose conversion has finished. */
function settled(session: EditorSession): Promise<EditorView> {
  return new Promise((resolve) => {
    const settle = (view: EditorView | null): void => {
      if (view !== null && !view.validating) {
        unsubscribe();
        resolve(view);
      }
    };
    const unsubscribe = session.subscribe(settle);
    settle(session.view);
  });
}

describe('EditorSession', () => {
  it('shows the opened map at once and the importer verdict once it converts', async () => {
    const session = openedSession();

    expect(session.view).toMatchObject({ folderName: 'Wyspa', validating: true, dirty: false });
    const view = await settled(session);

    expect(view.validation?.problems).toEqual([]);
    expect(view.validation?.map?.meta.name).toEqual({ pol: 'Wyspa' });
  });

  it('keeps an edit undoable and marks the map dirty', async () => {
    const session = openedSession();

    session.editHeader('Rename', { name: { pol: 'Nowa Wyspa' } });
    const edited = await settled(session);
    expect(edited).toMatchObject({ dirty: true, undoLabel: 'Rename' });
    expect(edited.header.name.pol).toBe('Nowa Wyspa');
    expect(edited.validation?.map?.meta.name).toEqual({ pol: 'Nowa Wyspa' });

    session.undo();
    expect(session.view).toMatchObject({ dirty: false, redoLabel: 'Rename' });
    expect(session.view?.header.name.pol).toBe('Wyspa');
    session.redo();
    expect(session.view?.header.name.pol).toBe('Nowa Wyspa');
  });

  it('turns down an edit the writer refuses, leaving the map and its history alone', async () => {
    const session = openedSession();
    const before = (await settled(session)).source;

    session.editHeader('Rename', { name: { pol: 'Ж' } });

    expect(session.view?.refusal).toMatch(/Ж/);
    expect(session.view?.source).toBe(before);
    expect(session.view?.undoLabel).toBeUndefined();
    session.editHeader('Rename', { name: { pol: 'Wyspa 2' } });
    expect(session.view?.refusal).toBeNull();
  });

  it('drops a verdict that a newer change has overtaken', async () => {
    const session = openedSession();

    session.editHeader('First', { musicType: 3 });
    session.editHeader('Second', { musicType: 4 });
    const view = await settled(session);

    expect(view.validation?.map?.meta.musicType).toBe(4);
  });

  it('rejects a folder that holds no map', () => {
    expect(() => new EditorSession().open('Empty', treeOf({}))).toThrow(MapEditError);
  });
});
