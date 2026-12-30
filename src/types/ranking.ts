import type { PlayerId } from "./common.js";
import type { PointsHistory, PublicPlayer } from "./game.js";

export type RankingTab = "points" | "villages" | "od" | "daily" | "conquests";

export interface PlayerRow {
  id: PlayerId;
  name: string;
  color: string;
  points: number;
  villages: number;
  att: number;
  def: number;
  sup: number;
  quit: boolean;
  isBot: boolean;
}

export interface DailyRow {
  id: PlayerId;
  name: string;
  att: number;
  def: number;
  loot: number;
  farm: number;
  isBot: boolean;
}

export interface ConquestRow {
  /**
   * Wall ms in public rankings (`/public/worlds/{wid}/ranking`) and world time in the member ranking
   * (`/worlds/{wid}/ranking`).
   */
  t: number;
  x: number;
  y: number;
  toId: PlayerId;
  to: string;
  fromId: PlayerId | null;
  from: string | null;
  toIsBot: boolean;
  fromIsBot: boolean;
}

/** Rows returned by each ranking tab. */
export interface RankingByTab {
  points: PlayerRow[];
  villages: PlayerRow[];
  od: PlayerRow[];
  daily: DailyRow[];
  conquests: ConquestRow[];
}

export interface ProfileVillage {
  id: string;
  name: string;
  x: number;
  y: number;
  points: number;
}

/** An in-world player profile. */
export interface Profile {
  player: PublicPlayer;
  villages: ProfileVillage[];
  history: PointsHistory;
}
