import { node } from './dom.js';

export interface BusyOverlay {
  readonly element: HTMLElement;
  show(text: string): void;
  hide(): void;
}

/** A spinner and a line of text over the stage, for work that holds the page for a moment. */
export function createBusyOverlay(): BusyOverlay {
  const element = node('div', 'ed-busy');
  element.hidden = true;
  element.setAttribute('role', 'status');
  const text = node('span');
  element.append(node('span', 'ed-spinner'), text);
  return {
    element,
    show(next) {
      text.textContent = next;
      element.hidden = false;
    },
    hide() {
      element.hidden = true;
    },
  };
}

/**
 * Resolves after the browser has painted what the caller just showed. Work that blocks the page starts
 * only then, so the busy overlay is on screen while it runs.
 */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}
