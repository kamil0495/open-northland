import { currentLocale, mapTextLanguage } from '../../i18n/index.js';
import type { EditorView } from './session.js';

/** A map's name for the title bar: the interface language's, else English, else any, else its folder. */
export function titleOf(view: EditorView): string {
  const names = view.header.name;
  return names[mapTextLanguage(currentLocale())] ?? names.eng ?? Object.values(names)[0] ?? view.folderName;
}
