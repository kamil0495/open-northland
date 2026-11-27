import {
  type GroundFamily,
  groundFamilies,
  groundRulesOf,
  type TerrainRules,
  transitionRulesOf,
} from '@open-northland/map-editor';
import type { ContentIr } from '../../../content/ir/rows.js';

/** A paintable ground with the colour its palette swatch shows. */
export interface PaletteEntry {
  readonly family: GroundFamily;
  readonly colour: string;
}

/** What painting ground needs of the installed content, or null when a table of it is missing. */
export function terrainRulesOf(ir: ContentIr | undefined): TerrainRules | null {
  if (
    ir?.gfxPatterns === undefined ||
    ir.trianglePatternTypes === undefined ||
    ir.gfxPointTypes === undefined ||
    ir.gfxPatternTransitions === undefined
  ) {
    return null;
  }
  return {
    ground: groundRulesOf(ir.gfxPatterns, ir.trianglePatternTypes),
    transitions: transitionRulesOf(ir.gfxPatterns, ir.gfxPointTypes, ir.gfxPatternTransitions),
  };
}

function swatchColour(group: string): string {
  let hash = 0;
  for (const char of group) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 45% 45%)`;
}

/** The palette of the installed content; empty when it is missing. The swatch hue only tells grounds apart. */
export function groundPaletteOf(ir: ContentIr | undefined): readonly PaletteEntry[] {
  if (ir?.gfxPatterns === undefined || ir.gfxPointTypes === undefined) return [];
  return groundFamilies(ir.gfxPatterns, ir.gfxPointTypes).map((family) => ({
    family,
    colour: swatchColour(family.group),
  }));
}
