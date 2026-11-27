import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../map-import/test/support/maps.js';
import {
  applyBriefingEdit,
  includeLabelsOf,
  listCutscenePages,
  readCutscene,
  setBriefingBlockText,
} from '../../src/briefings/briefings.js';
import { type MapSource, openMapSource, readSourceFile } from '../../src/source/source.js';

function sourceOf(files: Record<string, string | Uint8Array>): MapSource {
  return openMapSource(treeOf(files));
}

function bytesOf(source: MapSource, path: string): string | undefined {
  const bytes = readSourceFile(source, path.split('/'));
  return bytes === undefined ? undefined : Buffer.from(bytes).toString('utf8');
}

describe('includeLabelsOf', () => {
  it('lists unique include labels in order', () => {
    expect(
      includeLabelsOf(
        '<include:$local$\\briefings.txt,title,1>\n<include:$local$\\briefings.txt,body,1>\n<include:$local$\\briefings.txt,title,1>\n',
      ),
    ).toEqual(['title', 'body']);
  });
});

describe('setBriefingBlockText', () => {
  it('replaces an existing block and appends a missing one', () => {
    const file = '[blockstart:title]\nold\n[blockend:title]\n';
    expect(setBriefingBlockText(file, 'title', 'new', '\n')).toBe(
      '[blockstart:title]\nnew\n[blockend:title]\n',
    );
    expect(setBriefingBlockText(file, 'body', 'Hello', '\n')).toContain(
      '[blockstart:body]\nHello\n[blockend:body]',
    );
  });
});

describe('cutscene pages', () => {
  const MAP = {
    ...plaintextMap('Wyspa'),
    'text/pol/briefings/0000.hlt':
      '<include:$local$\\briefings.txt,title,1>\n<include:$local$\\briefings.txt,body,1>\n',
    'text/pol/briefings/briefings.txt':
      '[blockstart:title]\nTytul\n[blockend:title]\n[blockstart:body]\nTresc\n[blockend:body]\n',
    'text/eng/briefings/0000.hlt': '<include:$local$\\briefings.txt,title,1>\n',
    'text/eng/briefings/briefings.txt': '[blockstart:title]\nTitle\n[blockend:title]\n',
  };

  it('lists pages across languages', () => {
    expect(listCutscenePages(sourceOf(MAP))).toEqual([{ id: 0, languages: ['eng', 'pol'] }]);
  });

  it('reads included blocks and rewrites one', () => {
    const source = sourceOf(MAP);
    const view = readCutscene(source, 'pol', 0);
    expect(view?.blocks).toEqual([
      { label: 'title', text: 'Tytul' },
      { label: 'body', text: 'Tresc' },
    ]);
    const edited = applyBriefingEdit(source, { language: 'pol', label: 'body', text: 'Nowa tresc' });
    expect(bytesOf(edited, 'text/pol/briefings/briefings.txt')).toContain('Nowa tresc');
    expect(readCutscene(edited, 'pol', 0)?.blocks[1]?.text).toBe('Nowa tresc');
  });
});
