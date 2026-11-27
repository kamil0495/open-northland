import { describe, expect, it } from 'vitest';
import { problemsOf } from '../../../src/entries/editor/problems-panel.js';
import type { EditorView } from '../../../src/entries/editor/session.js';

function viewOf(parts: Partial<EditorView>): EditorView {
  return { refusal: null, validation: null, ...parts } as EditorView;
}

describe('problemsOf', () => {
  it('lists the refused edit before the importer findings', () => {
    const view = viewOf({
      refusal: 'not encodable',
      validation: { map: undefined, problems: [{ severity: 'warning', message: 'odd' }] },
    });

    expect(problemsOf(view)).toEqual([
      { severity: 'error', message: 'not encodable' },
      { severity: 'warning', message: 'odd' },
    ]);
  });

  it('is empty before the first verdict', () => {
    expect(problemsOf(viewOf({}))).toEqual([]);
  });
});
