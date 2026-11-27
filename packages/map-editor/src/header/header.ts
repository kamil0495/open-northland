import { MAP_TEXT_LANGUAGES, MAP_TYPE_LIMIT, type MapTextLanguage } from '@open-northland/data';
import { MUSIC_TYPE_LIMIT } from '@open-northland/formats/ini/map-music';
import {
  HEADER_FILES,
  loadMapStringTables,
  MAP_CIF_FILE,
  resolveMapHeader,
  STRING_TABLE_DIR,
} from '@open-northland/map-import';
import {
  MapEditError,
  type MapSource,
  readSourceFile,
  sourceFolder,
  writeSourceFile,
} from '../source/source.js';
import { byteStringToBytes, bytesToByteString, encodeText, textFileEncoding } from '../text/code-page.js';
import { hasSection, setKeyLines, setStringText } from '../text/ini-lines.js';

const STRINGS_FILE = 'strings.ini';
const PACKED_STRINGS_FILE = 'strings.cif';

/** A map's menu-facing header as the readable files hold it. */
export interface MapHeaderView {
  /** String ids the name and the description are read from; the importer's defaults when the header names none. */
  readonly nameStringId: number;
  readonly descriptionStringId: number;
  readonly name: Readonly<Partial<Record<MapTextLanguage, string>>>;
  readonly description: Readonly<Partial<Record<MapTextLanguage, string>>>;
  /** `DM_MUSIC_TYPE_*`; absent when the map names none. */
  readonly musicType?: number;
  /** `CLEAN_MAP_TYPE_*` codes in file order. */
  readonly mapTypes: readonly number[];
  readonly multiplayerOnly: boolean;
  /** False when the header lives only in the packed `map.cif`, which the editor does not write. */
  readonly editable: boolean;
}

/** What to change; a key left out stays as it is. */
export interface MapHeaderEdit {
  /** A language's text for the map name; the language's string table gains or changes the row. */
  readonly name?: Readonly<Partial<Record<MapTextLanguage, string>>>;
  readonly description?: Readonly<Partial<Record<MapTextLanguage, string>>>;
  /** `null` removes the music line. */
  readonly musicType?: number | null;
  readonly mapTypes?: readonly number[];
  readonly multiplayerOnly?: boolean;
}

/** The header sits in the packed script when the folder ships no readable file to hold it. */
function headerIsPacked(source: MapSource): boolean {
  return (
    readSourceFile(source, [MAP_CIF_FILE]) !== undefined &&
    HEADER_FILES.every((file) => readSourceFile(source, [file]) === undefined)
  );
}

export function readMapHeader(source: MapSource): MapHeaderView {
  const folder = sourceFolder(source);
  const header = resolveMapHeader(folder, undefined);
  const tables = loadMapStringTables(folder);
  const textOf = (id: number): Partial<Record<MapTextLanguage, string>> => {
    const text: Partial<Record<MapTextLanguage, string>> = {};
    for (const language of MAP_TEXT_LANGUAGES) {
      const value = tables[language]?.[id];
      if (value !== undefined) text[language] = value;
    }
    return text;
  };
  return {
    nameStringId: header.nameStringId,
    descriptionStringId: header.descriptionStringId,
    name: textOf(header.nameStringId),
    description: textOf(header.descriptionStringId),
    ...(header.musicType === undefined ? {} : { musicType: header.musicType }),
    mapTypes: header.mapTypes?.types ?? [],
    multiplayerOnly: header.mapTypes?.multiplayerOnly ?? false,
    editable: !headerIsPacked(source),
  };
}

function sameList(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function checkText(label: string, text: string): void {
  if (/["\r\n]/.test(text)) {
    throw new MapEditError('invalid-value', `${label} cannot hold a quote or a line break`);
  }
}

function checkEdit(edit: MapHeaderEdit): void {
  for (const [label, texts] of [
    ['name', edit.name],
    ['description', edit.description],
  ] as const) {
    for (const [language, text] of Object.entries(texts ?? {})) {
      if (!(MAP_TEXT_LANGUAGES as readonly string[]).includes(language)) {
        throw new MapEditError('invalid-value', `${label}: "${language}" is not a map text language`);
      }
      checkText(`${label} (${language})`, text);
    }
  }
  const { musicType, mapTypes } = edit;
  if (
    typeof musicType === 'number' &&
    !(Number.isInteger(musicType) && musicType >= 0 && musicType < MUSIC_TYPE_LIMIT)
  ) {
    throw new MapEditError('invalid-value', `music type ${musicType} is outside 0..${MUSIC_TYPE_LIMIT - 1}`);
  }
  for (const type of mapTypes ?? []) {
    if (!(Number.isInteger(type) && type >= 1 && type < MAP_TYPE_LIMIT)) {
      throw new MapEditError('invalid-value', `map type ${type} is outside 1..${MAP_TYPE_LIMIT - 1}`);
    }
  }
  if (mapTypes !== undefined && new Set(mapTypes).size !== mapTypes.length) {
    throw new MapEditError('invalid-value', 'a map type is listed twice');
  }
}

/** The header file holding `section`, else the first one the folder has, else a new `misc.inc`. */
function headerFileFor(source: MapSource, section: string): string {
  let first: string | undefined;
  for (const file of HEADER_FILES) {
    const bytes = readSourceFile(source, [file]);
    if (bytes === undefined) continue;
    if (hasSection(bytesToByteString(bytes), section)) return file;
    first ??= file;
  }
  return first ?? HEADER_FILES[0];
}

function setHeaderLines(
  source: MapSource,
  section: string,
  key: string,
  lines: readonly string[],
): MapSource {
  const file = headerFileFor(source, section);
  const bytes = readSourceFile(source, [file]);
  const text = bytes === undefined ? '' : bytesToByteString(bytes);
  const edited = setKeyLines(text, section, key, lines);
  return edited === text ? source : writeSourceFile(source, [file], byteStringToBytes(edited));
}

function setText(source: MapSource, language: MapTextLanguage, id: number, value: string): MapSource {
  const path = [STRING_TABLE_DIR, language, STRINGS_FILE];
  const original = readSourceFile(source, path);
  const packed = readSourceFile(source, [STRING_TABLE_DIR, language, PACKED_STRINGS_FILE]);
  if (original === undefined && packed !== undefined) {
    throw new MapEditError(
      'packed-file',
      `the ${language} texts are only in a packed ${PACKED_STRINGS_FILE}`,
    );
  }
  const encoded = encodeText(value, textFileEncoding(original, language));
  const edited =
    original === undefined
      ? `[text]\r\nstringn ${id} "${encoded}"\r\n`
      : setStringText(bytesToByteString(original), id, encoded);
  return writeSourceFile(source, path, byteStringToBytes(edited));
}

/**
 * Applies a header edit to the readable files: strings into `text/<lang>/strings.ini`, music and
 * listing into the `[misc_music]` and `[misc_maptype]` sections where they stand. A value already
 * held changes nothing. Values the edit writes are plain numbers, which the importer reads like the
 * original's `#MACRO` spelling; whether the original game accepts them is unverified.
 */
export function applyHeaderEdit(source: MapSource, edit: MapHeaderEdit): MapSource {
  checkEdit(edit);
  const current = readMapHeader(source);
  if (!current.editable) {
    throw new MapEditError('packed-file', `the header is in ${MAP_CIF_FILE}, which cannot be edited yet`);
  }
  let next = source;
  for (const [texts, id, held] of [
    [edit.name, current.nameStringId, current.name],
    [edit.description, current.descriptionStringId, current.description],
  ] as const) {
    for (const language of MAP_TEXT_LANGUAGES) {
      const text = texts?.[language];
      if (text !== undefined && text !== held[language]) next = setText(next, language, id, text);
    }
  }
  if (edit.musicType !== undefined && (edit.musicType ?? undefined) !== current.musicType) {
    next = setHeaderLines(
      next,
      'misc_music',
      'musictype',
      edit.musicType === null ? [] : [`musictype ${edit.musicType}`],
    );
  }
  if (edit.mapTypes !== undefined && !sameList(edit.mapTypes, current.mapTypes)) {
    next = setHeaderLines(
      next,
      'misc_maptype',
      'maptype',
      edit.mapTypes.map((type) => `maptype ${type}`),
    );
  }
  if (edit.multiplayerOnly !== undefined && edit.multiplayerOnly !== current.multiplayerOnly) {
    next = setHeaderLines(
      next,
      'misc_maptype',
      'mapmultiplayeronly',
      edit.multiplayerOnly ? ['mapmultiplayeronly'] : [],
    );
  }
  return next;
}
