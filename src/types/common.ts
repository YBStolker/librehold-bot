/** Shared identifiers and game settings that appear across endpoints. */

export type Locale = "en" | "pl";

export type PlayerId = string;

export const RESOURCES = ["wood", "clay", "iron"] as const;
export type Resource = (typeof RESOURCES)[number];

/** A full resource amount as the server sends it. */
export interface Resources {
  wood: number;
  clay: number;
  iron: number;
}

/** Alias matching the browser engine's name for {@link Resources}. */
export type ResourceSet = Resources;

export const BUILDING_IDS = [
  "main",
  "barracks",
  "stable",
  "workshop",
  "academy",
  "smithy",
  "statue",
  "market",
  "wood",
  "clay",
  "iron",
  "farm",
  "storage",
  "hide",
  "wall",
] as const;
export type BuildingId = (typeof BUILDING_IDS)[number];

export const RECRUIT_BUILDINGS = [
  "barracks",
  "stable",
  "workshop",
  "academy",
  "statue",
] as const;
export type RecruitBuilding = (typeof RECRUIT_BUILDINGS)[number];

export const UNIT_IDS = [
  "spear",
  "sword",
  "axe",
  "archer",
  "scout",
  "lightCav",
  "mountedArcher",
  "heavyCav",
  "ram",
  "catapult",
  "paladin",
  "noble",
] as const;
export type UnitId = (typeof UNIT_IDS)[number];

/** Partial unit record: the server omits zero entries. */
export type UnitCounts = Partial<Record<UnitId, number>>;

/** A full unit record: every unit key is present. */
export type Units = Record<UnitId, number>;

/** A full building record: every building key is present. */
export type Buildings = Record<BuildingId, number>;

export type VillageBonusKind =
  | "wood"
  | "clay"
  | "iron"
  | "allResources"
  | "infantry"
  | "cavalry"
  | "farm"
  | "storage";

export interface VillageBonus {
  kind: VillageBonusKind;
}

export type Difficulty = "easy" | "normal" | "hard" | "brutal";
export type BotStyle =
  | "farmer"
  | "turtle"
  | "aggressor"
  | "pointBuilder"
  | "opportunist";

export type BarbarianDensity = "sparse" | "normal" | "dense";
export type BattleLossMode = "normal" | "reduced";
export type BotArrival = "allAtOnce" | "rampUp";
export type LastVillage = "protected" | "playersOnly" | "canBeLost";

export type BotStance =
  | "peacefulRetaliate"
  | "peacefulReputation"
  | "normal"
  | "allAgainstHumans";

/** "instant" and "player" are short worlds; long worlds omit the field. */
export type WorldKind = "instant" | "player";

/** Multipliers for one side of a world (humans or bots); 1 means unchanged. */
export interface SideModifiers {
  resources: number;
  recruitment: number;
  building: number;
}

/** A world's rule settings as the server stores and sends them. */
export interface WorldConfig {
  worldSpeed: number;
  unitSpeed: number;
  mapSize: number;
  barbarianDensity: BarbarianDensity;
  battleLosses: BattleLossMode;
  humanModifiers: SideModifiers;
  botModifiers: SideModifiers;
  botCount: number;
  botArrival: BotArrival;
  rampUpDays: number;
  beginnerProtectionDays: number;
  /** Whether a player's last village can be conquered. */
  lastVillage: LastVillage;
  difficulty: Difficulty;
  botStance: BotStance;

  // Short worlds only; omitted for long worlds.
  kind?: WorldKind;
  durationMin?: number;
  joinWindowMin?: number;
  humanSeats?: number;
  botThinkEverySec?: number;
  botTimeScale?: number;
  barbarianLoyalty?: number;
  /** A nobleman needs no coins and coins cannot be minted. */
  noCoins?: boolean;
  /** Replaces the nobleman's price when set. */
  nobleCost?: Resources;
  ownedNobleDropMin?: number;
  ownedNobleDropMax?: number;
  academyExtraNobles?: number;
  dominationShare?: number;
  startPreset?: string;
  snapshotEveryMin?: number;
  villageTotal?: number;

  /** Field battles are on unless switched off. */
  noFieldBattles?: boolean;
  /** Build plans are off for humans (bots keep them). */
  noBuildPlans?: boolean;
  /** The auto-farm is off for humans (bots keep it). */
  noAutoFarm?: boolean;
  /** How close, in tiles, a passing army must come to be seen; 0 means 1. */
  sightRadius?: number;
  /** Nobody sees other players' armies pass. */
  noSight?: boolean;
}

export interface FarmFilters {
  radius: number;
  minMinutesSinceAttack: number;
  maxWall: number;
  hideLosses: boolean;
  hideInbound: boolean;
}

/** Partial farm filter update; omitted fields stay unchanged. */
export interface FarmFiltersPatch {
  radius?: number;
  minMinutesSinceAttack?: number;
  maxWall?: number;
  hideLosses?: boolean;
  hideInbound?: boolean;
}

export interface BuildTemplate {
  id: string;
  name: string;
  steps: BuildingId[];
}
