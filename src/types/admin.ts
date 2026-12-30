import type { Account } from "./account.js";
import type { WorldConfig } from "./common.js";

export interface AdminAccount extends Account {
  /** RFC 3339 timestamp. */
  createdAt: string;
}

/** When (wall ms) and why a world's game ended. */
export interface AdminWorldEnd {
  at: number;
  reason: "time" | "domination" | "host" | "abandoned";
}

export interface AdminWorld {
  id: number;
  name: string;
  status: "open" | "closed";
  humans: number;
  bots: number;
  paused: boolean;
  startedAt: number;
  settings: WorldConfig;
  /** Set once the world's game is over. */
  ended?: AdminWorldEnd;
}

/** The settings an admin may change in a running world. */
export type WorldSettingsPatch = Partial<
  Pick<
    WorldConfig,
    | "worldSpeed"
    | "unitSpeed"
    | "humanModifiers"
    | "botModifiers"
    | "battleLosses"
    | "beginnerProtectionDays"
    | "lastVillage"
    | "difficulty"
    | "botStance"
    | "noFieldBattles"
    | "noBuildPlans"
    | "noAutoFarm"
  >
>;

export interface CreateWorldInput {
  name: string;
  /** Settings left out keep the server defaults. */
  settings?: Partial<WorldConfig>;
}

export interface UpdateWorldInput {
  settings?: WorldSettingsPatch;
  status?: "open" | "closed";
}
