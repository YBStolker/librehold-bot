import {
  BUILDING_IDS,
  UNIT_IDS,
  type BuildingId,
  type Resources,
  type UnitId,
  type Units,
} from "../types/common.js";
import type {
  CommandView,
  PlayerState,
  Village,
} from "../types/game.js";

/**
 * Population, cost and capacity formulas mirror the server's `internal/game` rules
 * (`BuildingPopulation`, `BuildCost`, `StorageCapacity`, `FarmCapacity`, `PopulationUsed`). The
 * coefficients below are the corresponding server balance values (balance.json BUILDINGS[].maxLevel/
 * basePop/popFactor/baseCost/costFactor, UNITS[].pop, RESOURCE_BALANCE and BONUS_BALANCE).
 */
const BUILDING_MAX_LEVEL: Record<BuildingId, number> = {
  academy: 3,
  barracks: 25,
  clay: 30,
  farm: 30,
  hide: 10,
  iron: 30,
  main: 30,
  market: 25,
  smithy: 20,
  stable: 20,
  statue: 1,
  storage: 30,
  wall: 20,
  wood: 30,
  workshop: 15,
};

export interface BuildingRequirement {
  building: BuildingId;
  level: number;
}

const BUILDING_REQUIREMENTS: Record<
  BuildingId,
  readonly BuildingRequirement[]
> = {
  main: [],
  barracks: [{ building: "main", level: 3 }],
  stable: [
    { building: "barracks", level: 5 },
    { building: "smithy", level: 5 },
  ],
  workshop: [
    { building: "main", level: 10 },
    { building: "smithy", level: 10 },
  ],
  academy: [
    { building: "main", level: 20 },
    { building: "market", level: 10 },
    { building: "smithy", level: 20 },
  ],
  smithy: [
    { building: "main", level: 5 },
    { building: "barracks", level: 1 },
  ],
  statue: [{ building: "main", level: 1 }],
  market: [
    { building: "main", level: 3 },
    { building: "storage", level: 2 },
  ],
  wood: [],
  clay: [],
  iron: [],
  farm: [],
  storage: [],
  hide: [],
  wall: [{ building: "barracks", level: 1 }],
};

const BUILDING_COST: Record<
  BuildingId,
  { baseCost: Resources; costFactor: Resources }
> = {
  main: {
    baseCost: { wood: 90, clay: 80, iron: 70 },
    costFactor: { wood: 1.26, clay: 1.275, iron: 1.26 },
  },
  barracks: {
    baseCost: { wood: 200, clay: 170, iron: 90 },
    costFactor: { wood: 1.26, clay: 1.28, iron: 1.26 },
  },
  stable: {
    baseCost: { wood: 270, clay: 240, iron: 260 },
    costFactor: { wood: 1.26, clay: 1.28, iron: 1.26 },
  },
  workshop: {
    baseCost: { wood: 300, clay: 240, iron: 260 },
    costFactor: { wood: 1.26, clay: 1.28, iron: 1.26 },
  },
  academy: {
    baseCost: { wood: 15_000, clay: 25_000, iron: 10_000 },
    costFactor: { wood: 2, clay: 2, iron: 2 },
  },
  smithy: {
    baseCost: { wood: 220, clay: 180, iron: 240 },
    costFactor: { wood: 1.26, clay: 1.275, iron: 1.26 },
  },
  statue: {
    baseCost: { wood: 220, clay: 220, iron: 220 },
    costFactor: { wood: 1.26, clay: 1.275, iron: 1.26 },
  },
  market: {
    baseCost: { wood: 100, clay: 100, iron: 100 },
    costFactor: { wood: 1.26, clay: 1.275, iron: 1.26 },
  },
  wood: {
    baseCost: { wood: 50, clay: 60, iron: 40 },
    costFactor: { wood: 1.25, clay: 1.275, iron: 1.245 },
  },
  clay: {
    baseCost: { wood: 65, clay: 50, iron: 40 },
    costFactor: { wood: 1.27, clay: 1.265, iron: 1.24 },
  },
  iron: {
    baseCost: { wood: 75, clay: 65, iron: 70 },
    costFactor: { wood: 1.252, clay: 1.275, iron: 1.24 },
  },
  farm: {
    baseCost: { wood: 45, clay: 40, iron: 30 },
    costFactor: { wood: 1.3, clay: 1.32, iron: 1.29 },
  },
  storage: {
    baseCost: { wood: 60, clay: 50, iron: 40 },
    costFactor: { wood: 1.265, clay: 1.27, iron: 1.245 },
  },
  hide: {
    baseCost: { wood: 50, clay: 60, iron: 50 },
    costFactor: { wood: 1.25, clay: 1.25, iron: 1.25 },
  },
  wall: {
    baseCost: { wood: 50, clay: 100, iron: 20 },
    costFactor: { wood: 1.26, clay: 1.275, iron: 1.26 },
  },
};

const BUILDING_POPULATION: Record<
  BuildingId,
  { basePop: number; popFactor: number }
> = {
  main: { basePop: 5, popFactor: 1.17 },
  barracks: { basePop: 7, popFactor: 1.17 },
  stable: { basePop: 8, popFactor: 1.17 },
  workshop: { basePop: 8, popFactor: 1.17 },
  academy: { basePop: 80, popFactor: 1.17 },
  smithy: { basePop: 20, popFactor: 1.17 },
  statue: { basePop: 10, popFactor: 1.17 },
  market: { basePop: 20, popFactor: 1.17 },
  wood: { basePop: 5, popFactor: 1.155 },
  clay: { basePop: 10, popFactor: 1.14 },
  iron: { basePop: 10, popFactor: 1.17 },
  farm: { basePop: 0, popFactor: 1 },
  storage: { basePop: 0, popFactor: 1.15 },
  hide: { basePop: 2, popFactor: 1.17 },
  wall: { basePop: 5, popFactor: 1.17 },
};

export const UNIT_POPULATION: Record<UnitId, number> = {
  spear: 1,
  sword: 1,
  axe: 1,
  archer: 1,
  scout: 2,
  lightCav: 4,
  mountedArcher: 5,
  heavyCav: 6,
  ram: 5,
  catapult: 8,
  paladin: 10,
  noble: 100,
};

const UNIT_COST: Record<UnitId, Resources> = {
  spear: { wood: 50, clay: 30, iron: 10 },
  sword: { wood: 30, clay: 30, iron: 70 },
  axe: { wood: 60, clay: 30, iron: 40 },
  archer: { wood: 100, clay: 30, iron: 60 },
  scout: { wood: 50, clay: 50, iron: 20 },
  lightCav: { wood: 125, clay: 100, iron: 250 },
  mountedArcher: { wood: 250, clay: 100, iron: 150 },
  heavyCav: { wood: 200, clay: 150, iron: 600 },
  ram: { wood: 300, clay: 200, iron: 200 },
  catapult: { wood: 320, clay: 400, iron: 100 },
  paladin: { wood: 20, clay: 20, iron: 40 },
  noble: { wood: 40_000, clay: 50_000, iron: 50_000 },
};

const UNIT_RESEARCH_REQUIREMENTS: Record<
  UnitId,
  readonly BuildingRequirement[]
> = {
  spear: [{ building: "barracks", level: 1 }],
  sword: [
    { building: "barracks", level: 1 },
    { building: "smithy", level: 1 },
  ],
  axe: [
    { building: "barracks", level: 1 },
    { building: "smithy", level: 1 },
  ],
  archer: [
    { building: "barracks", level: 1 },
    { building: "smithy", level: 1 },
  ],
  scout: [
    { building: "stable", level: 1 },
    { building: "smithy", level: 5 },
  ],
  lightCav: [
    { building: "stable", level: 3 },
    { building: "smithy", level: 5 },
  ],
  mountedArcher: [
    { building: "stable", level: 5 },
    { building: "smithy", level: 10 },
  ],
  heavyCav: [
    { building: "stable", level: 10 },
    { building: "smithy", level: 15 },
  ],
  ram: [{ building: "workshop", level: 1 }],
  catapult: [{ building: "workshop", level: 5 }],
  paladin: [{ building: "statue", level: 1 }],
  noble: [{ building: "academy", level: 1 }],
};

const RESEARCH_UNLOCK_COST: Record<UnitId, Resources> = {
  spear: { wood: 500, clay: 300, iron: 100 },
  sword: { wood: 300, clay: 300, iron: 700 },
  axe: { wood: 600, clay: 300, iron: 400 },
  archer: { wood: 1000, clay: 300, iron: 600 },
  scout: { wood: 500, clay: 500, iron: 200 },
  lightCav: { wood: 1250, clay: 1000, iron: 2500 },
  mountedArcher: { wood: 2500, clay: 1000, iron: 1500 },
  heavyCav: { wood: 2000, clay: 1500, iron: 6000 },
  ram: { wood: 3000, clay: 2000, iron: 2000 },
  catapult: { wood: 3200, clay: 4000, iron: 1000 },
  paladin: { wood: 200, clay: 200, iron: 400 },
  noble: { wood: 0, clay: 0, iron: 0 },
};

const RESEARCH_COST_MULTIPLIER: readonly number[] = [0, 1, 3, 9];
const RESEARCH_MAX_LEVEL = 3;

const RESOURCE_BALANCE = {
  farmBase: 240,
  farmFactor: 1.1722,
  farmLevel0: 0,
  storageBase: 1000,
  storageFactor: 1.2294,
  storageLevel0: 500,
} as const;

const BONUS_BALANCE = {
  farmCapacity: 1.2,
  storageCapacity: 1.5,
} as const;

export interface VillageStats {
  /** Population currently used: buildings (with queued levels), units at home, recruits and units away. */
  population: number;
  /** Farm capacity at the current farm level, including a farm bonus village. */
  maxPopulation: number;
  /** Warehouse capacity at the current storage level, including a storage bonus village. */
  maxStorage: number;
  /** maxPopulation - population (may be negative). */
  freePopulation: number;
}

/** Max level a building can reach (from the server's building definitions). */
export function buildingMaxLevel(id: BuildingId): number {
  return BUILDING_MAX_LEVEL[id];
}

/** Other buildings and levels required before `id` can be built (empty when it has none). */
export function buildingRequirements(id: BuildingId): BuildingRequirement[] {
  return BUILDING_REQUIREMENTS[id].map((requirement) => ({ ...requirement }));
}

/** Resource cost of building `id` at `level` (level 1 is the first level). */
export function buildingCost(id: BuildingId, level: number): Resources {
  if (level <= 0) return { wood: 0, clay: 0, iron: 0 };
  const def = BUILDING_COST[id];
  const exponent = level - 1;
  return {
    wood: Math.round(def.baseCost.wood * Math.pow(def.costFactor.wood, exponent)),
    clay: Math.round(def.baseCost.clay * Math.pow(def.costFactor.clay, exponent)),
    iron: Math.round(def.baseCost.iron * Math.pow(def.costFactor.iron, exponent)),
  };
}

/** Total population of one building at a level (cumulative, not a sum over levels). */
export function buildingPopulation(id: BuildingId, level: number): number {
  if (level <= 0) return 0;
  const def = BUILDING_POPULATION[id];
  if (def.basePop === 0) return 0;
  return Math.round(def.basePop * Math.pow(def.popFactor, level - 1));
}

/** Population of `count` units of one type. */
export function unitPopulation(id: UnitId, count: number): number {
  return count * UNIT_POPULATION[id];
}

/**
 * Recruitment cost of `count` units of one type, mirroring the server's UnitCostIn: a world's
 * non-empty `nobleCost` replaces the default noble price when set.
 */
export function unitCost(
  unitId: UnitId,
  count = 1,
  config?: { nobleCost?: Resources },
): Resources {
  const own = config?.nobleCost;
  const base =
    unitId === "noble" && own && (own.wood > 0 || own.clay > 0 || own.iron > 0)
      ? own
      : UNIT_COST[unitId];
  return {
    wood: base.wood * count,
    clay: base.clay * count,
    iron: base.iron * count,
  };
}

/** Whether a unit must be unlocked/upgraded in the Smithy (its requirements include a Smithy). */
export function unitNeedsResearch(unitId: UnitId): boolean {
  return UNIT_RESEARCH_REQUIREMENTS[unitId].some(
    (requirement) => requirement.building === "smithy",
  );
}

/**
 * Building requirements for researching `unitId`: the unit's building requirements plus the
 * Smithy level 1 required by the server's CheckResearch. Returns copies.
 */
export function researchRequirements(unitId: UnitId): BuildingRequirement[] {
  const requirements = UNIT_RESEARCH_REQUIREMENTS[unitId].map((requirement) => ({
    ...requirement,
  }));
  if (!requirements.some((requirement) => requirement.building === "smithy")) {
    requirements.push({ building: "smithy", level: 1 });
  }
  return requirements;
}

/** Current research level in a village, counting the free level 1 for units not needing the Smithy. */
export function effectiveResearchLevel(village: Village, unitId: UnitId): number {
  const level = village.research[unitId] ?? 0;
  return unitNeedsResearch(unitId) ? level : Math.max(1, level);
}

/** Resource cost of researching a unit to `level` (1 = unlock, 2 = upgrade, 3 = upgrade), mirroring the server's ResearchCost. */
export function researchCost(unitId: UnitId, level: number): Resources {
  const base = RESEARCH_UNLOCK_COST[unitId];
  const multiplier = RESEARCH_COST_MULTIPLIER[level] ?? 0;
  return {
    wood: base.wood * multiplier,
    clay: base.clay * multiplier,
    iron: base.iron * multiplier,
  };
}

/**
 * Cost of the next research upgrade for `unitId` in the village, mirroring the server's CheckResearch:
 * target level is the current effective level + 1 (or a queued job's target level + 1), clamped to the
 * max research level 3.
 */
export function villageResearchCost(village: Village, unitId: UnitId): Resources {
  const current = effectiveResearchLevel(village, unitId);
  const queued = village.researchQueue.find((job) => job.unit === unitId);
  const targetLevel = (queued ? queued.targetLevel : current) + 1;
  return researchCost(unitId, Math.min(targetLevel, RESEARCH_MAX_LEVEL));
}

/** Max population (farm capacity) for the village's current farm level and bonus. */
export function villageMaxPopulation(village: Village): number {
  const level = village.buildings.farm;
  const base =
    level <= 0
      ? RESOURCE_BALANCE.farmLevel0
      : Math.round(
          RESOURCE_BALANCE.farmBase *
            Math.pow(RESOURCE_BALANCE.farmFactor, level - 1),
        );
  return village.bonus?.kind === "farm"
    ? Math.round(base * BONUS_BALANCE.farmCapacity)
    : base;
}

/** Max storage (warehouse capacity) for the village's current storage level and bonus. */
export function villageMaxStorage(village: Village): number {
  const level = village.buildings.storage;
  const base =
    level <= 0
      ? RESOURCE_BALANCE.storageLevel0
      : Math.round(
          RESOURCE_BALANCE.storageBase *
            Math.pow(RESOURCE_BALANCE.storageFactor, level - 1),
        );
  return village.bonus?.kind === "storage"
    ? Math.round(base * BONUS_BALANCE.storageCapacity)
    : base;
}

function allRecruitQueues(village: Village) {
  return [
    village.recruitQueues.barracks,
    village.recruitQueues.stable,
    village.recruitQueues.workshop,
    village.recruitQueues.academy,
    village.recruitQueues.statue,
  ];
}

function villagePopulationAtHome(village: Village): number {
  const levels = { ...village.buildings };
  // Queued building levels reserve their population immediately.
  for (const job of village.buildQueue) {
    if (job.targetLevel > levels[job.building]) {
      levels[job.building] = job.targetLevel;
    }
  }

  let population = 0;
  for (const id of BUILDING_IDS) {
    population += buildingPopulation(id, levels[id] ?? 0);
  }
  for (const unit of UNIT_IDS) {
    population += (village.units[unit] ?? 0) * UNIT_POPULATION[unit];
  }
  for (const queue of allRecruitQueues(village)) {
    for (const job of queue) {
      const remaining = Math.max(0, job.total - job.done);
      population += remaining * UNIT_POPULATION[job.unit];
    }
  }
  return population;
}

function commandHome(command: CommandView): string {
  if (command.cutLoose === true || (command.ownerId ?? "") !== "") return "";
  if (
    command.type === "return" ||
    (command.type === "trade" && command.returning === true)
  ) {
    return command.targetId;
  }
  return command.originId;
}

/** Total merchants of a village: one per Market level (matching the server's MerchantsTotal). */
export function villageMerchantsTotal(village: Village): number {
  return village.buildings.market ?? 0;
}

/** Merchant count on this village's trade commands currently on the road or returning home. */
export function villageMerchantsInTransit(
  village: Village,
  state: PlayerState,
): number {
  let merchants = 0;
  for (const command of state.commands) {
    if (command.type !== "trade") continue;
    if (commandHome(command) !== village.id) continue;
    merchants += command.merchants ?? 0;
  }
  return merchants;
}

/** Free merchants of a village: total merchants minus those in transit, clamped at zero. */
export function villageFreeMerchants(
  village: Village,
  state: PlayerState,
): number {
  return Math.max(
    0,
    villageMerchantsTotal(village) - villageMerchantsInTransit(village, state),
  );
}

/**
 * Current population used by a village: at-home population (buildings, queued building levels,
 * units in the village, remaining recruits) plus this village's units away from home (commands and
 * support stationed in other villages), matching the server's PopulationUsed.
 */
export function villageCurrentPopulation(
  village: Village,
  state: PlayerState,
): number {
  let population = villagePopulationAtHome(village);
  const away: Partial<Record<UnitId, number>> = {};

  for (const command of state.commands) {
    if (command.units === undefined || commandHome(command) !== village.id) {
      continue;
    }
    for (const unit of UNIT_IDS) {
      const count = command.units[unit] ?? 0;
      if (count !== 0) away[unit] = (away[unit] ?? 0) + count;
    }
  }

  // Support stationed in the player's own other villages is visible in their supportFrom.
  for (const other of Object.values(state.villages)) {
    if (other.id === village.id) continue;
    const support = other.supportFrom?.[village.id];
    if (support === undefined) continue;
    for (const unit of UNIT_IDS) {
      const count = support[unit] ?? 0;
      if (count !== 0) away[unit] = (away[unit] ?? 0) + count;
    }
  }

  // Support stationed in other players' villages is summed by the server in supportAbroad.
  const abroad = state.supportAbroad?.[village.id];
  if (abroad !== undefined) {
    for (const unit of UNIT_IDS) {
      const count = abroad[unit] ?? 0;
      if (count !== 0) away[unit] = (away[unit] ?? 0) + count;
    }
  }

  for (const unit of UNIT_IDS) {
    population += (away[unit] ?? 0) * UNIT_POPULATION[unit];
  }
  return population;
}

/**
 * Population used by one unit type in a village: units at home, remaining recruits of that type,
 * and that type's units away from home (commands and support stationed elsewhere), matching the
 * unit's share of the server's PopulationUsed.
 */
export function villageUnitPopulation(
  village: Village,
  state: PlayerState,
  unitId: UnitId,
): number {
  let count = village.units[unitId] ?? 0;

  for (const queue of allRecruitQueues(village)) {
    for (const job of queue) {
      if (job.unit === unitId) count += Math.max(0, job.total - job.done);
    }
  }

  for (const command of state.commands) {
    if (command.units === undefined || commandHome(command) !== village.id) {
      continue;
    }
    count += command.units[unitId] ?? 0;
  }

  // Support stationed in the player's own other villages is visible in their supportFrom.
  for (const other of Object.values(state.villages)) {
    if (other.id === village.id) continue;
    count += other.supportFrom?.[village.id]?.[unitId] ?? 0;
  }

  // Support stationed in other players' villages is summed by the server in supportAbroad.
  count += state.supportAbroad?.[village.id]?.[unitId] ?? 0;

  return unitPopulation(unitId, count);
}

/** Current population, max population, max storage and free population for a village. */
export function villageStats(
  village: Village,
  state: PlayerState,
): VillageStats {
  const population = villageCurrentPopulation(village, state);
  const maxPopulation = villageMaxPopulation(village);
  return {
    population,
    maxPopulation,
    maxStorage: villageMaxStorage(village),
    freePopulation: maxPopulation - population,
  };
}
