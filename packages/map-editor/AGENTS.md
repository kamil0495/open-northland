# Map editor package contract

`packages/map-editor` is the editor's model: what a map is while it is edited, the edits that change
it, their history and the checks a map passes before it is saved. The browser UI lives in
`packages/app` as the `?editor` entry and the Electron shell serves it. The root
[`AGENTS.md`](../../AGENTS.md) applies.

## Boundary

- No DOM, no `fs`, no `electron`, no Pixi, and no import of `sim`, `render`, `audio` or `app`. Files
  arrive and leave as a `MapTree` (path to bytes); the shell that picks a folder or an archive owns
  the I/O. The package depends on `data`, `formats` and `map-import` only.
- **The source folder is the edited document.** A map is a `MapSource`: the `MapTree` of one map
  folder in the original game's layout (`docs/formats/MAP-FOLDER.md`). The converted documents the
  game loads (`TerrainMapFile`, `MapScript`, `MapMeta`) are derived from it by `map-import`
  (`convertMapFolder`), never edited and never written back: they drop identifiers, file forms and
  chunks the original keeps.
- An edit is a pure function from one `MapSource` to the next. It rewrites only the files it owns and
  leaves every other file's bytes as they are; an unedited file is the same `Uint8Array`. Undo
  restores a previous `MapSource`, so no edit carries an inverse.
- An edit refuses what it cannot write faithfully with a `MapEditError` instead of writing
  something else: a header or string table that exists only in the packed `map.cif` or `strings.cif`
  form, text the language's code page cannot hold, a value outside the format's range.
- A map is valid when `map-import` converts it. `validateMapSource` is that conversion; the editor
  never keeps a second reader of the same files.
- No file of the original game, decoded content or capture is committed, here or in tests; tests
  build synthetic map folders (`docs/LEGAL.md`).

## Structure

- `source/`: `MapSource`, opening one map folder of a tree, reading and replacing a file.
- `text/`: byte-preserving edits of the readable `.ini` and `.inc` files and their code pages.
- `header/`: reading and editing a map's name, description, music and listing.
- `missions/`: reading and editing plaintext `mission.inc` (`[MissionData]` triggers), remapping
  `missionIndex` args when missions move, writing mission description strings into `strings.ini`,
  and the cross-mission edge list the block editor draws.
- `briefings/`: listing `NNNN.hlt` cutscene pages and editing labelled blocks in `briefings.txt`.
- `terrain/`: the `map.dat` terrain as lanes (`lanes.ts`), a `TerrainDocument` that records an edit as a
  `TerrainPatch` (`patch.ts`, `document.ts`), writing patches into `map.dat` (`materialise.ts`), and
  the brushes in `tools/`. `derive/` recomputes the lanes that follow from heights and ground
  (`docs/formats/MAPDAT.md`), `transitions/` lays the `emt1`..`emt4` transitions and `ground-edit.ts` ties
  painting to both. A source carries its terrain edits as patches until a save materialises them.
- `save/`: a `MapSource` laid out as a folder (with or without `opennorthland.json`) or a `.c2m` (`exportMapSource`), the files an edit changed since the last save, and what a layout without the additions file would drop. It returns bytes and paths; writing them is the shell's.
- `history.ts`: undo and redo over `MapSource` values.
- `validate.ts`: the conversion as a list of problems.

Tests mirror `src/` under `test/`.
