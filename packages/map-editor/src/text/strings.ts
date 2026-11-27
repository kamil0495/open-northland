import type { MapTextLanguage } from '@open-northland/data';
import { STRING_TABLE_DIR } from '@open-northland/map-import';
import { MapEditError, type MapSource, readSourceFile, writeSourceFile } from '../source/source.js';
import { byteStringToBytes, bytesToByteString, encodeText, textFileEncoding } from './code-page.js';
import { setStringText } from './ini-lines.js';

const STRINGS_FILE = 'strings.ini';
const PACKED_STRINGS_FILE = 'strings.cif';

/**
 * Writes one string-table row into `text/<lang>/strings.ini`. Refuses a language that ships only a
 * packed `strings.cif`.
 */
export function setMapString(
  source: MapSource,
  language: MapTextLanguage,
  id: number,
  value: string,
): MapSource {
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
