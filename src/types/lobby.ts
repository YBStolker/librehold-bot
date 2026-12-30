import type {
  BotStance,
  Buildings,
  Difficulty,
  PlayerId,
  UnitCounts,
  WorldConfig,
} from "./common.js";
import type {
  CommandView,
  InstantView,
  PublicPlayer,
} from "./game.js";
import type { GameRef } from "./public.js";
import type { PlayerRow } from "./ranking.js";

// ---- lobby ----

export interface WorldCard {
  id: number;
  name: string;
  gameNumber?: number;
  humans: number;
  bots: number;
  paused: boolean;
  settings: WorldConfig;
}

export interface LobbyView {
  /** Long worlds the account plays in. */
  mine: WorldCard[];
  /** Open long worlds the account could join. */
  open: WorldCard[];
  /** Unended player worlds the account plays in. */
  playing: WorldCard[];
  /** The account's player world, or null when it hosts none. */
  hosted: HostedCard | null;
  /** What the account's host form may offer. */
  host: HostLimits;
  /** The account's ended player worlds. */
  pastHosted: GameRef[];
}

/** What a host chooses when creating a player world; omitted fields take their defaults. */
export interface HostForm {
  name: string;
  durationMin?: number;
  seats?: number;
  bots?: number;
  worldSpeed?: number;
  unitSpeed?: number;
  startVillage?: "grown" | "fresh";
  barbarians?: "few" | "normal" | "many";
  difficulty?: Difficulty;
  botStance?: BotStance;
  fieldBattles?: boolean;
  buildPlans?: boolean;
  autoFarm?: boolean;
  sightRadius?: number;
  protectionMin?: number;
  /** 0 turns domination victory off. */
  dominationPct?: number;
  /** 0 allows joining only before the start. */
  lateJoinMin?: number;
  registeredOnly?: boolean;
}

export interface HostLimits {
  canHost: boolean;
  maxSeats: number;
  maxBots: number;
  full: boolean;
}

export interface HostSettings {
  maxSeats: number;
  maxBots: number;
}

export interface HostedPlayer {
  id: PlayerId;
  name: string;
  isGuest: boolean;
}

export type HostedStatus = "waiting" | "running" | "paused" | "ended";

/** The host's view of their player world. */
export interface HostedCard {
  worldId: number;
  name: string;
  status: HostedStatus;
  humans: number;
  seats: number;
  bots: number;
  inviteCode: string;
  /** Present once the world ended. */
  resultsCode?: string;
  registeredOnly: boolean;
  /** Wall ms, while paused by the host. */
  pauseEndsAt?: number;
  /** What is left of the 30-minute pause budget. */
  pauseLeftMs: number;
  /** Active humans. */
  players: HostedPlayer[];
  settings: WorldConfig;
}

export type HostAction = "start" | "pause" | "resume" | "end" | "kick" | "invite";

/** What an invite link shows anyone who has it. */
export interface InviteInfo {
  name: string;
  host: string;
  status: "waiting" | "running" | "ended";
  humans: number;
  seats: number;
  open: boolean;
  reason?: "worldFull" | "joinClosed" | "worldEnded";
  registeredOnly: boolean;
}

/** Where an invite takes the account: the world to play in, or the host's watch view. */
export interface JoinResult {
  worldId: number;
  watch?: boolean;
}

// ---- instant games ----

/** Where Play sends the player: a world to open, or how long until a seat frees up. */
export interface PlayResult {
  worldId?: number;
  waitMs?: number;
}

/** A running instant game in the list a player picks from; `endsAt` is wall ms. */
export interface InstantGame {
  id: number;
  gameNumber: number;
  /** Wall ms. */
  endsAt: number;
  humans: number;
  seats: number;
  /** Empty while nobody has points. */
  leader: string;
  leaderPoints: number;
  mine: boolean;
}

export interface InstantList {
  /** The account's own game first, then the newest. */
  games: InstantGame[];
  canStart: boolean;
  /** Set when nothing has a free seat and no game can be started. */
  waitMs?: number;
}

export type Quadrant = "random" | "nw" | "ne" | "sw" | "se";

// ---- host's watch view ----

/** A village on the host's map: stored or still generated. `ownerId` is null for barbarians. */
export interface WatchVillage {
  id: string;
  x: number;
  y: number;
  ownerId: PlayerId | null;
  points: number;
}

/** One village in full for the host, settled to now. */
export interface WatchedVillage {
  id: string;
  name: string;
  x: number;
  y: number;
  ownerId: PlayerId | null;
  ownerName?: string;
  ownerIsBot?: boolean;
  points: number;
  buildings: Buildings;
  unitsHome: UnitCounts;
}

/** The whole player world as its host watches it: every village and every moving army with its units. */
export interface SpectatorState {
  worldId: number;
  worldName: string;
  now: number;
  serverTime: number;
  paused: boolean;
  config: WorldConfig;
  hosted: HostedCard | null;
  instant?: InstantView;
  players: Record<PlayerId, PublicPlayer>;
  villages: WatchVillage[];
  commands: CommandView[];
  ranking: PlayerRow[];
}
