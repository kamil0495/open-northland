import { MapEditError } from '../source/source.js';

/**
 * Line edits of a readable `.ini` file kept as a byte string. Rows an edit does not name are
 * returned as they were, comments and macros included; the file's line ending is kept (a file mixing
 * both takes CRLF).
 */

interface Rows {
  readonly rows: string[];
  readonly eol: string;
}

interface SectionRange {
  readonly header: number;
  /** One past the section's last row. */
  readonly end: number;
}

function splitRows(text: string): Rows {
  return { rows: text.split(/\r\n|\n/), eol: text.includes('\r\n') ? '\r\n' : '\n' };
}

/** The row without its `//` comment, which the grammar cuts outside quotes only. */
function code(row: string): string {
  let quoted = false;
  for (let i = 0; i < row.length - 1; i++) {
    if (row[i] === '"') quoted = !quoted;
    else if (!quoted && row[i] === '/' && row[i + 1] === '/') return row.slice(0, i).trim();
  }
  return row.trim();
}

function sectionNameOf(row: string): string | undefined {
  const text = code(row);
  return text.startsWith('[') && text.endsWith(']') ? text.slice(1, -1).trim() : undefined;
}

/** A property row's key; undefined for blank, comment, section and header rows. */
function keyOf(row: string): string | undefined {
  const text = code(row);
  if (text === '' || text.startsWith('[') || text.startsWith('<')) return undefined;
  return text.split(/\s+/, 1)[0];
}

/** The first section called `name`, the one the importer reads. */
function findSection(rows: readonly string[], name: string): SectionRange | undefined {
  const header = rows.findIndex((row) => sectionNameOf(row) === name);
  if (header < 0) return undefined;
  let end = header + 1;
  while (end < rows.length && sectionNameOf(rows[end] ?? '') === undefined) end++;
  return { header, end };
}

/** Where a new property row goes: after the section's last non-blank row. */
function endOfSection(rows: readonly string[], range: SectionRange): number {
  let at = range.end;
  while (at > range.header + 1 && (rows[at - 1] ?? '').trim() === '') at--;
  return at;
}

function appendSection(rows: string[], name: string, lines: readonly string[]): void {
  let at = rows.length;
  while (at > 0 && (rows[at - 1] ?? '').trim() === '') at--;
  rows.splice(at, 0, ...(at > 0 ? [''] : []), `[${name}]`, ...lines);
}

export function hasSection(text: string, name: string): boolean {
  return findSection(splitRows(text).rows, name) !== undefined;
}

/**
 * Replaces every `key` row of the first `[section]` with `lines` (the first one's place, the others
 * dropped), or adds them at the section's end; an empty `lines` removes the key. A missing section is
 * appended to the file when there is something to write.
 */
export function setKeyLines(text: string, section: string, key: string, lines: readonly string[]): string {
  const { rows, eol } = splitRows(text);
  const range = findSection(rows, section);
  if (range === undefined) {
    if (lines.length === 0) return text;
    appendSection(rows, section, lines);
    return rows.join(eol);
  }
  const hits: number[] = [];
  for (let i = range.header + 1; i < range.end; i++) if (keyOf(rows[i] ?? '') === key) hits.push(i);
  const [first, ...rest] = hits;
  if (first === undefined) {
    if (lines.length === 0) return text;
    rows.splice(endOfSection(rows, range), 0, ...lines);
  } else {
    for (const row of rest.reverse()) rows.splice(row, 1);
    rows.splice(first, 1, ...lines);
  }
  return rows.join(eol);
}

/**
 * Sets string `id` of a `[text]` table to `value`, a byte string without `"`, the way the importer
 * numbers it: `stringn <id>` names an id and a bare `string` takes the next one. A row is rewritten in
 * place, its form and comment kept; a missing id is added as `stringn` at the end of `[text]`. The
 * last row for an id wins, as it does when read. A `stringidmultiplier` other than 1 renumbers every
 * id, so such a table is refused.
 */
export function setStringText(text: string, id: number, value: string): string {
  const { rows, eol } = splitRows(text);
  const control = findSection(rows, 'control');
  if (control !== undefined) {
    for (let i = control.header + 1; i < control.end; i++) {
      if (keyOf(rows[i] ?? '') !== 'stringidmultiplier') continue;
      const multiplier = Number.parseInt(code(rows[i] ?? '').split(/\s+/)[1] ?? '', 10) || 1;
      if (multiplier !== 1) {
        throw new MapEditError('invalid-value', `the string table scales its ids by ${multiplier}`);
      }
    }
  }
  const range = findSection(rows, 'text');
  if (range === undefined) {
    appendSection(rows, 'text', [`stringn ${id} "${value}"`]);
    return rows.join(eol);
  }
  let next = 0;
  let match: number | undefined;
  for (let i = range.header + 1; i < range.end; i++) {
    const row = rows[i] ?? '';
    const key = keyOf(row);
    let rowId: number;
    if (key === 'stringn') {
      rowId = Number.parseInt(code(row).split(/\s+/)[1] ?? '', 10);
      if (!Number.isNaN(rowId)) next = rowId + 1;
    } else if (key === 'string') {
      rowId = next;
      next += 1;
    } else {
      continue;
    }
    if (rowId === id && /"[^"]*"/.test(row)) match = i;
  }
  if (match === undefined) {
    rows.splice(endOfSection(rows, range), 0, `stringn ${id} "${value}"`);
  } else {
    rows[match] = (rows[match] ?? '').replace(/"[^"]*"/, () => `"${value}"`);
  }
  return rows.join(eol);
}
