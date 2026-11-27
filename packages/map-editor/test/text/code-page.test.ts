import { describe, expect, it } from 'vitest';
import { MapEditError } from '../../src/source/source.js';
import { encodeText, textFileEncoding } from '../../src/text/code-page.js';

describe('encodeText', () => {
  it('writes the bytes of the code page, a byte string', () => {
    // CP1250: z a ż ó ł ć
    expect(encodeText('Zażółć', 'windows-1250')).toBe('Za\xbf\xf3\xb3\xe6');
    // CP1251: Д
    expect(encodeText('Д', 'windows-1251')).toBe('\xc4');
  });

  it('writes UTF-8 for a file kept in it', () => {
    expect(encodeText('ł', 'utf-8')).toBe('\xc5\x82');
  });

  it('refuses a character the code page lacks', () => {
    expect(() => encodeText('Ж', 'windows-1250')).toThrow(MapEditError);
  });
});

describe('textFileEncoding', () => {
  it('picks UTF-8 only for a file that is valid UTF-8 and not plain ASCII', () => {
    expect(textFileEncoding(Uint8Array.of(0xc5, 0x82), 'pol')).toBe('utf-8');
    expect(textFileEncoding(Uint8Array.of(0xb3), 'pol')).toBe('windows-1250');
    expect(textFileEncoding(Uint8Array.of(0x61), 'rus')).toBe('windows-1251');
    expect(textFileEncoding(undefined, 'ita')).toBe('windows-1252');
  });
});
