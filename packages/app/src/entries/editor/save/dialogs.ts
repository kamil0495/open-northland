import type { LostFeature, SaveFormat } from '@open-northland/map-editor';
import { formatMessage, messages } from '../../../i18n/index.js';
import { node } from '../dom.js';
import type { LossChoice, SaveDialogs } from './controller.js';

type SaveCopy = ReturnType<typeof messages>['editor']['save'];

const FORMATS: readonly SaveFormat[] = ['folder', 'opennorthland', 'c2m'];

/** Whether a question is open, during which the editor's own shortcuts stand down. */
export const dialogOpen = (): boolean => document.querySelector('.ed-modal') !== null;

/**
 * A dialog over the editor that settles with the author's answer. Escape and a click on the backdrop
 * answer `dismissed`.
 */
function ask<T>(
  host: HTMLElement,
  title: string,
  dismissed: T,
  fill: (body: HTMLElement, actions: HTMLElement, answer: (value: T) => void) => HTMLElement | undefined,
): Promise<T> {
  return new Promise((resolve) => {
    const backdrop = node('div', 'ed-modal');
    const box = node('div', 'ed-modal-box');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const body = node('div', 'ed-modal-body');
    const actions = node('div', 'ed-modal-actions');
    box.append(node('h2', 'ed-modal-title', title), body, actions);
    backdrop.append(box);

    const answer = (value: T): void => {
      removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(value);
    };
    function onKey(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      answer(dismissed);
    }
    addEventListener('keydown', onKey, true);
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) answer(dismissed);
    });

    const focus = fill(body, actions, answer);
    host.append(backdrop);
    focus?.focus();
  });
}

function button(label: string, className = 'ed-btn'): HTMLButtonElement {
  const element = node('button', className, label);
  element.type = 'button';
  return element;
}

function featureLabel(copy: SaveCopy, feature: LostFeature): string {
  switch (feature) {
    case 'mode':
    case 'roomDefaults':
    case 'objects':
    case 'unreadable':
      return copy.loss.features[feature];
    default: {
      const name = feature.slice('module:'.length);
      const modules: Readonly<Record<string, string>> = copy.loss.features.modules;
      return modules[name] ?? name;
    }
  }
}

/** Save as's type picker and the warning for a format that would drop the map's additions. */
export function createSaveDialogs(host: HTMLElement): SaveDialogs {
  const copy = (): SaveCopy => messages().editor.save;
  return {
    chooseFormat(current, downloadsOnly) {
      const text = copy();
      return ask<SaveFormat | null>(host, text.saveAsDialog.title, null, (body, actions, answer) => {
        const select = node('select');
        for (const format of FORMATS) {
          const option = node('option', '', text.saveAsDialog.formats[format]);
          option.value = format;
          select.append(option);
        }
        select.value = current;
        const hint = node('p', 'ed-modal-hint');
        const showHint = (): void => {
          hint.textContent = text.saveAsDialog.hints[select.value as SaveFormat];
        };
        select.addEventListener('change', showHint);
        showHint();
        const field = node('label', 'ed-field');
        field.append(node('span', '', text.saveAsDialog.type), select);
        body.append(field, hint);
        if (downloadsOnly) body.append(node('p', 'ed-notice warn', text.saveAsDialog.downloadNote));
        const choose = button(text.saveAsDialog.choose, 'ed-btn primary');
        const cancel = button(text.saveAsDialog.cancel);
        choose.addEventListener('click', () => answer(select.value as SaveFormat));
        cancel.addEventListener('click', () => answer(null));
        actions.append(cancel, choose);
        return select;
      });
    },
    confirmLoss(format: SaveFormat, lost: readonly LostFeature[]) {
      const text = copy();
      return ask<LossChoice>(host, text.loss.title, 'cancel', (body, actions, answer) => {
        body.append(
          node(
            'p',
            '',
            formatMessage(text.loss.intro, {
              format: text.saveAsDialog.formats[format],
              lost: lost.map((feature) => featureLabel(text, feature)).join(', '),
            }),
          ),
          node('p', 'ed-modal-hint', text.loss.explain),
        );
        const anyway = button(text.loss.anyway);
        const keep = button(text.loss.asOpennorthland, 'ed-btn primary');
        const cancel = button(text.loss.cancel);
        anyway.addEventListener('click', () => answer('anyway'));
        keep.addEventListener('click', () => answer('opennorthland'));
        cancel.addEventListener('click', () => answer('cancel'));
        actions.append(cancel, anyway, keep);
        return keep;
      });
    },
  };
}
