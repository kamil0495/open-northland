import { MAP_TEXT_LANGUAGES, type MapMission, type MapTextLanguage } from '@open-northland/data';
import { extractMapScript, iniBytesToSections } from '@open-northland/formats/ini';
import { loadMapStringTables, MAP_CIF_FILE, type MapStringTables } from '@open-northland/map-import';
import {
  MapEditError,
  type MapSource,
  readSourceFile,
  sourceFolder,
  writeSourceFile,
} from '../source/source.js';
import { byteStringToBytes, bytesToByteString } from '../text/code-page.js';
import { setMapString } from '../text/strings.js';
import {
  formatMissionOpcodeRow,
  indexMapForOrder,
  type MissionOpcodeLine,
  missionLineFromScript,
  remapMissionIndexes,
} from './lines.js';

const MISSION_FILE = 'mission.inc';
const MISSION_SECTION = 'MissionData';
const DEBUG_NAME_LIMIT = 30;
const DEFAULT_DESCRIPTION_STRING_ID = 0;

/** One `[MissionData]` section as the editor shows and edits it. */
export interface MissionView {
  readonly debugName: string;
  /** `-1` means none; the importer's default when the line is absent is {@link DEFAULT_DESCRIPTION_STRING_ID}. */
  readonly descriptionStringId: number;
  /** Player-facing description text per language, from the string table at {@link descriptionStringId}. */
  readonly description: Readonly<Partial<Record<MapTextLanguage, string>>>;
  readonly active: boolean;
  readonly visible: boolean;
  /** `successfullif`: 0 all, 1 any, 2 half, 3 none. */
  readonly successfullIf: number;
  readonly goals: readonly MissionOpcodeLine[];
  readonly results: readonly MissionOpcodeLine[];
  /** Lossless lines the editor does not model; rewritten verbatim. */
  readonly other: readonly { readonly key: string; readonly values: readonly string[] }[];
}

/** The map's mission script as readable `mission.inc` holds it. */
export interface MapMissionsView {
  readonly missions: readonly MissionView[];
  /** False when the script lives only in packed `map.cif`. */
  readonly editable: boolean;
}

/**
 * What to change. A full `missions` list replaces the file; the other kinds edit one slot and remap
 * `missionIndex` args when missions move.
 */
export type MapMissionEdit =
  | { readonly kind: 'replaceAll'; readonly missions: readonly MissionView[] }
  | { readonly kind: 'set'; readonly index: number; readonly mission: MissionView }
  | { readonly kind: 'add'; readonly at?: number; readonly mission?: MissionView }
  | { readonly kind: 'remove'; readonly index: number }
  | { readonly kind: 'move'; readonly from: number; readonly to: number };

function missionsArePacked(source: MapSource): boolean {
  return (
    readSourceFile(source, [MAP_CIF_FILE]) !== undefined &&
    readSourceFile(source, [MISSION_FILE]) === undefined
  );
}

function textOf(tables: MapStringTables, id: number): Partial<Record<MapTextLanguage, string>> {
  if (id < 0) return {};
  const text: Partial<Record<MapTextLanguage, string>> = {};
  for (const language of MAP_TEXT_LANGUAGES) {
    const value = tables[language]?.[id];
    if (value !== undefined) text[language] = value;
  }
  return text;
}

function nextStringId(tables: MapStringTables): number {
  let max = -1;
  for (const language of MAP_TEXT_LANGUAGES) {
    for (const key of Object.keys(tables[language] ?? {})) {
      const id = Number.parseInt(key, 10);
      if (Number.isInteger(id) && id > max) max = id;
    }
  }
  return max + 1;
}

function hasDescriptionText(description: Readonly<Partial<Record<MapTextLanguage, string>>>): boolean {
  return MAP_TEXT_LANGUAGES.some((language) => {
    const text = description[language];
    return text !== undefined && text !== '';
  });
}

function emptyMission(): MissionView {
  return {
    debugName: '',
    descriptionStringId: -1,
    description: {},
    active: false,
    visible: false,
    successfullIf: 0,
    goals: [],
    results: [],
    other: [],
  };
}

function fromMapMission(mission: MapMission, tables: MapStringTables): MissionView {
  const descriptionStringId = mission.descriptionStringId ?? DEFAULT_DESCRIPTION_STRING_ID;
  return {
    debugName: mission.debugName ?? '',
    descriptionStringId,
    description: textOf(tables, descriptionStringId),
    active: mission.active ?? false,
    visible: mission.visible ?? false,
    successfullIf: mission.successfullIf ?? 0,
    goals: mission.goals.map(missionLineFromScript),
    results: mission.results.map(missionLineFromScript),
    other: mission.other.map((line) => ({ key: line.key, values: line.values })),
  };
}

function checkDebugName(name: string): void {
  if (name.length > DEBUG_NAME_LIMIT) {
    throw new MapEditError(
      'invalid-value',
      `debuginfo is at most ${DEBUG_NAME_LIMIT} characters (got ${name.length})`,
    );
  }
  if (/["\r\n]/.test(name)) {
    throw new MapEditError('invalid-value', 'debuginfo cannot hold a quote or a line break');
  }
}

function checkDescriptionText(text: string): void {
  if (/["\r\n]/.test(text)) {
    throw new MapEditError('invalid-value', 'mission description cannot hold a quote or a line break');
  }
}

function checkMission(mission: MissionView): void {
  checkDebugName(mission.debugName);
  if (!Number.isInteger(mission.descriptionStringId)) {
    throw new MapEditError('invalid-value', 'description string id must be an integer');
  }
  for (const language of MAP_TEXT_LANGUAGES) {
    const text = mission.description[language];
    if (text !== undefined) checkDescriptionText(text);
  }
  if (!Number.isInteger(mission.successfullIf) || mission.successfullIf < 0 || mission.successfullIf > 3) {
    throw new MapEditError('invalid-value', `successfullif must be 0..3 (got ${mission.successfullIf})`);
  }
  for (const line of [...mission.goals, ...mission.results]) {
    if (line.opcode.trim() === '') {
      throw new MapEditError('invalid-value', 'a goal or result needs an opcode name');
    }
    if (/[\r\n]/.test(line.opcode) || line.args.some((arg) => /[\r\n]/.test(arg))) {
      throw new MapEditError('invalid-value', 'a goal or result token cannot hold a line break');
    }
  }
  for (const line of mission.other) {
    if (line.key.trim() === '' || /[\r\n]/.test(line.key) || line.values.some((v) => /[\r\n]/.test(v))) {
      throw new MapEditError('invalid-value', 'an other mission line cannot hold a line break');
    }
  }
}

function checkEdit(edit: MapMissionEdit, count: number): void {
  switch (edit.kind) {
    case 'replaceAll':
      for (const mission of edit.missions) checkMission(mission);
      return;
    case 'set':
      if (!(edit.index >= 0 && edit.index < count)) {
        throw new MapEditError('invalid-value', `mission index ${edit.index} is out of range`);
      }
      checkMission(edit.mission);
      return;
    case 'add':
      if (edit.mission !== undefined) checkMission(edit.mission);
      if (edit.at !== undefined && !(edit.at >= 0 && edit.at <= count)) {
        throw new MapEditError('invalid-value', `insert index ${edit.at} is out of range`);
      }
      return;
    case 'remove':
      if (!(edit.index >= 0 && edit.index < count)) {
        throw new MapEditError('invalid-value', `mission index ${edit.index} is out of range`);
      }
      return;
    case 'move':
      if (!(edit.from >= 0 && edit.from < count && edit.to >= 0 && edit.to < count)) {
        throw new MapEditError(
          'invalid-value',
          `move from ${edit.from} to ${edit.to} is out of range for ${count} missions`,
        );
      }
      return;
  }
}

/** Serializes one mission to the plaintext `[MissionData]` body the importer reads. */
export function formatMissionSection(mission: MissionView): string[] {
  const lines: string[] = [];
  if (mission.debugName !== '') lines.push(`debuginfo ${formatMissionTokenQuoted(mission.debugName)}`);
  lines.push(`description ${mission.descriptionStringId}`);
  if (mission.active) lines.push('active 1');
  if (mission.visible) lines.push('visible 1');
  if (mission.successfullIf !== 0) lines.push(`successfullif ${mission.successfullIf}`);
  for (const goal of mission.goals) lines.push(formatMissionOpcodeRow('goal', goal));
  for (const result of mission.results) lines.push(formatMissionOpcodeRow('result', result));
  for (const other of mission.other) {
    const tokens = other.values.map((value) =>
      /^-?\d+$/.test(value) ? value : `"${value.replace(/"/g, '')}"`,
    );
    lines.push([other.key, ...tokens].join(' '));
  }
  return lines;
}

function formatMissionTokenQuoted(value: string): string {
  return `"${value.replace(/"/g, '')}"`;
}

/** Rewrites the whole `mission.inc` from the mission list, keeping the file's line ending. */
export function formatMissionFile(missions: readonly MissionView[], eol = '\r\n'): string {
  if (missions.length === 0) return '';
  const blocks = missions.map((mission) => [`[${MISSION_SECTION}]`, ...formatMissionSection(mission)]);
  return blocks.map((block) => block.join(eol)).join(eol + eol) + eol;
}

function withRemappedIndexes(missions: readonly MissionView[], order: readonly number[]): MissionView[] {
  const map = indexMapForOrder(order);
  return missions.map((mission) => ({
    ...mission,
    goals: remapMissionIndexes(mission.goals, map),
    results: remapMissionIndexes(mission.results, map),
  }));
}

function applyToList(missions: readonly MissionView[], edit: MapMissionEdit): MissionView[] {
  switch (edit.kind) {
    case 'replaceAll':
      return [...edit.missions];
    case 'set': {
      const next = [...missions];
      next[edit.index] = edit.mission;
      return next;
    }
    case 'add': {
      const mission = edit.mission ?? emptyMission();
      const at = edit.at ?? missions.length;
      const next = [...missions];
      next.splice(at, 0, mission);
      return next;
    }
    case 'remove': {
      const order = missions.map((_, i) => i).filter((i) => i !== edit.index);
      const kept = missions.filter((_, i) => i !== edit.index);
      return withRemappedIndexes(kept, order);
    }
    case 'move': {
      if (edit.from === edit.to) return [...missions];
      const order = missions.map((_, i) => i);
      const [moved] = order.splice(edit.from, 1);
      if (moved === undefined) return [...missions];
      order.splice(edit.to, 0, moved);
      const reordered = order.map((i) => missions[i]!);
      return withRemappedIndexes(reordered, order);
    }
  }
}

/** Assigns a free string id when a mission carries description text but still has id `-1`. */
function ensureDescriptionIds(source: MapSource, missions: readonly MissionView[]): MissionView[] {
  const tables = loadMapStringTables(sourceFolder(source));
  let nextId = nextStringId(tables);
  return missions.map((mission) => {
    if (mission.descriptionStringId >= 0 || !hasDescriptionText(mission.description)) return mission;
    const id = nextId++;
    return { ...mission, descriptionStringId: id };
  });
}

function writeDescriptionTexts(source: MapSource, after: readonly MissionView[]): MapSource {
  const tables = loadMapStringTables(sourceFolder(source));
  let next = source;
  for (const mission of after) {
    if (mission.descriptionStringId < 0) continue;
    for (const language of MAP_TEXT_LANGUAGES) {
      const text = mission.description[language];
      if (text === undefined) continue;
      if (tables[language]?.[mission.descriptionStringId] === text) continue;
      next = setMapString(next, language, mission.descriptionStringId, text);
    }
  }
  return next;
}

export function readMapMissions(source: MapSource): MapMissionsView {
  const packed = missionsArePacked(source);
  const bytes = readSourceFile(source, [MISSION_FILE]);
  if (bytes === undefined) {
    return { missions: [], editable: !packed };
  }
  try {
    const sections = iniBytesToSections(bytes).filter(
      (section) => section.name.toLowerCase() === MISSION_SECTION.toLowerCase(),
    );
    const script = extractMapScript(sections, { file: MISSION_FILE });
    const tables = loadMapStringTables(sourceFolder(source));
    return {
      missions: (script?.missions ?? []).map((mission) => fromMapMission(mission, tables)),
      editable: !packed,
    };
  } catch (err) {
    throw new MapEditError(
      'invalid-value',
      err instanceof Error ? err.message : `could not read ${MISSION_FILE}`,
    );
  }
}

/**
 * Applies a mission edit to plaintext `mission.inc`. Packed-only scripts are refused. An empty
 * mission list clears the file. Description text is written into each language's `strings.ini`.
 */
export function applyMissionEdit(source: MapSource, edit: MapMissionEdit): MapSource {
  const current = readMapMissions(source);
  if (!current.editable) {
    throw new MapEditError('packed-file', `the missions are in ${MAP_CIF_FILE}, which cannot be edited yet`);
  }
  checkEdit(edit, current.missions.length);
  const nextMissions = ensureDescriptionIds(source, applyToList(current.missions, edit));
  const scriptUnchanged =
    nextMissions.length === current.missions.length &&
    nextMissions.every((mission, i) => sameMissionScript(mission, current.missions[i]!));
  const textsUnchanged =
    nextMissions.length === current.missions.length &&
    nextMissions.every((mission, i) => sameDescription(mission, current.missions[i]!));
  if (scriptUnchanged && textsUnchanged) return source;

  let next = source;
  if (!scriptUnchanged) {
    const previous = readSourceFile(source, [MISSION_FILE]);
    const eol =
      previous !== undefined && bytesToByteString(previous).includes('\r\n')
        ? '\r\n'
        : previous !== undefined
          ? '\n'
          : '\r\n';
    const text = formatMissionFile(nextMissions, eol);
    next = writeSourceFile(next, [MISSION_FILE], byteStringToBytes(text));
  }
  if (!textsUnchanged) next = writeDescriptionTexts(next, nextMissions);
  return next;
}

function sameDescription(a: MissionView, b: MissionView): boolean {
  return (
    a.descriptionStringId === b.descriptionStringId &&
    MAP_TEXT_LANGUAGES.every((language) => a.description[language] === b.description[language])
  );
}

function sameMissionScript(a: MissionView, b: MissionView): boolean {
  return (
    a.debugName === b.debugName &&
    a.descriptionStringId === b.descriptionStringId &&
    a.active === b.active &&
    a.visible === b.visible &&
    a.successfullIf === b.successfullIf &&
    sameLines(a.goals, b.goals) &&
    sameLines(a.results, b.results) &&
    a.other.length === b.other.length &&
    a.other.every(
      (line, i) =>
        line.key === b.other[i]?.key &&
        line.values.length === b.other[i]!.values.length &&
        line.values.every((value, j) => value === b.other[i]!.values[j]),
    )
  );
}

function sameLines(a: readonly MissionOpcodeLine[], b: readonly MissionOpcodeLine[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (line, i) =>
        line.opcode === b[i]?.opcode &&
        line.args.length === b[i]!.args.length &&
        line.args.every((arg, j) => arg === b[i]!.args[j]),
    )
  );
}

export { emptyMission };
