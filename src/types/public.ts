import type {
  BarbarianDensity,
  BattleLossMode,
  BotArrival,
  BotStance,
  Difficulty,
  LastVillage,
  PlayerId,
  Resources,
  SideModifiers,
  WorldKind,
} from "./common.js";
import type { ConquestRow, Profile } from "./ranking.js";

// ---- public stats and live strip ----

export interface StatTotals {
  games: number;
  players: number;
  conquests: number;
  unitsKilled: number;
}

export interface OpenGame {
  seats: number;
  /** How long until the open instant game stops taking players. */
  closesInMs: number;
}

export interface PublicStats {
  visible: boolean;
  allTime: StatTotals;
  last24h: StatTotals;
  open?: OpenGame;
}

/** A public conquest as the site shows it. */
export interface PublicEventView {
  /** Wall ms. */
  at: number;
  kind: "conquest";
  worldId: number;
  worldName: string;
  gameNumber?: number;
  instant: boolean;
  attacker: string;
  defender: string;
  attackerBot: boolean;
  defenderBot: boolean;
  x: number;
  y: number;
}

export interface LiveStrip {
  games: number;
  humans: number;
  bots: number;
  openSeats: number;
  /** Wall ms of the newest battle; null when there was none. */
  lastBattleAt: number | null;
  events: PublicEventView[];
}

// ---- public worlds ----

export interface PublicWorldCard {
  id: number;
  name: string;
  /** Instant worlds only. */
  gameNumber?: number;
  instant: boolean;
  status: "open" | "closed";
  paused: boolean;
  /** Wall ms. */
  startedAt: number;
  /** Instant worlds only, wall ms. */
  endsAt?: number;
  /** Long worlds only, from 1. */
  day?: number;
  humans: number;
  bots: number;
  speed: number;
  /** Instant worlds only, while it takes players. */
  openSeats?: number;
}

export interface FinishedGameCard {
  worldId: number;
  name: string;
  gameNumber?: number;
  endedAt: number;
}

export interface PublicWorldList {
  /** Running instant games, newest first. */
  running: PublicWorldCard[];
  /** Every long world: open first, then by id. */
  long: PublicWorldCard[];
  /** The latest finished games. */
  finished: FinishedGameCard[];
}

export interface PublicSettings {
  worldSpeed: number;
  unitSpeed: number;
  mapSize: number;
  beginnerProtectionDays: number;
  lastVillage: LastVillage;
  fieldBattles: boolean;
  buildPlans: boolean;
  autoFarm: boolean;
  durationMin?: number;
  barbarianDensity: BarbarianDensity;
  battleLosses: BattleLossMode;
  botCount: number;
  botArrival: BotArrival;
  rampUpDays?: number;
  difficulty: Difficulty;
  botStance: BotStance;
  humanModifiers: SideModifiers;
  botModifiers: SideModifiers;
  sightRadius: number;
  noSight?: boolean;

  // Instant worlds only.
  noCoins?: boolean;
  nobleCost?: Resources;
  ownedNobleDropMin?: number;
  ownedNobleDropMax?: number;
  academyExtraNobles?: number;
  humanSeats?: number;
  dominationShare?: number;
}

export interface PublicWorld extends PublicWorldCard {
  ended: boolean;
  settings: PublicSettings;
  /** The latest large battles. */
  events: PublicEventView[];
}

export interface PublicMapPlayer {
  name: string;
  color: string;
  isBot: boolean;
}

export interface PublicMap {
  size: number;
  players: PublicMapPlayer[];
  /** Villages as [x, y, index into players], or -1 for barbarians. */
  villages: [number, number, number][];
}

/** A player's public page in one world. */
export interface PublicWorldPlayer extends Profile {
  /** Present for a human with an account. */
  username?: string;
  /** Rank by points among joined players, 1-based. */
  rank: number;
  /** This player's conquests, newest first; `t` is wall ms. */
  conquests: ConquestRow[];
}

// ---- archives and profiles ----

export interface ArchiveSummary {
  endReason: "time" | "domination" | "host" | "abandoned";
  winnerId: PlayerId;
  humans: number;
  /** Of the humans, those still guests when the world ended. */
  guests: number;
  bots: number;
  conquestsHumans: number;
  conquestsBots: number;
  attacksSent: number;
  humanUnitsKilled: number;
  humanUnitsLost: number;
  largestBattleUnits: number;
}

/** A line of a finished game's leaderboard; a former player has an empty name. */
export interface LeaderRow {
  rank: number;
  playerId: PlayerId;
  name: string;
  isBot: boolean;
  /** Stripped from public responses. */
  accountId?: number;
  points: number;
  villages: number;
  conquered: number;
  killed: number;
}

/** A finished (or still running) short game as its results page shows it. */
export interface ArchivedGame {
  worldId: number;
  name: string;
  gameNumber?: number;
  kind?: WorldKind;
  hostName?: string;
  /** Wall ms. */
  startedAt: number;
  endedAt: number;
  winnerName: string;
  winnerIsBot: boolean;
  /** A live instant game with no winner yet. */
  running?: boolean;
  /** Wall ms, while running. */
  endsAt?: number;
  summary: ArchiveSummary;
  rows: LeaderRow[];
}

/** One archived game of an account, for its profile. */
export interface GameRef {
  worldId: number;
  name: string;
  gameNumber?: number;
  kind?: WorldKind;
  /** A player world's results code. */
  code?: string;
  endedAt: number;
  rank: number;
  players: number;
  points: number;
  conquered: number;
  killed: number;
}

export interface Tally {
  games: number;
  wins: number;
  conquered: number;
  killed: number;
}

export interface PublicProfile {
  username: string;
  isGuest: boolean;
  tally: Tally;
  games: GameRef[];
}

// ---- game timeline ----

export interface TimelineOwner {
  playerId: PlayerId;
  color: string;
  bot?: boolean;
}

/**
 * A finished game's timeline as the browser replays it. Events are arrays:
 * `[t, 0, x, y, owner]` a village appears, `[t, 1, x, y, owner]` an owner change,
 * `[t, 2, fromX, fromY, x, y, attacker, defender, sizeClass]` a battle.
 * Owner 0 is barbarians; otherwise it is 1-based into `owners`.
 */
export interface TimelineFile {
  v: 1;
  mapSize: number;
  /** World ms of the end. */
  endAt: number;
  owners: TimelineOwner[];
  /** Generated barbarian villages at world time 0. */
  barbarians: [number, number][];
  events: number[][];
}
