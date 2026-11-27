import { deBugReport } from './catalogs/de-bug-report.js';
import { deCampaign } from './catalogs/de-campaign.js';
import { deContent } from './catalogs/de-content.js';
import { deGame } from './catalogs/de-game.js';
import { deKnowledge } from './catalogs/de-knowledge.js';
import { deMapCatalogue } from './catalogs/de-map-catalogue.js';
import { deNetwork } from './catalogs/de-network.js';
import { deNetworkRelay } from './catalogs/de-network-relay.js';
import { deNetworkRoom } from './catalogs/de-network-room.js';
import { deSurfaces } from './catalogs/de-surfaces.js';
import { enEditor } from './catalogs/en-editor.js';
import type { Messages } from './en.js';

export const de = {
  bugReport: deBugReport,
  campaign: deCampaign,
  // Not translated yet: the editor's text is English until its wording settles.
  editor: enEditor,
  knowledge: deKnowledge,
  network: deNetwork,
  mapCatalogue: deMapCatalogue,
  networkRoom: deNetworkRoom,
  networkRelay: deNetworkRelay,
  ...deContent,
  ...deSurfaces,
  ...deGame,
} as const satisfies Messages;
