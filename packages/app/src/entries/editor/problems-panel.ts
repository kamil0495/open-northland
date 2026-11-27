import type { MapProblem } from '@open-northland/map-editor';
import { bcp47Tag, formatMessage, messages, pluralForm } from '../../i18n/index.js';
import { node } from './dom.js';
import type { EditorView } from './session.js';

export interface ProblemsPanel {
  readonly element: HTMLElement;
  update(view: EditorView | null): void;
}

/** What the list shows: the edit the writer turned down, then the importer's own findings. */
export function problemsOf(view: EditorView): readonly MapProblem[] {
  const refused: readonly MapProblem[] =
    view.refusal === null ? [] : [{ severity: 'error', message: view.refusal }];
  return [...refused, ...(view.validation?.problems ?? [])];
}

function verdictOf(view: EditorView): string {
  const copy = messages().editor.problems;
  if (view.refusal !== null) return copy.refused;
  if (view.validating) return copy.checking;
  return view.validation?.map === undefined ? copy.failed : copy.validated;
}

export function createProblemsPanel(): ProblemsPanel {
  const copy = messages().editor.problems;
  const element = node('section', 'ed-problems');
  const errors = node('span', 'ed-count e');
  const warnings = node('span', 'ed-count w');
  const verdict = node('span', 'ed-verdict');
  const head = node('header');
  head.append(node('b', '', copy.title), errors, warnings, verdict);
  const list = node('div', 'ed-plist');
  element.append(head, list);

  const count = (
    target: HTMLElement,
    n: number,
    forms: { readonly one: string; readonly few: string; readonly many: string },
  ): void => {
    target.textContent = n === 0 ? '' : formatMessage(pluralForm(n, forms, bcp47Tag()), { count: n });
  };

  return {
    element,
    update(view) {
      if (view === null) {
        errors.textContent = warnings.textContent = verdict.textContent = '';
        list.replaceChildren();
        return;
      }
      const problems = problemsOf(view);
      count(errors, problems.filter((problem) => problem.severity === 'error').length, copy.errors);
      count(warnings, problems.filter((problem) => problem.severity === 'warning').length, copy.warnings);
      verdict.textContent = verdictOf(view);
      if (problems.length === 0) {
        list.replaceChildren(node('div', 'ed-none', view.validating ? '' : copy.none));
        return;
      }
      list.replaceChildren(
        ...problems.map((problem) => {
          const row = node('div', 'ed-row');
          row.append(
            node('span', `ed-sev ${problem.severity === 'error' ? 'e' : 'w'}`),
            node('span', '', problem.message),
          );
          return row;
        }),
      );
    },
  };
}
