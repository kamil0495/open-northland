import type { ContentSet } from '@open-northland/data';
import type { MapValidation } from '@open-northland/map-editor';
import type { MapTree } from '@open-northland/map-import';
import type { Entity, WorldSnapshot } from '@open-northland/sim';
import type { ContentIr } from '../../../content/ir/rows.js';

/** The installed game content a world is built from; the worker takes it once. */
export interface BuildArt {
  readonly ir: ContentIr;
  readonly content: ContentSet;
}

/** What the renderer draws of a built world, and the join from its harvestables to the landscape. */
export interface BuiltWorld {
  readonly snapshot: WorldSnapshot;
  /** Each harvestable's placement ordinal in the map's object list. */
  readonly harvestablePlacements: readonly (readonly [Entity, number])[];
  /** Placements whose entities the sim draws from tick zero. */
  readonly pooledPlacements: readonly number[];
}

export type BuildRequest =
  | { readonly kind: 'init'; readonly art: BuildArt | null }
  | { readonly kind: 'validate'; readonly id: number; readonly tree: MapTree; readonly folder: string }
  /** Builds the world of the map validation `id` converted; the worker keeps only the latest. */
  | { readonly kind: 'world'; readonly id: number };

export type BuildReply =
  | { readonly kind: 'validated'; readonly id: number; readonly validation: MapValidation }
  | { readonly kind: 'world'; readonly id: number; readonly world: BuiltWorld }
  | { readonly kind: 'failed'; readonly id: number; readonly message: string };
