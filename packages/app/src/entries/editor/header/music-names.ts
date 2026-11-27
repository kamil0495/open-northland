/**
 * The names of the `DM_MUSIC_TYPE_*` codes a map's `musictype` may carry, indexed by code
 * (`formats/ini/map-music.ts` holds the codes). They are the game's own identifiers, so they stay
 * unlocalized.
 */
const MUSIC_NAMES: readonly string[] = [
  'No music',
  'Culture: mission',
  'Culture: Vikings',
  'Culture: Franks',
  'Culture: Byzantines',
  'Culture: Arabs',
  'Attack: Vikings',
  'Attack: Franks',
  'Attack: Byzantines',
  'Attack: Arabs',
  'Mission: Vikings 1',
  'Mission: Franks 1',
  'Mission: Franks 2',
  'Mission: Byzantines 1',
  'Mission: Byzantines 2',
  'Mission: Byzantines 3',
  'Mission: Byzantines 4',
  'Mission: Arabs 1',
  'Mission: Arabs 2',
  'Mission: Arabs 3',
  'Mission: Midgard 1',
  'Mission: Midgard 2',
  'Jingle: marriage',
  'Jingle: birth',
  'Jingle: civil defense',
  'Jingle: death',
  'Jingle: house built',
  'Jingle: won',
  'Jingle: lost',
  'Jingle: technology',
  'Jingle: open chest',
  'Add-on mission: Arabs 1',
  'Add-on mission: Arabs 2',
  'Add-on mission: Franks 1',
  'Add-on mission: Franks 2',
  'Add-on mission: Franks 3',
  'Add-on mission: Nordland',
  'Add-on mission: Underworld',
  'Add-on mission: Asgard',
];

/** Every code in order, as `code - name` for a music list. */
export function musicChoices(): readonly { readonly code: number; readonly label: string }[] {
  return MUSIC_NAMES.map((name, code) => ({ code, label: `${code} - ${name}` }));
}
