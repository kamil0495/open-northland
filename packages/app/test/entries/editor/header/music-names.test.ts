import { MUSIC_TYPE_LIMIT } from '@open-northland/formats/ini/map-music';
import { describe, expect, it } from 'vitest';
import { musicChoices } from '../../../../src/entries/editor/header/music-names.js';

describe('musicChoices', () => {
  it('names every code the map header accepts, in code order', () => {
    const choices = musicChoices();

    expect(choices.map((choice) => choice.code)).toEqual(
      Array.from({ length: MUSIC_TYPE_LIMIT }, (_, i) => i),
    );
    expect(choices.every((choice) => choice.label.startsWith(`${choice.code} - `))).toBe(true);
  });
});
