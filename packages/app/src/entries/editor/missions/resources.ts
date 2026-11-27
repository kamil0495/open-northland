import type { ContentSet, MapTextLanguage } from '@open-northland/data';
import {
  briefingPreview,
  listCutscenePages,
  type MapSource,
  readCutscene,
  sourceFolder,
} from '@open-northland/map-editor';
import { loadMapStringTables } from '@open-northland/map-import';

/** Catalogues the mission form picks from instead of free-typing ids and content names. */
export interface MissionResources {
  readonly strings: readonly { readonly id: number; readonly preview: string }[];
  readonly cutscenes: readonly { readonly id: number; readonly label: string }[];
  readonly tribes: readonly string[];
  readonly jobs: readonly string[];
  readonly goods: readonly string[];
  readonly vehicles: readonly string[];
  readonly houses: readonly string[];
  readonly landscapes: readonly string[];
}

function namesOf(rows: readonly { readonly id: string }[]): string[] {
  return [...new Set(rows.map((row) => row.id))].sort((a, b) => a.localeCompare(b));
}

const EMPTY: MissionResources = {
  strings: [],
  cutscenes: [],
  tribes: [],
  jobs: [],
  goods: [],
  vehicles: [],
  houses: [],
  landscapes: [],
};

/**
 * Builds pick lists from the open map's string tables and cutscene pages, plus content names when
 * the installed game content is available.
 */
export function missionResourcesOf(
  source: MapSource | null,
  content: ContentSet | null,
  language: MapTextLanguage,
): MissionResources {
  if (source === null) return EMPTY;

  const tables = loadMapStringTables(sourceFolder(source));
  const preferred = tables[language] ?? tables.eng ?? tables.pol ?? {};
  const stringIds = new Set<number>();
  for (const table of Object.values(tables)) {
    for (const key of Object.keys(table ?? {})) {
      const id = Number.parseInt(key, 10);
      if (Number.isInteger(id)) stringIds.add(id);
    }
  }
  const strings = [...stringIds]
    .sort((a, b) => a - b)
    .map((id) => ({
      id,
      preview: briefingPreview(preferred[id] ?? Object.values(tables).find((t) => t?.[id])?.[id] ?? '', 48),
    }));

  const cutscenes = listCutscenePages(source).map((page) => {
    const lang = page.languages.includes(language) ? language : (page.languages[0] ?? language);
    const view = readCutscene(source, lang, page.id);
    const title = view?.blocks[0]?.text;
    const preview = title !== undefined && title !== '' ? briefingPreview(title, 40) : '';
    return {
      id: page.id,
      label: preview === '' ? `#${page.id}` : `#${page.id} — ${preview}`,
    };
  });

  return {
    strings,
    cutscenes,
    tribes: content === null ? [] : namesOf(content.tribes),
    jobs: content === null ? [] : namesOf(content.jobs),
    goods: content === null ? [] : namesOf(content.goods),
    vehicles: content === null ? [] : namesOf(content.vehicles),
    houses: content === null ? [] : namesOf(content.buildings),
    landscapes: content === null ? [] : namesOf(content.landscape),
  };
}
