import type {
  BuildTemplate,
  BuildingId,
  Buildings,
  FarmFilters,
  PlayerId,
  Resource,
  Resources,
  UnitCounts,
  Units,
  UnitId,
  VillageBonus,
  WorldConfig,
} from "./common.js";

export interface BuildJob {
  id: string;
  building: BuildingId;
  /** Level after completion (for a demolition: current - 1). */
  targetLevel: number;
  kind: "build" | "demolish";
  startedAt: number;
  completesAt: number;
}

export interface RecruitJob {
  id: string;
  unit: UnitId;
  total: number;
  done: number;
  perUnitMs: number;
  startedAt: number;
  completesAt: number;
}

export interface ResearchJob {
  id: string;
  unit: UnitId;
  targetLevel: number;
  startedAt: number;
  completesAt: number;
}

export interface RecruitQueues {
  barracks: RecruitJob[];
  stable: RecruitJob[];
  workshop: RecruitJob[];
  academy: RecruitJob[];
  statue: RecruitJob[];
}

/** One village as its owner sees it in PlayerState. */
export interface Village {
  id: string;
  x: number;
  y: number;
  name: string;
  /** null for a barbarian village. */
  ownerId: PlayerId | null;
  points: number;
  resources: Resources;
  resourcesUpdatedAt: number;
  buildings: Buildings;
  units: Units;
  /** Troops stationed here, keyed by the home village id. */
  supportFrom: Record<string, UnitCounts>;
  loyalty: number;
  loyaltyUpdatedAt: number;
  buildQueue: BuildJob[];
  recruitQueues: RecruitQueues;
  researchQueue: ResearchJob[];
  /** Research level per unit (0 = locked, 1..3). */
  research: Units;
  bonus?: VillageBonus;
  buildPlan?: BuildingId[];
  conqueredAt?: number;
}

export type CommandType = "attack" | "support" | "return" | "trade" | "intercept";

/** A place on the map between tiles, in tile units. */
export interface FieldPoint {
  x: number;
  y: number;
}

/** A command's route as it was when an interception was sent at it. */
export interface Leg {
  originId: string;
  targetId: string;
  departedAt: number;
  arrivesAt: number;
}

export interface InterceptOrder {
  commandId: string;
  scout?: boolean;
  leg: Leg;
}

/** A moving army or trade as the server keeps it. */
export interface Command {
  id: string;
  type: CommandType;
  originId: string;
  targetId: string;
  units: UnitCounts;
  haul?: Resources;
  catapultTarget?: BuildingId;
  /** Trade: number of merchants on the way. */
  merchants?: number;
  /** Trade: merchants heading home empty. */
  returning?: boolean;
  departedAt: number;
  arrivesAt: number;
  /** Where an intercept marches to, or where a return with no origin village starts. */
  point?: FieldPoint;
  intercept?: InterceptOrder;
  /** Intercepts on their way to this army. */
  threats?: string[];
  /** The army survived a field battle; its owner may turn it back. */
  fieldHit?: boolean;
  /** The auto-farm sent the army; only its owner sees this. */
  autoFarm?: boolean;
  /** A raid the farm assistant sent, or its way home; only its owner sees this. */
  farm?: boolean;
  /** The army's owner when it was cut loose from its village. */
  ownerId?: PlayerId;
}

/**
 * A command as one player sees it. For someone else's command only its origin, target, type and times are
 * present (plus the load of a trade and `cutLoose`/`ownerId` once cut loose); `units` and the other owner-only
 * fields are omitted. `research` is never serialized in any view.
 */
export interface CommandView {
  id: string;
  type: CommandType;
  originId: string;
  targetId: string;
  units?: UnitCounts;
  haul?: Resources;
  catapultTarget?: BuildingId;
  merchants?: number;
  returning?: boolean;
  departedAt: number;
  arrivesAt: number;
  point?: FieldPoint;
  intercept?: InterceptOrder;
  threats?: string[];
  fieldHit?: boolean;
  autoFarm?: boolean;
  farm?: boolean;
  cutLoose?: boolean;
  ownerId?: PlayerId;
}

// ---- reports ----

export type ReportType =
  | "attack"
  | "support"
  | "scout"
  | "conquest"
  | "field"
  | "fieldScout";

export interface ReportSide {
  units: UnitCounts;
  losses: UnitCounts;
}

export interface ScoutIntel {
  resources: Resources;
  buildings: Buildings;
  units: UnitCounts;
  loyalty: number;
}

export interface ReportVillage {
  id: string;
  /** Empty means the default village name. */
  name: string;
  x: number;
  y: number;
  ownerId?: PlayerId;
  ownerName?: string;
  ownerIsBot?: boolean;
}

export interface BuildingDamage {
  building: BuildingId;
  from: number;
  to: number;
}

export interface FieldReport {
  x: number;
  y: number;
  targetType: string;
  missed?: boolean;
  targetCommandId: string;
}

export interface Report {
  id: string;
  /** World time. */
  time: number;
  type: ReportType;
  originId: string;
  targetId: string;
  /** The villages as they were at the time of the report. */
  origin: ReportVillage;
  target: ReportVillage;
  attacker: ReportSide;
  defender: ReportSide;
  /** Result of a successful scouting. */
  scout?: ScoutIntel;
  luck: number;
  morale: number;
  wallBefore: number;
  wallAfter: number;
  buildingDamage?: BuildingDamage;
  haul?: Resources;
  haulCapacity?: number;
  /** A cut-loose army won but took nothing: it had no home to carry it to. */
  noHome?: boolean;
  loyaltyBefore?: number;
  loyaltyAfter?: number;
  conquered?: boolean;
  outcome: "attackerWon" | "defenderWon";
  read: boolean;
  autoFarm?: boolean;
  field?: FieldReport;
}

// ---- players ----

export type PlayerStatus = "pending" | "active" | "quit" | "eliminated";

export interface ODCounts {
  att: number;
  def: number;
  sup: number;
}

export interface DailyCounts {
  day: number;
  att: number;
  def: number;
  sup: number;
  loot: number;
  farm: number;
}

export interface PointsHistory {
  hourly: number[];
  daily: number[];
}

/** A world player, human or bot, as the world stores them. */
export interface Player {
  id: PlayerId;
  name: string;
  isHuman: boolean;
  color: string;
  villageIds: string[];
  /** Hetman coins (global per player). */
  coins: number;
  noblesTrained: number;
  buildQueueSlots: number;
  /** End of beginner protection (world time). */
  protectedUntil: number;
  joinAt: number;
  status: PlayerStatus;
  points: number;
  quitAt?: number;
  history: PointsHistory;
  od?: ODCounts;
  daily?: DailyCounts[];
  /** A human's stable player key in action logs. */
  key?: string;
  isGuest?: boolean;
}

/**
 * The player's own record in PlayerState: the server's Player without `isHuman` (the state view never carries
 * that flag).
 */
export type OwnPlayer = Omit<Player, "isHuman">;

/** What everyone may know of a player. */
export interface PublicPlayer {
  id: PlayerId;
  name: string;
  color: string;
  status: PlayerStatus;
  points: number;
  villageIds: string[];
  isBot: boolean;
}

// ---- human-only state ----

export interface QuestState {
  completed: string[];
  active: string[];
  claimed: string[];
  /** Each active quest's bar value (0..1); quests without a bar are absent. */
  progress?: Record<string, number>;
}

export const FARM_TEMPLATE_KEYS = ["A", "B", "C", "D"] as const;
export type FarmTemplateKey = (typeof FARM_TEMPLATE_KEYS)[number];

export interface FarmTemplate {
  units: UnitCounts;
}

export interface FarmAssistantState {
  templates: Record<FarmTemplateKey, FarmTemplate>;
  autoFarmUnlocked: boolean;
  autoFarmEnabled: boolean;
  autoFarmVillages: string[];
  filters: FarmFilters;
  /** The player keeps their farm raids off their map. */
  hideOnMap?: boolean;
}

export interface TraderOffer {
  give: Resource;
  giveAmount: number;
  get: Resource;
  getAmount: number;
}

export interface TraderState {
  offerIndex: number;
  offer: TraderOffer;
  expiresAt: number;
  accepted: boolean;
}

export interface VillageGroup {
  id: string;
  name: string;
  villageIds: string[];
}

export interface DayCount {
  day: number;
  count: number;
}

export interface DayTotal {
  day: number;
  total: number;
}

export interface PlayerStats {
  attacksSent: number;
  attacksToday: DayCount;
  lootedToday: DayTotal;
  resourcesLooted: Resources;
  unitsKilled: number;
  unitsLost: number;
  villagesConquered: number;
  /** Points samples over time as [world time, points]. */
  pointsHistory: [number, number][];
  battlesWon: number;
  scoutsSent: number;
  supportsSent: number;
  tradesSent: number;
  coinsMinted: number;
  researchCompleted: number;
  attacksRepelled: number;
}

export interface HumanState {
  stats: PlayerStats;
  quests: QuestState;
  farmAssistant: FarmAssistantState;
  trader: TraderState;
  villageGroups: VillageGroup[];
  buildTemplates: BuildTemplate[];
  aggressorUntil: number;
}

// ---- per-player knowledge and planning ----

export interface Scouted {
  at: number;
  resources: Resources;
  buildings: Buildings;
}

export interface VillageIntel {
  at: number;
  units: UnitCounts;
  wall: number;
  loyalty: number;
  lastHaul?: Resources;
  lastHaulCapacity?: number;
  lastLosses?: number;
  lastOutcome?: "attackerWon" | "defenderWon";
  /** The last successful scouting. */
  scouted?: Scouted;
}

export interface FarmTargetFlags {
  hasWall: boolean;
  scoutedAt?: number;
}

/** One player's knowledge of one village, keyed by village id in PlayerState.intel. */
export interface Intel {
  intel?: VillageIntel;
  farmTargetFlags?: FarmTargetFlags;
  lastFarmedAt?: number;
}

export interface ScheduledSend {
  id: string;
  ownerId: PlayerId;
  originId: string;
  x: number;
  y: number;
  units: UnitCounts;
  type: "attack" | "support";
  catapultTarget?: BuildingId;
  mode: "sendAt" | "arriveAt";
  at: number;
  sendAt: number;
  cancelAt?: number;
}

export interface NewsItem {
  id: string;
  time: number;
  kind: "world";
  /** Catalogue key and the values its text needs. */
  key: string;
  params?: Record<string, unknown>;
  /** Worth an in-game notification (toast + sound). */
  alert?: boolean;
  villageId?: string;
}

/** A news item in a player's feed; `for` marks a private item meant for that player only. */
export type NewsEntry = NewsItem & { for?: PlayerId };

// ---- farm assistant ----

export type FarmTargetStatus =
  | "untouched"
  | "full"
  | "partial"
  | "losses"
  | "inbound";

export interface FarmTarget {
  id: string;
  x: number;
  y: number;
  distance: number;
  points: number;
  lastAttackAt: number | null;
  lastHaul: number | null;
  lastHaulCapacity: number | null;
  lastLosses: number | null;
  wall: number | null;
  /** Last garrison seen; null = unknown. */
  defenders: number | null;
  inbound: boolean;
  status: FarmTargetStatus;
  estimatedLoot: number;
}

export type FarmHiddenReason = "inbound" | "losses" | "wall" | "recent";

export interface FarmTargetList {
  targets: FarmTarget[];
  /** How many targets each filter hid. */
  hidden: Partial<Record<FarmHiddenReason, number>>;
}

// ---- world views ----

export interface EndedView {
  reason: "time" | "domination" | "host" | "abandoned";
  /** What the results page is reached by: the world id, or a player world's results code. */
  resultsRef: string;
  at: number;
  winnerId: PlayerId;
  winnerName: string;
  winnerIsBot: boolean;
}

/** A short world's clock and (once over) its result, in world time. */
export interface InstantView {
  endsAt: number;
  joinUntil: number;
  ended?: EndedView;
}

/** A player world's host and waiting room as its players see them. */
export interface HostedView {
  hostName: string;
  waiting: boolean;
  humans: number;
  seats: number;
  pausedByHost: boolean;
  /** Wall ms, while paused by the host. */
  resumesAt?: number;
}

/** Everything one player may see of a world. */
export interface PlayerState {
  me: PlayerId;
  worldId: number;
  worldName: string;
  gameNumber?: number;
  /** World time in ms. */
  now: number;
  /** Wall clock ms at the moment of this response. */
  serverTime: number;
  /** Local wall ms (with zone offset) corresponding to world time 0. */
  clockOriginLocalMs: number;
  paused: boolean;
  config: WorldConfig;
  villages: Record<string, Village>;
  player: OwnPlayer;
  players: Record<PlayerId, PublicPlayer>;
  commands: CommandView[];
  intel: Record<string, Intel>;
  scheduled: ScheduledSend[];
  human: HumanState;
  unreadReports: number;
  instant?: InstantView;
  hosted?: HostedView;
  /** By own village: its units stationed as support in other players' villages. */
  supportAbroad?: Record<string, UnitCounts>;
}

/** A village tile in a map region response. */
export interface MapTile {
  x: number;
  y: number;
  id: string;
  name: string;
  /** null for a barbarian village. */
  ownerId: PlayerId | null;
  ownerIsBot?: boolean;
  points: number;
  bonus?: VillageBonus;
}
