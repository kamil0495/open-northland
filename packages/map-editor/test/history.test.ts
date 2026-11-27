import { describe, expect, it } from 'vitest';
import { EditHistory } from '../src/history.js';
import { type MapSource, writeSourceFile } from '../src/source/source.js';

const base: MapSource = {
  tree: { files: new Map([['map.dat', Uint8Array.of(0)]]), names: new Map() },
  folder: '',
};

function withNote(text: string) {
  return (source: MapSource): MapSource =>
    writeSourceFile(source, ['note.txt'], new TextEncoder().encode(text));
}

function note(source: MapSource): string | undefined {
  const bytes = source.tree.files.get('note.txt');
  return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
}

describe('EditHistory', () => {
  it('undoes and redoes a step, and a new edit drops what could be redone', () => {
    const history = new EditHistory(base);
    history.apply('first', withNote('a'));
    history.apply('second', withNote('b'));
    expect(history.undoLabel).toBe('second');

    expect(history.undo()).toBe(true);
    expect(note(history.current)).toBe('a');
    expect(history.redoLabel).toBe('second');

    history.apply('third', withNote('c'));
    expect(history.redo()).toBe(false);
    expect(history.undo()).toBe(true);
    expect(note(history.current)).toBe('a');
    expect(history.undo()).toBe(true);
    expect(history.current).toBe(base);
    expect(history.undo()).toBe(false);
  });

  it('is dirty from the first change until saved, and again after undoing past the save', () => {
    const history = new EditHistory(base);
    expect(history.dirty).toBe(false);
    history.apply('edit', withNote('a'));
    expect(history.dirty).toBe(true);
    history.markSaved();
    expect(history.dirty).toBe(false);
    history.undo();
    expect(history.dirty).toBe(true);
    history.redo();
    expect(history.dirty).toBe(false);
  });

  it('leaves an edit made while saving unsaved', () => {
    const history = new EditHistory(base);
    history.apply('first', withNote('a'));
    const written = history.current;
    history.apply('second', withNote('b'));
    history.markSaved(written);
    expect(history.dirty).toBe(true);
    history.undo();
    expect(history.dirty).toBe(false);
  });

  it('records nothing for an edit that changes nothing, or that throws', () => {
    const history = new EditHistory(base);
    history.apply('nothing', (source) => source);
    expect(history.undoLabel).toBeUndefined();
    expect(() =>
      history.apply('broken', () => {
        throw new Error('refused');
      }),
    ).toThrow('refused');
    expect(history.current).toBe(base);
    expect(history.dirty).toBe(false);
  });

  it('forgets the oldest step past its limit', () => {
    const history = new EditHistory(base, 2);
    for (const text of ['a', 'b', 'c']) history.apply(text, withNote(text));
    history.undo();
    history.undo();
    expect(history.undo()).toBe(false);
    expect(note(history.current)).toBe('a');
  });
});
