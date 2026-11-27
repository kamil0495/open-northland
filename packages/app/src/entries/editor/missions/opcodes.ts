import { MISSION_GOALS, MISSION_PARAMS, MISSION_RESULTS, type MissionParamKind } from '@open-northland/data';
import type { MissionOpcodeLine } from '@open-northland/map-editor';

/** Goal opcodes this build does not evaluate; still editable. */
export const UNSUPPORTED_GOALS = new Set<string>(['IsLandscapePlayer10ConstructionSignOnPoint']);

/** Result opcodes this build does not execute; still editable. */
export const UNSUPPORTED_RESULTS = new Set<string>(['CloseMap']);

export type OpcodeKind = 'goal' | 'result';

export interface OpcodeGroup {
  readonly id: string;
  readonly opcodes: readonly string[];
}

/** Palette groups for goals; membership is UI-only and does not change the format. */
export const GOAL_GROUPS: readonly OpcodeGroup[] = [
  { id: 'always', opcodes: ['True'] },
  {
    id: 'build',
    opcodes: [
      'BuildVehicles',
      'BuildHumans',
      'BuildHouses',
      'BuildHouseOnContinent',
      'GoodsInVehicles',
      'GoodsInHouses',
      'GoodsGlobal',
      'JobEnabled',
      'GoodProduceable',
      'HumanAttachedToWorkHouse',
      'CheckHumanJob',
      'HumansWithHome',
      'Population',
      'NumberOfSoldiers',
      'NumberOfAnimals',
      'CheckNumberOfWildAnimals',
    ],
  },
  {
    id: 'discover',
    opcodes: [
      'FindPos',
      'FindHumans',
      'FindVehicles',
      'FindHouses',
      'FindAnimals',
      'PlayerSeen',
      'DetectGuide',
      'FindPosByPlayersMapMoveable',
      'FindHumansByPlayersMM',
    ],
  },
  {
    id: 'proximity',
    opcodes: [
      'FindPosByHumans',
      'FindPosByVehicles',
      'FindHumansByHumans',
      'FindHumansByVehicles',
      'FindVehiclesByVehicles',
      'FindHousesByHumans',
      'FindHousesByVehicles',
      'IsHumanInVehicle',
      'HumanIsOnContinent',
      'NumberOfSoldiersNearPos',
      'NumberOfCivilainsNearPos',
      'ChestNearPos',
      'NumberOfGoodsInArea',
      'NumberOfHousesInArea',
      'NumberOfGoodsInHousesInArea',
      'NumberOfVehiclesInArea',
      'NumberOfAnimalsInArea',
      'NumberOfGoodsInVehiclesInArea',
    ],
  },
  {
    id: 'conflict',
    opcodes: [
      'HumansDied',
      'VehiclesDied',
      'HousesDied',
      'AnimalsDied',
      'PlayerDied',
      'SoldiersDied',
      'NumberOfHumansDied',
      'NumberOfHumansKilled',
      'PlayerAttackedByPlayer',
      'DiplomacyState',
      'NumberOfGoodsTraded',
      'PayTribute',
    ],
  },
  { id: 'time', opcodes: ['TimeGone', 'RandomTimeGone'] },
  { id: 'missions', opcodes: ['CheckMission', 'IfMissionIsActive', 'IsMissionDone'] },
  { id: 'landscape', opcodes: ['IsAnyLandscapeOnPoint', 'IsLandscapePlayer10ConstructionSignOnPoint'] },
];

/** Palette groups for results. */
export const RESULT_GROUPS: readonly OpcodeGroup[] = [
  {
    id: 'spawn',
    opcodes: [
      'None',
      'SetHuman',
      'SetHumanX',
      'SetVehicle',
      'SetHouse',
      'SetAnimal',
      'SetLandscape',
      'RemoveHumans',
      'RemoveVehicles',
      'RemoveHouses',
      'RemoveAnimals',
      'RemoveLandscape',
      'RemoveHumansNearPos',
      'RemoveVehiclesWithMissionId',
    ],
  },
  {
    id: 'missions',
    opcodes: [
      'ActivateMission',
      'DeactivateMission',
      'SetVisible',
      'DisableAll',
      'MissionWon',
      'MissionFailed',
      'AllowMap',
      'CloseMap',
      'StartSubMission',
      'EndSubMission',
      'Exit',
      'Mission quit and play video',
    ],
  },
  {
    id: 'movement',
    opcodes: [
      'SendHuman',
      'SendVehicle',
      'DockVehicle',
      'MoveHuman',
      'MoveUnitsInArea',
      'AttachHumanToVehicle',
      'DetachHumanFromVehicle',
      'StopHumanByPlayerId',
      'SelectHuman',
    ],
  },
  {
    id: 'goods',
    opcodes: [
      'AddGoodsToHouses',
      'AddGoodsToVehicle',
      'AddGoodsToAnyStock',
      'AddGoodsToMapArea',
      'RemoveGoodsFromMapArea',
      'CreateTribute',
      'AddTributeGoods',
      'ClearTribute',
      'SetRandomChestOnRandomPos',
      'SetRandomChestOnPosition',
    ],
  },
  {
    id: 'tech',
    opcodes: [
      'AllowJob',
      'AllowHouse',
      'AllowGood',
      'EnableJob',
      'EnableHouse',
      'EnableGood',
      'SetHouseExtensionLevel',
      'SetHouseOverlayState',
      'SetHouseBehaviourFlag',
      'SetHouseBuildForbiddenArea',
    ],
  },
  {
    id: 'diplomacy',
    opcodes: [
      'SetDiplomacy',
      'SetDiplomacyNotChangeableFlag',
      'ChangeHumanPlayerId',
      'ChangePlayerPlayerId',
      'ChangeVehiclesPlayerId',
      'ChangeHousesPlayerId',
      'ChangePlayerIdInArea',
      'ChangeAnimalPlayerIdInArea',
      'ChangeHumanObjectIdInArea',
      'ChangeMissionIdOfHumanInRange',
      'ChangeMissionIdOfPlayer',
      'ChangeMissionIdOfVehiclesInRange',
      'ChangeMissionIdOfPlayersVehiclesOnContinent',
      'ChangeMissionIdOfVehicles',
      'SetExternalFlag',
      'SetImportHumanFlag',
      'SetPlayerBehaviourFlag',
      'SetHumanBehaviourFlag',
    ],
  },
  {
    id: 'presentation',
    opcodes: [
      'PlayCutscene',
      'PlaySound',
      'SetCameraPosition',
      'SetGuiMarker',
      'SetHumanName',
      'SetWeather',
      'StartEarthQuake',
      'SetMapAreaMarker',
      'SetMapAreaMarkerMagic',
      'SetImportLandscapeMarker',
      'SetVertexColor',
      'SetVertexColorOnLand',
    ],
  },
  {
    id: 'landscape',
    opcodes: [
      'ExploreArea',
      'HealHumansInArea',
      'RemoveHPsOfHousesInArea',
      'RemoveHPsOfHousesInAreaX',
      'RemoveLandscapesInArea',
      'RemoveFXWaveLandscapeInArea',
      'RemoveFXSmokeLandscapeInArea',
      'RemoveBlockerLandscapeInArea',
      'RemoveFX1LandscapeInArea',
      'RemoveFX2LandscapeInArea',
      '1 Open/0 CloseWallGate',
    ],
  },
  {
    id: 'info',
    opcodes: [
      'InfoClear',
      'InfoShowString',
      'InfoCountGoodsInArea',
      'InfoCountHousesInArea',
      'InfoCountHumenInArea',
      'InfoCountSoldiersInArea',
      'InfoCountAnimalsInArea',
    ],
  },
];

const GOAL_NAMES = new Set(MISSION_GOALS.map((row) => row[0]));
const RESULT_NAMES = new Set(MISSION_RESULTS.map((row) => row[0]));

/** Every opcode that belongs to no group, so the palette never hides one. */
function leftover(kind: OpcodeKind, groups: readonly OpcodeGroup[]): string[] {
  const named = new Set(groups.flatMap((group) => group.opcodes));
  const all = kind === 'goal' ? GOAL_NAMES : RESULT_NAMES;
  return [...all].filter((name) => !named.has(name));
}

export const GOAL_OTHER = leftover('goal', GOAL_GROUPS);
export const RESULT_OTHER = leftover('result', RESULT_GROUPS);

export function isUnsupported(kind: OpcodeKind, opcode: string): boolean {
  const key = opcode.trim();
  return kind === 'goal' ? UNSUPPORTED_GOALS.has(key) : UNSUPPORTED_RESULTS.has(key);
}

export function defaultArgs(kinds: readonly MissionParamKind[]): string[] {
  const args: string[] = [];
  for (const kind of kinds) {
    const width = MISSION_PARAMS[kind].tokens;
    if (kind === 'point') {
      args.push('0', '0');
      continue;
    }
    if (
      kind === 'tribeName' ||
      kind === 'jobName' ||
      kind === 'goodName' ||
      kind === 'vehicleTypeName' ||
      kind === 'houseTypeName' ||
      kind === 'houseName' ||
      kind === 'landscapeName'
    ) {
      args.push('');
      continue;
    }
    if (kind === 'diplomacyName') {
      args.push('friend');
      continue;
    }
    for (let i = 0; i < width; i++) args.push('0');
  }
  return args;
}

export function blankOpcode(kind: OpcodeKind, opcode: string): MissionOpcodeLine {
  const table = kind === 'goal' ? MISSION_GOALS : MISSION_RESULTS;
  const row = table.find((entry) => entry[0].toLowerCase() === opcode.toLowerCase());
  const [, ...params] = row ?? ([opcode] as const);
  return { opcode: row?.[0] ?? opcode, args: defaultArgs(params) };
}
