import { MAP_TEXT_LANGUAGES, type MapTextLanguage } from '@open-northland/data';
import { parseBriefingBlocks } from '@open-northland/formats/hypertext';
import {
  BRIEFINGS_DIR,
  BRIEFINGS_FILE,
  decodeMapText,
  hltPageFile,
  STRING_TABLE_DIR,
} from '@open-northland/map-import';
import { MapEditError, type MapSource, readSourceFile, writeSourceFile } from '../source/source.js';
import { byteStringToBytes, encodeText, textFileEncoding } from '../text/code-page.js';

const INCLUDE_LABEL = /<include:[^,]*,\s*([^,>]+)/gi;
const PACKED_BRIEFINGS = 'briefings.cif';

/** One cutscene page the map ships as NNNN.hlt. */
export interface CutscenePageView {
  readonly id: number;
  /** Languages that hold the page file. */
  readonly languages: readonly MapTextLanguage[];
}

/** One labelled block a cutscene page includes from briefings.txt. */
export interface CutsceneBlockView {
  readonly label: string;
  readonly text: string;
}

/** A cutscene page opened for editing in one language. */
export interface CutsceneView {
  readonly id: number;
  readonly language: MapTextLanguage;
  /** Raw .hlt page text (includes). */
  readonly pageText: string;
  readonly blocks: readonly CutsceneBlockView[];
  /** False when only a packed briefing form exists. */
  readonly editable: boolean;
}

/** Rewrite one labelled block of one language's briefings.txt. */
export type MapBriefingEdit = {
  readonly language: MapTextLanguage;
  readonly label: string;
  readonly text: string;
};

function briefingPath(language: MapTextLanguage): string[] {
  return [STRING_TABLE_DIR, language, BRIEFINGS_DIR, BRIEFINGS_FILE];
}

function pagePath(language: MapTextLanguage, id: number): string[] {
  return [STRING_TABLE_DIR, language, BRIEFINGS_DIR, hltPageFile(id)];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Labels an .hlt page pulls from briefings.txt, in file order. */
export function includeLabelsOf(pageText: string): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const match of pageText.matchAll(INCLUDE_LABEL)) {
    const label = match[1]?.trim() ?? '';
    if (label === '' || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels;
}

/** Every NNNN.hlt page under text/<lang>/briefings/, merged by cutscene id. */
export function listCutscenePages(source: MapSource): readonly CutscenePageView[] {
  const byId = new Map<number, MapTextLanguage[]>();
  for (const key of source.tree.files.keys()) {
    const parts = key.split('/');
    const textAt = parts.lastIndexOf(STRING_TABLE_DIR);
    if (textAt < 0) continue;
    const language = parts[textAt + 1];
    if (language === undefined || !(MAP_TEXT_LANGUAGES as readonly string[]).includes(language)) continue;
    if (parts[textAt + 2] !== BRIEFINGS_DIR) continue;
    const file = parts[textAt + 3];
    if (file === undefined || !/^\d+\.hlt$/.test(file)) continue;
    const id = Number.parseInt(file, 10);
    if (!Number.isInteger(id) || id < 0) continue;
    const list = byId.get(id) ?? [];
    list.push(language as MapTextLanguage);
    byId.set(id, list);
  }
  return [...byId.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([id, languages]) => ({ id, languages: [...languages].sort() }));
}

/**
 * Opens one cutscene page: the .hlt includes and the labelled blocks those includes name. Missing
 * blocks appear as empty text so the author can fill them.
 */
export function readCutscene(source: MapSource, language: MapTextLanguage, id: number): CutsceneView | null {
  if (!(MAP_TEXT_LANGUAGES as readonly string[]).includes(language)) {
    throw new MapEditError('invalid-value', 'language ' + language + ' is not a map text language');
  }
  if (!Number.isInteger(id) || id < 0) {
    throw new MapEditError('invalid-value', 'cutscene id ' + String(id) + ' is out of range');
  }
  const pageBytes = readSourceFile(source, pagePath(language, id));
  if (pageBytes === undefined) return null;
  const pageText = decodeMapText(pageBytes, language);
  const briefingBytes = readSourceFile(source, briefingPath(language));
  const packed = readSourceFile(source, [STRING_TABLE_DIR, language, BRIEFINGS_DIR, PACKED_BRIEFINGS]);
  const editable = briefingBytes !== undefined || packed === undefined;
  const blocksMap =
    briefingBytes === undefined
      ? new Map<string, string>()
      : parseBriefingBlocks(decodeMapText(briefingBytes, language));
  const blocks = includeLabelsOf(pageText).map((label) => ({
    label,
    text: blocksMap.get(label) ?? '',
  }));
  return { id, language, pageText, blocks, editable };
}

/** Replaces or appends one [blockstart:label]...[blockend:label] body in a briefings.txt byte-string. */
export function setBriefingBlockText(fileText: string, label: string, body: string, eol = '\r\n'): string {
  const start = '[blockstart:' + label + ']';
  const end = '[blockend:' + label + ']';
  const blockBody = body.replace(/\r\n/g, '\n').replace(/\n/g, eol);
  const replacement =
    start + eol + blockBody + (blockBody === '' || blockBody.endsWith(eol) ? '' : eol) + end;
  const pattern = new RegExp('\\[blockstart:' + escapeRegExp(label) + '\\][\\s\\S]*?\\[blockend:[^\\]]*\\]');
  if (pattern.test(fileText)) return fileText.replace(pattern, replacement);
  const prefix = fileText === '' || fileText.endsWith(eol) ? fileText : fileText + eol;
  return prefix + replacement + eol;
}

/**
 * Writes one briefing block. Creates briefings.txt when the language has none yet; refuses a
 * language that ships only a packed briefing form.
 */
export function applyBriefingEdit(source: MapSource, edit: MapBriefingEdit): MapSource {
  if (!(MAP_TEXT_LANGUAGES as readonly string[]).includes(edit.language)) {
    throw new MapEditError('invalid-value', 'language ' + edit.language + ' is not a map text language');
  }
  if (edit.label.trim() === '') {
    throw new MapEditError('invalid-value', 'a briefing block needs a label');
  }
  if (/[\r\n\]]/.test(edit.label)) {
    throw new MapEditError('invalid-value', 'a briefing block label cannot hold a line break or ]');
  }
  const path = briefingPath(edit.language);
  const original = readSourceFile(source, path);
  const packed = readSourceFile(source, [STRING_TABLE_DIR, edit.language, BRIEFINGS_DIR, PACKED_BRIEFINGS]);
  if (original === undefined && packed !== undefined) {
    throw new MapEditError(
      'packed-file',
      'the ' + edit.language + ' briefings are only packed, which cannot be edited yet',
    );
  }
  const decoded = original === undefined ? '' : decodeMapText(original, edit.language);
  const current = parseBriefingBlocks(decoded).get(edit.label) ?? '';
  if (current === edit.text && original !== undefined) return source;
  const eol = decoded.includes('\r\n') ? '\r\n' : decoded.includes('\n') ? '\n' : '\r\n';
  const nextText = setBriefingBlockText(decoded, edit.label, edit.text, eol);
  const encoded = encodeText(nextText, textFileEncoding(original, edit.language));
  return writeSourceFile(source, path, byteStringToBytes(encoded));
}

/** Plain preview of briefing hypertext for pickers. */
export function briefingPreview(text: string, limit = 80): string {
  const flat = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= limit) return flat;
  return flat.slice(0, limit - 1) + '...';
}
