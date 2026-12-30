import type { Intent } from "../intents/base.js";
import { AgentContext } from "./agent_context.js";
import type { BuildingId, Buildings, Resources, UnitId, Units } from "../types/common.js";
import type { Village } from "../types/game.js";
import { BuildIntent, ClaimQuestIntent, MintIntent, RecruitIntent, RenameVillageIntent, ResearchIntent, TradeIntent } from "../intents/orders.js";
import { Result } from "../util/result.js";
import { buildingCost, buildingMaxLevel, buildingRequirements, UNIT_POPULATION } from "./village_stats.js";
import type { QuestDef } from "../data/quests.js";
import { getTotalResources, isDefenseVillage } from "../util/game.js";
import { divObject, gtObject, mulObject, subObject } from "../util/object_operations.js";

const SEND_RESOURCES_PROPORTION = 0.6;
const ARMY_SPEND_PROPORTION = 0.5;
const ARMY_NONMAX_PROPORTION = 0.75;
const ARMY_MAX_PROPORTION = 0.95;
const COIN_COST: Resources = { wood: 28_000, clay: 30_000, iron: 25_000 };
const HETMAN_COST: Resources = { wood: 40_000, clay: 50_000, iron: 50_000 };
const COIN_HETMAN_PROPORTION = 0.75;
const MAX_POINTS = 12_379;

const ATTACK_ARMY: Units = {
  spear: 0,
  sword: 0,
  axe: 0.45,
  archer: 0,
  scout: 0,
  lightCav: 0.45,
  mountedArcher: 0,
  heavyCav: 0,
  ram: 0.1,
  catapult: 0,
  paladin: 0,
  noble: 0,
};

const DEFENSE_ARMY: Units = {
  spear: 0,
  sword: 0.45,
  axe: 0,
  archer: 0.45,
  scout: 0.1,
  lightCav: 0,
  mountedArcher: 0,
  heavyCav: 0,
  ram: 0,
  catapult: 0,
  paladin: 0,
  noble: 0,
};

const TARGET_1: Buildings = {
  main: 20,
  barracks: 0,
  stable: 3,
  workshop: 1,
  academy: 0,
  smithy: 1,
  statue: 0,
  market: 0,
  wood: 99,
  clay: 99,
  iron: 99,
  farm: 25,
  storage: 25,
  hide: 0,
  wall: 10,
};

const TARGET_2: Buildings = {
  main: 99,
  barracks: 0,
  stable: 0,
  workshop: 0,
  academy: 99,
  smithy: 0,
  statue: 0,
  market: 99,
  wood: 0,
  clay: 0,
  iron: 0,
  farm: 99,
  storage: 99,
  hide: 0,
  wall: 99,
};

const TARGET_MAX: Buildings = {
  main: 99,
  barracks: 99,
  stable: 99,
  workshop: 99,
  academy: 99,
  smithy: 99,
  statue: 99,
  market: 99,
  wood: 99,
  clay: 99,
  iron: 99,
  farm: 99,
  storage: 99,
  hide: 99,
  wall: 99,
};

type AgentErrorId = "NoAction" | "ActualError" | "CannotBuildYet" | "NotEnoughResources" | "BuildQueueFull" | "Unreachable";

export class AgentError extends Error {
  id: AgentErrorId;
  data?: any;
  inner?: Error;

  constructor(id: AgentErrorId, options?: { message?: string; data?: any; inner?: Error }) {
    super(options?.message);
    this.id = id;
    this.data = options?.data;
    this.inner = options?.inner;
  }
}

export function getAction(ctx: AgentContext): Result<Intent, AgentError> {
  const errors: AgentError[] = [];
  const noActionErrors: AgentError[] = [];

  const results = [
    getRenameVillageAction(ctx), //
    getTargetVillageAction(ctx, [TARGET_1, TARGET_2, TARGET_MAX]),
    getUpgradeAction(ctx),
    getMerchantTransferAction(ctx),
    getTrainArmyAction(ctx),
    getCoinHetmanAction(ctx),
    getClaimQuestAction(ctx),
  ];

  for (let i = 0; i < results.length; i++) {
    const result = results[i] as Result<Intent, AgentError>;
    if (result.is_ok) {
      return result;
    } else if (result.err.id === "NoAction") {
      noActionErrors.push(result.err);
    } else {
      errors.push(result.err);
    }
  }

  if (errors.length) {
    return Result.err(new AgentError("ActualError", { data: { function: "getAction", errors } }));
  }

  return Result.err(new AgentError("NoAction", { data: { function: "getAction", noActionErrors } }));
}

function getRenameVillageAction(ctx: AgentContext): Result<Intent, AgentError> {
  const villages = Object.values(ctx.player.villages);
  villages.sort((a, b) => (a.conqueredAt || 0) - (b.conqueredAt || 0));
  for (let i = 0; i < villages.length; i++) {
    const village = villages[i] as Village;
    const villageName = `${ctx.account?.username} ${i + 1}`;
    if (village.name !== villageName) {
      return Result.ok(new RenameVillageIntent({ villageId: village.id, name: villageName }));
    }
  }

  return Result.err(new AgentError("NoAction", { data: "getRenameVillageAction" }));
}

function getClaimQuestAction(ctx: AgentContext): Result<Intent, AgentError> {
  const quests = ctx.player.human.quests;
  const claimables = quests.completed
    .filter(id => !quests.claimed.includes(id))
    .map(id => ctx.getQuest(id))
    .filter(Boolean) as QuestDef[];
  if (!claimables.length) {
    return Result.err(new AgentError("NoAction", { data: "No claimable quests." }));
  }

  const village = Object.values(ctx.player.villages).reduce((a, b) => (a.buildings.storage < b.buildings.storage ? a : b));
  for (const claimable of claimables) {
    if (!claimable?.reward.resources) {
      return Result.ok(new ClaimQuestIntent({ questId: claimable?.id as string, villageId: village.id }));
    }
  }

  let lowestWasteQuest = claimables[0] as QuestDef;
  let lowestWaste = getWaste(ctx, village, lowestWasteQuest);
  for (let i = 1; i < claimables.length && lowestWaste > 0; i++) {
    const quest = claimables[i];
    if (!quest?.reward.resources) continue;
    const waste = getWaste(ctx, village, quest);
    if (waste < lowestWaste) {
      lowestWasteQuest = quest;
      lowestWaste = waste;
    }
  }

  const rewardTotal = (Object.values(lowestWasteQuest.reward.resources as any) as number[]).reduce((acc, cur) => acc + cur);
  const wasteProportion = lowestWaste / rewardTotal;
  if (wasteProportion > 0.05) {
    return Result.err(new AgentError("NoAction", { data: { message: "Waste to high.", wasteProportion, lowestWaste, lowestWasteQuest } }));
  }

  return Result.ok(new ClaimQuestIntent({ questId: lowestWasteQuest.id, villageId: village.id }));
}

function getWaste(ctx: AgentContext, village: Village, quest: QuestDef): number {
  if (!quest.reward.resources) {
    return 0;
  }
  const maxStorage = ctx.getMaxStorage(village.id);
  const woodWaste = quest.reward.resources.wood - (maxStorage - village.resources.wood);
  const clayWaste = quest.reward.resources.clay - (maxStorage - village.resources.clay);
  const ironWaste = quest.reward.resources.iron - (maxStorage - village.resources.iron);
  return woodWaste + clayWaste + ironWaste;
}

function getTargetVillageAction(ctx: AgentContext, targets: Buildings[]): Result<Intent, AgentError> {
  const cannotBuildErrors = [];
  for (const village of Object.values(ctx.player.villages)) {
    if (village.buildQueue.length >= 1) {
      cannotBuildErrors.push(new AgentError("NoAction", { data: { village: village.name, message: "Only fills empty queue." } }));
      continue;
    }

    let target = null;
    for (let i = 0; i < targets.length; i++) {
      if (!isAtTargetVillage(village.buildings, targets[i] as Buildings)) {
        target = targets[i];
        break;
      }
    }
    if (!target) {
      return Result.err(new AgentError("NoAction", { data: "All targets met" }));
    }
    const buildCanditates: BuildingId[] = [];
    for (const [key, currentLevel] of Object.entries(village.buildings)) {
      const building = key as BuildingId;
      const targetLevel = target[building];
      if (currentLevel < targetLevel) {
        const toBuild = getBuildingWithRequirement(ctx, village, building);
        const canBuildResult = ctx.canBuild(village.id, toBuild);
        if (canBuildResult.is_ok) {
          buildCanditates.push(toBuild);
        }
      }
    }
    if (buildCanditates.length) {
      const buildingIdCosts = buildCanditates.map(buildingId => {
        const cost = Object.values(buildingCost(buildingId, village.buildings[buildingId])).reduce((acc, cur) => acc + cur);
        const buildingIdCost = { buildingId, cost };
        return buildingIdCost;
      });
      const cheapest = buildingIdCosts.reduce((a, b) => (a.cost < b.cost ? a : b));
      const cheapestId = cheapest?.buildingId as BuildingId;
      return Result.ok(new BuildIntent({ building: cheapestId, villageId: village.id }));
    }
  }
  return Result.err(new AgentError("NoAction", { data: { cannotBuildErrors } }));
}

function isAtTargetVillage(village: Buildings, target: Buildings) {
  for (const [key, currentLevel] of Object.entries(village)) {
    const building = key as BuildingId;
    const targetLevel = target[building];
    const maxLevel = buildingMaxLevel(building);
    if (currentLevel < maxLevel && currentLevel < targetLevel) {
      return false;
    }
  }
  return true;
}

function getBuildingWithRequirement(ctx: AgentContext, village: Village, building: BuildingId): BuildingId {
  const requirements = buildingRequirements(building);
  let toBuild = building;
  for (const requirement of requirements) {
    if (village.buildings[requirement.building] < requirement.level) {
      toBuild = getBuildingWithRequirement(ctx, village, requirement.building);
      break;
    }
  }

  const canBuildResult = ctx.canBuild(village.id, toBuild);
  if (!canBuildResult.is_ok) {
    if (canBuildResult.err.id === "StorageCapacityTooLow") {
      const buildStoreResult = ctx.canBuild(village.id, "storage");
      if (buildStoreResult.is_ok) {
        toBuild = "storage";
      }
    } else if (canBuildResult.err.id === "NotEnoughPopulation") {
      const buildFarmResult = ctx.canBuild(village.id, "farm");
      if (buildFarmResult.is_ok) {
        toBuild = "farm";
      } else if (buildFarmResult.err.id === "StorageCapacityTooLow") {
        const buildStoreResult = ctx.canBuild(village.id, "storage");
        if (buildStoreResult.is_ok) {
          toBuild = "storage";
        }
      }
    }
  }
  return toBuild;
}

function getUpgradeAction(ctx: AgentContext): Result<Intent, AgentError> {
  for (const villageId in ctx.player.villages) {
    const village = ctx.player.villages[villageId];
    if (!village || village.researchQueue.length || village.buildings.smithy <= 0) {
      continue;
    }

    const unitLevels = Object.entries(village.research).filter(
      ([unit, level]) =>
        level < 3 && //
        (unit as UnitId) !== "noble" &&
        ctx.meetsResearchRequirements(villageId, unit as UnitId).is_ok,
    );
    if (!unitLevels.length) {
      continue;
    }

    const unitCosts = unitLevels
      .map(([unitId, _level]) => ({ unitId, cost: ctx.getResearchCost(villageId, unitId as UnitId) }))
      .filter(({ cost }) => ctx.canAfford(villageId, cost).is_ok);
    if (!unitCosts.length) {
      continue;
    }

    const unitTotalCosts = unitCosts.map(({ unitId, cost }) => ({ unitId, totalCost: Object.values(cost).reduce((a, b) => a + b) }));
    const cheapest = unitTotalCosts.reduce((a, b) => (a.totalCost < b.totalCost ? a : b));
    return Result.ok(new ResearchIntent({ villageId, unit: cheapest?.unitId as UnitId }));
  }

  return Result.err(new AgentError("NoAction"));
}

function getMerchantTransferAction(ctx: AgentContext): Result<Intent, AgentError> {
  const villages = Object.values(ctx.player.villages);
  const needResourceVillages = villages
    .map(village => ({ village, effectiveResources: ctx.getEffectiveResources(village.id) }))
    .filter(({ effectiveResources }) => effectiveResources.is_ok)
    .map(({ village, effectiveResources }) => ({ village, effectiveResources: effectiveResources.ok }))
    .filter(({ village, effectiveResources }) => {
      const needUpTo = ctx.getMaxStorage(village.id) * SEND_RESOURCES_PROPORTION;
      const needWood = Math.max(0, needUpTo - effectiveResources.wood);
      const needClay = Math.max(0, needUpTo - effectiveResources.clay);
      const needIron = Math.max(0, needUpTo - effectiveResources.iron);
      const needTotal = needWood + needClay + needIron;
      return needTotal > 200;
    });

  if (!needResourceVillages.length) {
    return Result.err(new AgentError("NoAction", { data: "No one needs resources." }));
  }

  const giveResourceVillages = villages
    .filter(village => ctx.getFreeMerchants(village.id) > 0)
    .filter(village => {
      const maxStorage = ctx.getMaxStorage(village.id);
      const proportion = divObject(village.resources, maxStorage);
      const give = gtObject(proportion, SEND_RESOURCES_PROPORTION);
      return give.wood || give.clay || give.iron;
    });

  if (!giveResourceVillages.length) {
    return Result.err(new AgentError("NoAction", { data: "No one can give resources." }));
  }

  const needResourceVillage = needResourceVillages.reduce((a, b) =>
    getTotalResources(a.effectiveResources) < getTotalResources(b.effectiveResources) ? a : b,
  );

  const needUpTo = ctx.getMaxStorage(needResourceVillage.village.id) * SEND_RESOURCES_PROPORTION;

  const needWood = Math.max(0, needUpTo - needResourceVillage.effectiveResources.wood);
  const needClay = Math.max(0, needUpTo - needResourceVillage.effectiveResources.clay);
  const needIron = Math.max(0, needUpTo - needResourceVillage.effectiveResources.iron);

  const giveResourceVillage = giveResourceVillages
    .map(village => {
      const giveUpTo = ctx.getMaxStorage(village.id) * SEND_RESOURCES_PROPORTION;

      const giveWood = Math.max(0, village.resources.wood - giveUpTo);
      const giveClay = Math.max(0, village.resources.clay - giveUpTo);
      const giveIron = Math.max(0, village.resources.iron - giveUpTo);

      const missingWood = Math.max(0, needWood - giveWood);
      const missingClay = Math.max(0, needClay - giveClay);
      const missingIron = Math.max(0, needIron - giveIron);

      const missingTotal = missingWood + missingClay + missingIron;

      return { village, missingTotal };
    })
    .reduce((a, b) => (a.missingTotal < b.missingTotal ? a : b)).village;

  const giveUpTo = ctx.getMaxStorage(giveResourceVillage.id) * SEND_RESOURCES_PROPORTION;
  const giveWood = Math.max(0, giveResourceVillage.resources.wood - giveUpTo);
  const giveClay = Math.max(0, giveResourceVillage.resources.clay - giveUpTo);
  const giveIron = Math.max(0, giveResourceVillage.resources.iron - giveUpTo);

  const sendWood = Math.round(Math.min(needWood, giveWood));
  const sendClay = Math.round(Math.min(needClay, giveClay));
  const sendIron = Math.round(Math.min(needIron, giveIron));

  const totaal = sendWood + sendClay + sendIron;

  if (totaal < 200) {
    return Result.err(new AgentError("NoAction", { data: "Nothing to send." }));
  }

  return Result.ok(
    new TradeIntent({
      originId: giveResourceVillage.id,
      targetId: needResourceVillage.village.id,
      amount: { wood: sendWood, clay: sendClay, iron: sendIron },
    }),
  );
}

function getTrainArmyAction(ctx: AgentContext): Result<Intent, AgentError> {
  for (const village of Object.values(ctx.player.villages)) {
    const villageId = village.id;
    const isMax = village.buildings.farm >= ctx.getMaxBuildingLevel("farm");
    const armyProportion = isMax ? ARMY_MAX_PROPORTION : ARMY_NONMAX_PROPORTION;
    const armyPopulation = ctx.getFreePopulation(village.id) * armyProportion;
    const isDefense = isDefenseVillage(village);
    const targetArmy = isDefense ? DEFENSE_ARMY : ATTACK_ARMY;
    const targetArmyIter = Object.entries(targetArmy).filter(([_, unitProportion]) => unitProportion > 0) as [UnitId, number][];
    for (const [unit, unitProportion] of targetArmyIter) {
      const populationTarget = Math.floor(armyPopulation * unitProportion);
      if (populationTarget <= 0) {
        continue;
      }

      const hetmanPlaceholder = Number(isMax) * UNIT_POPULATION["noble"] * 3;
      const usedPopulation = ctx.getUnitPopulation(village.id, unit) + hetmanPlaceholder;
      const populationToTrain = populationTarget - usedPopulation;
      const unitPopulation = UNIT_POPULATION[unit];
      if (populationToTrain < unitPopulation) {
        continue;
      }

      const toTrainCount = Math.floor(populationToTrain / unitPopulation);
      if (toTrainCount <= 0) {
        continue;
      }

      const unitCost = ctx.getUnitCost(unit);
      const maxStorage = ctx.getMaxStorage(village.id);
      const resourcesToSpend = subObject(village.resources, maxStorage * ARMY_SPEND_PROPORTION);
      const affordCount = Math.min(...Object.values(divObject(resourcesToSpend, unitCost)));
      const count = Math.min(0, toTrainCount, Math.floor(affordCount));
      if (count <= 0) {
        continue;
      }

      return Result.ok(new RecruitIntent({ villageId, unit, count }));
    }
  }

  return Result.err(new AgentError("NoAction", { data: "No units to train." }));
}

function getCoinHetmanAction(ctx: AgentContext): Result<Intent, AgentError> {
  const enoughCoins = ctx.player.player.coins >= ctx.getHetmanCoinCost();
  const purchaseCost = enoughCoins ? HETMAN_COST : COIN_COST;

  for (const village of Object.values(ctx.player.villages)) {
    if (village.buildings.academy < 1) {
      continue;
    }

    const effectiveResourcesResult = ctx.getEffectiveResources(village.id);
    if (effectiveResourcesResult.is_err) continue;

    const effectiveResources = subObject(effectiveResourcesResult.ok, purchaseCost);

    const maxStorage = ctx.getMaxStorage(village.id);
    const proportion = divObject(effectiveResources, maxStorage);
    const enough = gtObject(proportion, COIN_HETMAN_PROPORTION);

    if (enough.wood && enough.clay && enough.iron) {
      if (purchaseCost === HETMAN_COST && ctx.getFreePopulation(village.id) < 100) {
        return Result.ok(new RecruitIntent({ villageId: village.id, unit: "noble", count: 1 }));
      } else {
        return Result.ok(new MintIntent({ villageId: village.id }));
      }
    }
  }

  return Result.err(new AgentError("NoAction"));
}

function getConquerAction(ctx: AgentContext) {
  ctx.getNextConquestCandidate({})
}
