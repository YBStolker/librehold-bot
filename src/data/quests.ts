import type { Resources } from "../types/common.js";

// Quest requirements, rewards and ids mirrored from the server's balance data. Conditions and
// progress bars are server-side; PlayerState carries only quest ids and status.

export interface QuestReward {
  resources?: Resources;
  /** +1 build queue slot (up to the WORLD_LIMITS cap). */
  buildQueueSlot?: boolean;
  /** Unlocks auto-farm. */
  autoFarm?: boolean;
}

export interface QuestDef {
  id: string;
  /** Quests that must be completed before this one becomes active. */
  requires: string[];
  reward: QuestReward;
}

export const QUESTS: readonly QuestDef[] = [
  { id: "wood1", requires: [], reward: { resources: { wood: 60, clay: 40, iron: 20 } } },
  { id: "clay1", requires: ["wood1"], reward: { resources: { wood: 40, clay: 60, iron: 20 } } },
  { id: "iron1", requires: ["clay1"], reward: { resources: { wood: 40, clay: 40, iron: 60 } } },
  { id: "main3", requires: ["iron1"], reward: { resources: { wood: 100, clay: 100, iron: 50 } } },
  { id: "storage3", requires: ["main3"], reward: { resources: { wood: 150, clay: 150, iron: 100 } } },
  { id: "wood5", requires: ["storage3"], reward: { resources: { wood: 200, clay: 0, iron: 0 } } },
  { id: "clay5", requires: ["wood5"], reward: { resources: { wood: 0, clay: 200, iron: 0 } } },
  { id: "iron5", requires: ["clay5"], reward: { resources: { wood: 0, clay: 0, iron: 200 } } },
  { id: "farm5", requires: ["iron5"], reward: { resources: { wood: 100, clay: 100, iron: 100 } } },
  { id: "barracks1", requires: ["farm5"], reward: { resources: { wood: 50, clay: 50, iron: 50 } } },
  { id: "spear10", requires: ["barracks1"], reward: { resources: { wood: 100, clay: 100, iron: 100 } } },
  { id: "hide3", requires: ["farm5"], reward: { resources: { wood: 150, clay: 150, iron: 150 } } },
  { id: "smithy1", requires: ["barracks1"], reward: { resources: { wood: 100, clay: 100, iron: 200 } } },
  { id: "research_sword", requires: ["smithy1"], reward: { resources: { wood: 200, clay: 200, iron: 200 } } },
  { id: "wall1", requires: ["hide3"], reward: { resources: { wood: 100, clay: 100, iron: 100 } } },
  { id: "first_attack", requires: ["spear10"], reward: { resources: { wood: 100, clay: 100, iron: 100 } } },
  { id: "first_battle", requires: ["first_attack"], reward: { resources: { wood: 500, clay: 500, iron: 500 } } },
  {
    id: "loot5000",
    requires: ["first_battle"],
    reward: { autoFarm: true, resources: { wood: 300, clay: 300, iron: 300 } },
  },
  { id: "template_a", requires: ["first_battle"], reward: { resources: { wood: 200, clay: 200, iron: 200 } } },
  { id: "main10", requires: ["farm5"], reward: { resources: { wood: 500, clay: 500, iron: 500 } } },
  { id: "stable1", requires: ["main10"], reward: { resources: { wood: 300, clay: 300, iron: 300 } } },
  { id: "scout", requires: ["stable1"], reward: { resources: { wood: 200, clay: 200, iron: 100 } } },
  { id: "light_cav10", requires: ["stable1"], reward: { resources: { wood: 500, clay: 500, iron: 500 } } },
  { id: "market1", requires: ["main10"], reward: { resources: { wood: 300, clay: 300, iron: 300 } } },
  { id: "trade", requires: ["market1"], reward: { resources: { wood: 400, clay: 400, iron: 400 } } },
  { id: "resources10", requires: ["main10"], reward: { resources: { wood: 1000, clay: 1000, iron: 1000 } } },
  { id: "points1000", requires: ["main10"], reward: { resources: { wood: 1000, clay: 1000, iron: 1000 } } },
  { id: "workshop1", requires: ["resources10"], reward: { resources: { wood: 500, clay: 500, iron: 500 } } },
  { id: "rams5", requires: ["workshop1"], reward: { resources: { wood: 600, clay: 600, iron: 600 } } },
  { id: "wall10", requires: ["rams5"], reward: { resources: { wood: 800, clay: 800, iron: 800 } } },
  { id: "loot100k", requires: ["loot5000"], reward: { resources: { wood: 2000, clay: 2000, iron: 2000 } } },
  { id: "main20", requires: ["points1000"], reward: { resources: { wood: 3000, clay: 3000, iron: 3000 } } },
  { id: "smithy20", requires: ["main20"], reward: { resources: { wood: 3000, clay: 3000, iron: 3000 } } },
  { id: "academy1", requires: ["smithy20"], reward: { resources: { wood: 5000, clay: 5000, iron: 5000 } } },
  { id: "coin", requires: ["academy1"], reward: { resources: { wood: 3000, clay: 3000, iron: 3000 } } },
  { id: "noble", requires: ["coin"], reward: { resources: { wood: 5000, clay: 5000, iron: 5000 } } },
  { id: "conquest1", requires: ["noble"], reward: { buildQueueSlot: true } },
  { id: "villages3", requires: ["conquest1"], reward: { resources: { wood: 10000, clay: 10000, iron: 10000 } } },
  { id: "villages5", requires: ["villages3"], reward: { buildQueueSlot: true } },
  { id: "points10000", requires: ["main20"], reward: { resources: { wood: 10000, clay: 10000, iron: 10000 } } },
  { id: "kills10000", requires: ["loot100k"], reward: { resources: { wood: 10000, clay: 10000, iron: 10000 } } },
  { id: "villages10", requires: ["villages5"], reward: { buildQueueSlot: true } },
];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(
  QUESTS.map((quest) => [quest.id, quest] as const),
);
