import type { GfxPattern, GfxPointType } from '@open-northland/data';
import type { TerrainDocument } from '../document.js';
import { type BrushShape, brushWeight } from './height.js';

/** A kind of ground the author paints: the patterns of one `[pointtype]` family that share a logic type. */
export interface GroundFamily {
  /** The family's pattern group (`meadow green`, `water all`). */
  readonly group: string;
  /** The logic type every pattern of the family has; the family's patterns are the commonest one of the group. */
  readonly logicType: number;
  /** The patterns, sorted by name. */
  readonly patterns: readonly string[];
}

export interface GroundBrush {
  readonly shape: BrushShape;
  /** Cells from the centre to the edge. */
  readonly radius: number;
}

/** Point types with no ground of their own: they only lay overlays on it. */
const OVERLAY_FAMILIES = new Set(['road all', 'house all']);

/** `block <ground> <block> <column> <row>`: a tile of a texture laid out over several cells. */
const BLOCK_NAME = /^(.*) (\d\d) (\d\d) (\d\d)(?: \w)?$/i;
/** The block a tiled family paints from; the others arrange larger areas the original's editor composes. */
const PLAIN_BLOCK = '00';

/** The paintable families of the content, in the order the point types list them. */
export function groundFamilies(
  patterns: readonly GfxPattern[],
  pointTypes: readonly GfxPointType[],
): readonly GroundFamily[] {
  const families: GroundFamily[] = [];
  for (const point of pointTypes) {
    if (OVERLAY_FAMILIES.has(point.patternGroup.toLowerCase())) continue;
    const members = patterns.filter(
      (pattern) =>
        pattern.editName !== undefined &&
        pattern.editGroups.some((group) => group.toLowerCase() === point.patternGroup.toLowerCase()),
    );
    const counts = new Map<number, number>();
    for (const member of members) counts.set(member.logicType, (counts.get(member.logicType) ?? 0) + 1);
    const logicType = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (logicType === undefined) continue;
    const names = members
      .filter((member) => member.logicType === logicType)
      .map((member) => member.editName as string)
      .sort();
    families.push({ group: point.patternGroup, logicType, patterns: names });
  }
  return families;
}

function hashOf(x: number, y: number): number {
  const h = Math.imul(Math.imul(x, 73856093) ^ Math.imul(y, 19349663), 2654435761);
  return h >>> 8;
}

/**
 * The pattern of `family` that cell `(x, y)` takes. A family of tiled textures repeats the tiles of its
 * first block (columns along x, rows along y); a family of plain patterns varies by a hash of the cell.
 * Both choices are the editor's own: the original's editor arranges the larger blocks too.
 */
export function patternFor(family: GroundFamily, x: number, y: number): string {
  const tiles = new Map<string, string>();
  const columns = new Set<string>();
  const rows = new Set<string>();
  for (const name of family.patterns) {
    const match = BLOCK_NAME.exec(name);
    if (match === null || match[2] !== PLAIN_BLOCK) continue;
    tiles.set(`${match[3]} ${match[4]}`, name);
    columns.add(match[3] as string);
    rows.add(match[4] as string);
  }
  if (tiles.size > 0) {
    const column = [...columns].sort()[x % columns.size];
    const row = [...rows].sort()[y % rows.size];
    const tile = tiles.get(`${column} ${row}`);
    if (tile !== undefined) return tile;
  }
  const plain = family.patterns.filter((name) => !BLOCK_NAME.test(name));
  const choices = plain.length > 0 ? plain : family.patterns;
  return choices[hashOf(x, y) % choices.length] as string;
}

function stagger(y: number): number {
  return (y & 1) / 2;
}

/** One stroke of ground painting on a terrain document. */
export class GroundStroke {
  constructor(
    private readonly document: TerrainDocument,
    private readonly family: GroundFamily,
    private readonly brush: GroundBrush,
  ) {}

  /**
   * Paints the cells under the brush at `(cx, cy)`. A cell whose triangle is void (the map's border)
   * keeps its ground.
   */
  apply(cx: number, cy: number): void {
    const { width, height, logicA, logicB } = this.document.lanes;
    const { shape, radius } = this.brush;
    const reach = Math.ceil(radius + 1);
    const centreX = cx + stagger(cy);
    for (let y = Math.max(0, cy - reach); y <= Math.min(height - 1, cy + reach); y++) {
      for (let x = Math.max(0, cx - reach); x <= Math.min(width - 1, cx + reach); x++) {
        if (brushWeight(shape, radius, x + stagger(y) - centreX, y - cy) === 0) continue;
        const index = y * width + x;
        if (logicA[index] === 0 || logicB[index] === 0) continue;
        this.document.paintGround(x, y, patternFor(this.family, x, y));
      }
    }
    this.document.flush();
  }
}
