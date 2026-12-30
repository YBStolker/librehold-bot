import { OrderIntent, type Intent } from "../intents/base.js";
import { MarkAllReportsReadIntent } from "../intents/orders.js";
import type { MapRegion, ReportQuery } from "../api/worlds.js";
import { QUEST_BY_ID, type QuestDef } from "../data/quests.js";
import { createClient, type LibreholdClient } from "../client.js";
import type { FetchLike, RequestOptions } from "../http.js";
import type { Account } from "../types/account.js";
import type { BuildingId, PlayerId, Resources, UnitId } from "../types/common.js";
import type { FarmTargetList, MapTile, NewsEntry, PlayerState, Report, Village } from "../types/game.js";
import type { AllReportsOrderInput } from "../types/orders.js";
import type { Profile, RankingByTab, RankingTab } from "../types/ranking.js";
import {
  buildingCost,
  buildingMaxLevel,
  buildingPopulation,
  buildingRequirements,
  researchRequirements,
  unitCost,
  villageCurrentPopulation,
  villageFreeMerchants,
  villageMaxPopulation,
  villageMaxStorage,
  villageResearchCost,
  villageStats,
  villageUnitPopulation,
  type BuildingRequirement,
  type VillageStats,
} from "./village_stats.js";
import { Result } from "../util/result.js";

type AgentContextErrorId =
  | "NoSuchVillage"
  | "BuildingAtMaxLevel"
  | "StorageCapacityTooLow"
  | "NotEnoughResources"
  | "NotEnoughPopulation"
  | "BuildQueueFull"
  | "ResearchRequirementsNotMet";

export class AgentContextError extends Error {
  id: AgentContextErrorId;
  data?: any;
  inner?: Error;

  constructor(id: AgentContextErrorId, options?: { message?: string; data?: any; inner?: Error }) {
    super(options?.message);
    this.id = id;
    this.data = options?.data;
    this.inner = options?.inner;
  }
}

/** Responses fetched through AgentContext are cached for one minute by default. */
export const DEFAULT_CACHE_TTL_MS = 60 * 1000;

export interface AgentContextOptions {
  /** Server origin for this context's client; ignored when `client` is supplied. */
  baseUrl?: string;
  /** Reuse an existing client instead of creating one. Its token is set from this context. */
  client?: LibreholdClient;
  /** Fetch implementation used when the context creates its own client. */
  fetch?: FetchLike;
  /** The signed-in account, if main already has it (lets getAccount answer without a request). */
  account?: Account;
  /** Cache lifetime in ms; defaults to DEFAULT_CACHE_TTL_MS (1 minute). */
  cacheTtlMs?: number;
  /** Clock seam for tests; defaults to Date.now. */
  now?: () => number;
  /** Scratch space for getAction; persists across ticks. */
  memory?: any;
}

export interface CacheOptions {
  /** Override this call's cache lifetime. */
  ttlMs?: number;
  /** Fetch a fresh value even when a cached one is still fresh. */
  force?: boolean;
}

interface CacheEntry<T> {
  hasValue: boolean;
  value: T | undefined;
  expiresAt: number;
  pending: Promise<T> | undefined;
}

const BARBARIAN_MAX_POINTS = 72;
const DEFAULT_CLOSE_RADIUS = 20;
const NOBLE_MAX_DISTANCE = 70;
const NOBLE_MIN_LOYALTY_DROP = 20;
const LOYALTY_REGEN_PER_HOUR = 1;
const MS_PER_HOUR = 3_600_000;

export type ConquestCandidateOwnerType = "any" | "barbarian" | "non-barbarian";

export interface ConquestCandidateOptions {
  /** Maximum distance from an owned village for a candidate to count as close; capped at noble reach. */
  closeRadius?: number;
  /** Which villages may be considered: only barbarians (default), only non-barbarians, or any. */
  ownerType?: ConquestCandidateOwnerType;
}

type ConquestDirection = "N" | "E" | "S" | "W";

const REPORT_MUTATING_ORDERS = new Set<string>(["mark-reports-read", "delete-report", "delete-read-reports"]);

const MARK_ALL_REPORTS_READ = "mark-all-reports-read";
const MAP_MUTATING_ORDERS = new Set<string>(["rename-village"]);

function isUnreadReport(report: Report): boolean {
  return !report.read && !report.autoFarm;
}

function isPlayerState(value: unknown): value is PlayerState {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Partial<PlayerState>;
  return (
    typeof candidate.me === "string" &&
    typeof candidate.worldId === "number" &&
    typeof candidate.unreadReports === "number" &&
    candidate.villages !== null &&
    typeof candidate.villages === "object" &&
    candidate.players !== null &&
    typeof candidate.players === "object" &&
    candidate.human !== null &&
    typeof candidate.human === "object"
  );
}

/**
 * One login's player in one world.
 *
 * `player` is the latest PlayerState (updated after every executed intent). Everything else the player may
 * read about the world and does not already live in PlayerState is fetched on demand through cached
 * methods: reports (including unread reports loaded and marked read automatically), map regions, rankings,
 * profiles, news and farm targets. Concurrent or repeated calls for the same data share one real server
 * request.
 */
export class AgentContext {
  token: string;
  worldId: number;
  memory: any;
  readonly client: LibreholdClient;
  readonly account?: Account;
  readonly cacheTtlMs: number;

  private _player: PlayerState;
  private readonly now: () => number;
  /** Local wall ms (this.now) when `_player` was last refreshed/supplied by the server. */
  private playerCachedAt = 0;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private pendingUnread: Promise<void> = Promise.resolve();
  private unreadReportsCache: Report[] = [];
  private markAllReadPromise: Promise<void> | null = null;
  private stateRefresh: Promise<PlayerState> | null = null;

  constructor(token: string, worldId: number | string, player: PlayerState, options: AgentContextOptions = {}) {
    const numericWorldId = typeof worldId === "number" ? worldId : Number(worldId);
    if (!Number.isInteger(numericWorldId) || numericWorldId <= 0) {
      throw new Error(`Invalid world id: ${String(worldId)}`);
    }
    this.token = token;
    this.worldId = numericWorldId;
    this._player = player;
    this.memory = options.memory ?? {};
    this.account = options.account;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.now = options.now ?? (() => Date.now());
    if (options.client !== undefined) {
      this.client = options.client;
      this.client.setToken(token);
    } else {
      this.client = createClient({
        baseUrl: options.baseUrl,
        token,
        fetch: options.fetch,
      });
    }
    // Starts the automatic unread-report fetch + mark-all-read when PlayerState.unreadReports > 0.
    void this.updatePlayerState(player);
  }

  /**
   * The latest cached PlayerState. Reading it returns the current snapshot immediately; if the
   * state cache TTL has passed, a refresh is started in the background for later accesses.
   */
  get player(): PlayerState {
    this.refreshStateIfStale();
    return this._player;
  }

  /**
   * The unread reports fetched by the latest unreadReports trigger. They stay available after the
   * automatic mark-all-reports-read order so getAction can still inspect what came in.
   */
  get unreadReports(): readonly Report[] {
    this.refreshStateIfStale();
    return this.unreadReportsCache;
  }

  /** Waits for the automatic unread-report retrieval started at construction or after a state update. */
  async ready(): Promise<void> {
    await this.pendingUnread;
  }

  /** Changes the session token used by this context and its client. */
  setToken(token: string): void {
    this.token = token;
    this.client.setToken(token);
  }

  /**
   * Replaces the cached PlayerState with a fresh one. If it has unread reports, they are fetched
   * automatically (and cached), and then `mark-all-reports-read` is ordered so the server clears them;
   * otherwise the cached unread list is cleared.
   */
  updatePlayerState(state: PlayerState): Promise<void> {
    this._player = state;
    this.playerCachedAt = this.now();
    if (state.unreadReports > 0) {
      this.pendingUnread = this.autoHandleUnread().catch(() => undefined);
    } else {
      this.unreadReportsCache = [];
      this.pendingUnread = Promise.resolve();
    }
    return this.pendingUnread;
  }

  /**
   * Executes an intent with this context's client (token, session), then applies its response: a returned
   * PlayerState replaces `player`, and order intents invalidate the caches they make stale.
   */
  async execute<T>(intent: Intent<T>, options?: RequestOptions): Promise<T> {
    if (this.client.getToken() !== this.token) this.client.setToken(this.token);
    const result = await intent.execute(this, options);
    await this.applyIntentResult(intent, result);
    return result;
  }

  /** Applies an intent response when the caller executed the intent itself. */
  async applyIntentResult(intent: Intent<unknown>, result: unknown): Promise<void> {
    if (intent instanceof OrderIntent) {
      if (intent.name === MARK_ALL_REPORTS_READ) {
        const body = intent.body as AllReportsOrderInput;
        // The fetched inbox is still valid; only the read flags changed.
        this.markCachedReportsRead(body.skipAutoFarm === true);
      } else {
        this.invalidateForOrder(intent.name);
      }
    }
    if (isPlayerState(result)) await this.updatePlayerState(result);
  }

  /** Fetches the player's state from the server, updates the context and returns it. */
  refreshState(options?: RequestOptions): Promise<PlayerState> {
    if (this.stateRefresh !== null) return this.stateRefresh;
    const request = this.client.worlds
      .state(this.worldId, options)
      .then(async state => {
        await this.updatePlayerState(state);
        return state;
      })
      .finally(() => {
        this.stateRefresh = null;
      });
    this.stateRefresh = request;
    return request;
  }

  // ---- cached world information beyond PlayerState ----

  /**
   * The player's reports, newest first. With no parameters this asks for the whole inbox (limit 0 lets
   * the server choose its inbox cap), which is also the request the automatic unread fetch shares.
   */
  getReports(params: ReportQuery = {}, options?: CacheOptions): Promise<Report[]> {
    const before = params.before !== undefined && params.before > 0 ? params.before : 0;
    const limit = params.limit !== undefined && params.limit > 0 ? params.limit : 0;
    return this.cached(
      `reports:${before}:${limit}`,
      () =>
        this.client.worlds.reports(this.worldId, {
          before,
          limit,
        }),
      options,
    );
  }

  /**
   * The unread reports (!read && !autoFarm). If the cached inbox disagrees with the state's
   * unreadReports count it is refreshed; concurrent calls share one server request. After the automatic
   * mark-all-reports-read order this returns the reports that triggered it (their details stay cached).
   */
  async getUnreadReports(options: CacheOptions = {}): Promise<Report[]> {
    if (this._player.unreadReports <= 0 && options.force !== true) {
      return this.unreadReportsCache;
    }
    const refreshForCount = options.force === true || this.unreadCacheCountMismatch();
    const reports = await this.getReports({ limit: 0 }, { ...options, force: refreshForCount });
    const unread = reports.filter(isUnreadReport);
    this.unreadReportsCache = unread;
    return unread;
  }

  /** Villages in a map rectangle (the server clamps it to the map; span at most 100 per axis). */
  getMap(region: MapRegion, options?: CacheOptions): Promise<MapTile[]> {
    const key = `map:${region.x0}:${region.y0}:${region.x1}:${region.y1}`;
    return this.cached(key, () => this.client.worlds.map(this.worldId, region), options);
  }

  /** Alias of getMap with the endpoint's own name. */
  getMapRegion(region: MapRegion, options?: CacheOptions): Promise<MapTile[]> {
    return this.getMap(region, options);
  }

  /** The village at one tile, or undefined when the tile is empty. */
  async getMapTile(x: number, y: number, options?: CacheOptions): Promise<MapTile | undefined> {
    const tiles = await this.getMap({ x0: x, y0: y, x1: x, y1: y }, options);
    return tiles.find(tile => tile.x === x && tile.y === y);
  }

  // ---- village population and capacity (derived from PlayerState, no server call) ----

  /**
   * Villages on the convex hull of all the player's village coordinates, computed with the gift
   * wrapping (Jarvis march) algorithm. Returned counterclockwise starting from the lowest x
   * (then lowest y); collinear villages in the interior of a hull edge are omitted.
   */
  getGiftWrappedVillages(): Village[] {
    this.refreshStateIfStale();
    const villages = Object.values(this.player.villages) //
      .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id));
    if (villages.length <= 2) {
      return villages;
    }

    const hull: Village[] = [];
    let current = villages[0]!;
    do {
      hull.push(current);
      let next: Village | undefined;
      for (const candidate of villages) {
        if (candidate === current) continue;
        if (next === undefined) {
          next = candidate;
          continue;
        }
        const cross = (next.x - current.x) * (candidate.y - current.y) - (next.y - current.y) * (candidate.x - current.x);
        const candidateDistSq = (candidate.x - current.x) ** 2 + (candidate.y - current.y) ** 2;
        const nextDistSq = (next.x - current.x) ** 2 + (next.y - current.y) ** 2;
        if (cross < 0 || (cross === 0 && candidateDistSq > nextDistSq)) {
          next = candidate;
        }
      }
      current = next!;
    } while (current !== hull[0]);

    return hull;
  }

  /**
   * Selects the next village to conquer.
   *
   * Decisions baked in:
   * - Candidates come from cached map tiles around the owned villages and must be close: within
   *   `closeRadius` (default 20) of an owned village, capped at the 70-field noble reach. The same close pool
   *   applies to every priority tier, so a weakened village across the map is ignored.
   * - `ownerType` defaults to `"barbarian"`: only villages matching the heuristic
   *   `ownerId === null && points <= 72` (the maximum fresh generated-template points) are considered.
   *   `"non-barbarian"` considers only owned-by-someone-else villages (`ownerId !== null`, never your
   *   own), and `"any"` considers both groups. The points cutoff is intentionally not foolproof.
   *   The guaranteed-claimed loyalty simulation below applies only to the barbarian group.
   * - Loyalty is projected with whole-point regeneration (`worldSpeed` points per hour, cap 100).
   *   A barbarian is treated as claimed/considered conquered only when hetmanUnderway > 0 and the
   *   guaranteed minimum drops (20 per hetman, applied at each arrival with regeneration between
   *   arrivals) already bring projected loyalty to <= 0. Claimed villages are excluded, not owned.
   * - Reduced-loyalty candidates (fresh intel projecting below 100) that are not claimed override
   *   direction selection, but only inside the close pool.
   * - Otherwise, always pick from the most starved eligible cardinal direction (fewest owned
   *   villages in that sector relative to the centroid). Ties use
   *   `candidateDirections[ownedVillageCount % candidateDirections.length]`.
   * - The centroid is a lagging center: mean of the oldest half of owned villages by conqueredAt
   *   (missing conqueredAt counts as oldest).
   * - Within a direction, rank by distance to the centroid, then nearest-owned distance, then
   *   higher points, then village id.
   */
  async getNextConquestCandidate(
    options: ConquestCandidateOptions = {},
  ): Promise<MapTile | null> {
    const state = this.player;
    const owned = Object.values(state.villages);
    if (owned.length === 0) return null;

    const closeRadius = Math.max(
      0,
      Math.min(NOBLE_MAX_DISTANCE, options.closeRadius ?? DEFAULT_CLOSE_RADIUS),
    );
    const ownerType = options.ownerType ?? "barbarian";

    // Fetch one bounding box around all owned villages, split into the map endpoint's chunk size.
    const mapSize = state.config.mapSize;
    const maxCoordinate = mapSize > 0 ? mapSize - 1 : Number.POSITIVE_INFINITY;
    const regionMinX = Math.max(0, Math.min(...owned.map((village) => village.x)) - closeRadius);
    const regionMaxX = Math.min(maxCoordinate, Math.max(...owned.map((village) => village.x)) + closeRadius);
    const regionMinY = Math.max(0, Math.min(...owned.map((village) => village.y)) - closeRadius);
    const regionMaxY = Math.min(maxCoordinate, Math.max(...owned.map((village) => village.y)) + closeRadius);
    const chunkPromises: Promise<MapTile[]>[] = [];
    for (let x0 = regionMinX; x0 <= regionMaxX; x0 += 101) {
      const x1 = Math.min(x0 + 100, regionMaxX);
      for (let y0 = regionMinY; y0 <= regionMaxY; y0 += 101) {
        const y1 = Math.min(y0 + 100, regionMaxY);
        chunkPromises.push(this.getMap({ x0, y0, x1, y1 }));
      }
    }
    const tilesById = new Map<string, MapTile>();
    for (const tiles of await Promise.all(chunkPromises)) {
      for (const tile of tiles) tilesById.set(tile.id, tile);
    }

    const oldestHalf = [...owned]
      .sort((a, b) => {
        const aAt = a.conqueredAt ?? Number.NEGATIVE_INFINITY;
        const bAt = b.conqueredAt ?? Number.NEGATIVE_INFINITY;
        if (aAt !== bAt) return aAt - bAt;
        return a.id.localeCompare(b.id);
      })
      .slice(0, Math.ceil(owned.length / 2));
    const centroid = {
      x: oldestHalf.reduce((sum, village) => sum + village.x, 0) / oldestHalf.length,
      y: oldestHalf.reduce((sum, village) => sum + village.y, 0) / oldestHalf.length,
    };

    const directionOf = (dx: number, dy: number): ConquestDirection => {
      if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "E" : "W";
      return dy >= 0 ? "S" : "N";
    };
    const loyaltyAt = (loyalty: number, at: number, to: number): number => {
      const elapsedMs = Math.max(0, to - at);
      const points = Math.floor(
        (elapsedMs * state.config.worldSpeed * LOYALTY_REGEN_PER_HOUR) / MS_PER_HOUR,
      );
      return Math.min(100, loyalty + points);
    };
    const distance = (ax: number, ay: number, bx: number, by: number): number =>
      Math.hypot(ax - bx, ay - by);

    interface EvaluatedCandidate {
      tile: MapTile;
      nearestOwnedDistance: number;
      centroidDistance: number;
      direction: ConquestDirection;
      projectedLoyalty: number;
      reduced: boolean;
      claimed: boolean;
    }

    const evaluated: EvaluatedCandidate[] = [];
    for (const tile of tilesById.values()) {
      const isBarbarian = tile.points <= BARBARIAN_MAX_POINTS && tile.ownerId === null;
      if (ownerType === "barbarian" && !isBarbarian) continue;
      if (ownerType === "non-barbarian" && tile.ownerId === null) continue;
      if (state.villages[tile.id] !== undefined || tile.ownerId === state.me) continue;

      const nearestOwnedDistance = Math.min(
        ...owned.map((village) => distance(tile.x, tile.y, village.x, village.y)),
      );
      if (nearestOwnedDistance > closeRadius) continue;

      const intel = state.intel[tile.id]?.intel;

      const baseline =
        isBarbarian && state.config.barbarianLoyalty && state.config.barbarianLoyalty > 0
          ? state.config.barbarianLoyalty
          : 100;
      const projectedLoyalty = intel
        ? loyaltyAt(intel.loyalty, intel.at, state.now)
        : baseline;

      const underwayCommands = state.commands
        .filter(
          (command) =>
            command.type === "attack" &&
            command.targetId === tile.id &&
            (command.units?.noble ?? 0) > 0,
        )
        .sort((a, b) => a.arrivesAt - b.arrivesAt);
      let claimed = false;
      if (isBarbarian && underwayCommands.length > 0) {
        let loyalty = intel ? intel.loyalty : baseline;
        let at = intel ? intel.at : state.now;
        for (const command of underwayCommands) {
          loyalty = loyaltyAt(loyalty, at, command.arrivesAt);
          at = command.arrivesAt;
          loyalty -= (command.units?.noble ?? 0) * NOBLE_MIN_LOYALTY_DROP;
          if (loyalty <= 0) {
            claimed = true;
            break;
          }
        }
      }

      evaluated.push({
        tile,
        nearestOwnedDistance,
        centroidDistance: distance(tile.x, tile.y, centroid.x, centroid.y),
        direction: directionOf(tile.x - centroid.x, tile.y - centroid.y),
        projectedLoyalty,
        reduced: intel !== undefined && projectedLoyalty < 100,
        claimed,
      });
    }

    const eligible = evaluated.filter((candidate) => !candidate.claimed);
    if (eligible.length === 0) return null;

    const reduced = eligible.filter((candidate) => candidate.reduced);
    if (reduced.length > 0) {
      reduced.sort(
        (a, b) =>
          a.projectedLoyalty - b.projectedLoyalty ||
          a.nearestOwnedDistance - b.nearestOwnedDistance ||
          b.tile.points - a.tile.points ||
          a.tile.id.localeCompare(b.tile.id),
      );
      return reduced[0]!.tile;
    }

    const directionCounts: Record<ConquestDirection, number> = { N: 0, E: 0, S: 0, W: 0 };
    for (const village of owned) {
      const dx = village.x - centroid.x;
      const dy = village.y - centroid.y;
      if (dx === 0 && dy === 0) continue;
      directionCounts[directionOf(dx, dy)] += 1;
    }

    const directions: ConquestDirection[] = ["N", "E", "S", "W"];
    const eligibleDirections = directions.filter((direction) =>
      eligible.some((candidate) => candidate.direction === direction),
    );
    const minCount = Math.min(...eligibleDirections.map((direction) => directionCounts[direction]));
    const tiedDirections = eligibleDirections.filter(
      (direction) => directionCounts[direction] === minCount,
    );
    const chosenDirection = tiedDirections[owned.length % tiedDirections.length]!;

    const inDirection = eligible
      .filter((candidate) => candidate.direction === chosenDirection)
      .sort(
        (a, b) =>
          a.centroidDistance - b.centroidDistance ||
          a.nearestOwnedDistance - b.nearestOwnedDistance ||
          b.tile.points - a.tile.points ||
          a.tile.id.localeCompare(b.tile.id),
      );
    return inDirection[0]?.tile ?? null;
  }

  /** Current population, max population, max storage and free population for one of the player's villages. */
  getVillageStats(villageId: string): VillageStats {
    this.refreshStateIfStale();
    return villageStats(this.requireVillage(villageId), this.player);
  }

  /** Current population used by the village: buildings, queues, units at home and units away. */
  getCurrentPopulation(villageId: string): number {
    this.refreshStateIfStale();
    return villageCurrentPopulation(this.requireVillage(villageId), this.player);
  }

  /**
   * Population used by one unit type in the village: units at home, remaining recruits of that
   * type, and that type's units away from home (commands and support stationed elsewhere).
   */
  getUnitPopulation(villageId: string, unitId: UnitId): number {
    this.refreshStateIfStale();
    return villageUnitPopulation(this.requireVillage(villageId), this.player, unitId);
  }

  /**
   * Recruitment cost of `count` units of one type (default 1). A world's `nobleCost`, when set,
   * replaces the default noble price.
   */
  getUnitCost(unitId: UnitId, count = 1): Resources {
    this.refreshStateIfStale();
    return unitCost(unitId, count, this.player.config);
  }

  /** Max population (farm capacity) for the village's farm level and bonus. */
  getMaxPopulation(villageId: string): number {
    this.refreshStateIfStale();
    return villageMaxPopulation(this.requireVillage(villageId));
  }

  getFreePopulation(villageId: string): number {
    return villageStats(this.requireVillage(villageId), this.player).freePopulation;
  }

  /** Free merchants of the village: Market level minus trade merchants currently away. */
  getFreeMerchants(villageId: string): number {
    this.refreshStateIfStale();
    return villageFreeMerchants(this.requireVillage(villageId), this.player);
  }

  /** Max storage (warehouse capacity) for the village's storage level and bonus. */
  getMaxStorage(villageId: string): number {
    this.refreshStateIfStale();
    return villageMaxStorage(this.requireVillage(villageId));
  }

  /** Max level a building can reach (e.g. main 30, academy 3, statue 1). */
  getMaxBuildingLevel(building: BuildingId): number {
    this.refreshStateIfStale();
    return buildingMaxLevel(building);
  }

  /** Buildings and levels required to build `buildingId` (e.g. academy needs main 20, market 10, smithy 20). */
  getRequirements(buildingId: BuildingId): BuildingRequirement[] {
    this.refreshStateIfStale();
    return buildingRequirements(buildingId);
  }

  /** Quest data (requirements and rewards) for `questId`, or undefined when no such quest exists. */
  getQuest(questId: string): QuestDef | undefined {
    this.refreshStateIfStale();
    return QUEST_BY_ID[questId];
  }

  /**
   * Resource cost of the next research upgrade for `unitId` in the village, accounting for its current
   * research level and any queued research job. Mirrors the server's CheckResearch cost.
   */
  getResearchCost(villageId: string, unitId: UnitId): Resources {
    this.refreshStateIfStale();
    return villageResearchCost(this.requireVillage(villageId), unitId);
  }

  /**
   * Building requirements for researching `unitId` in the village: the unit's requirements plus
   * Smithy level 1. Throws when the village is not in this context's PlayerState.
   */
  getResearchRequirements(villageId: string, unitId: UnitId): BuildingRequirement[] {
    this.refreshStateIfStale();
    this.requireVillage(villageId);
    return researchRequirements(unitId);
  }

  /**
   * Checks whether the village meets the building requirements to research `unitId`, mirroring the
   * server's CheckResearch requirements check. Returns a Result: ok, or an error whose `data.missing`
   * lists every unmet building requirement.
   */
  meetsResearchRequirements(villageId: string, unitId: UnitId): Result<null, AgentContextError> {
    this.refreshStateIfStale();
    const village = this.player.villages[villageId];
    if (village === undefined) {
      return Result.err(
        new AgentContextError("NoSuchVillage", {
          data: { village, villageId, villages: this.player.villages, unitId },
        }),
      );
    }

    const missing = researchRequirements(unitId).filter(requirement => (village.buildings[requirement.building] ?? 0) < requirement.level);
    if (missing.length > 0) {
      return Result.err(
        new AgentContextError("ResearchRequirementsNotMet", {
          data: { villageName: village.name, unitId, missing },
        }),
      );
    }
    return Result.ok(null);
  }

  /**
   * Whether the village can queue the next level of a building right now: the next level (counting
   * levels already queued for that building) is at most its max level, the build queue has a free
   * slot, the max storage is large enough for the next level's cost, the village holds that cost,
   * and the free population covers the next level's population need. Returns a Result error for an
   * unknown village or the first failing condition.
   */
  canBuild(villageId: string, building: BuildingId): Result<null, AgentContextError> {
    this.refreshStateIfStale();
    const village = this.player.villages[villageId];
    if (village === undefined) {
      return Result.err(new AgentContextError("NoSuchVillage", { data: { village, villageId, villages: this.player.villages, building } }));
    }

    // The server's EffectiveBuildingLevels: a queued job replaces the building's level.
    let effectiveLevel = village.buildings[building] ?? 0;
    for (const job of village.buildQueue) {
      if (job.building === building) effectiveLevel = job.targetLevel;
    }
    const targetLevel = effectiveLevel + 1;
    const maxLevel = buildingMaxLevel(building);
    if (targetLevel > maxLevel) {
      return Result.err(new AgentContextError("BuildingAtMaxLevel", { data: { villageName: village.name, building } }));
    }

    const slots = this.player.player?.buildQueueSlots ?? 0;
    if (village.buildQueue.length >= slots) {
      return Result.err(new AgentContextError("BuildQueueFull", { data: { villageName: village.name, building } }));
    }

    const cost = buildingCost(building, Math.min(targetLevel, maxLevel));

    // If any resource's cost is above warehouse capacity, the village can never hold enough to pay it.
    const maxStorage = villageMaxStorage(village);
    if (cost.wood > maxStorage || cost.clay > maxStorage || cost.iron > maxStorage) {
      return Result.err(
        new AgentContextError("StorageCapacityTooLow", {
          data: { villageName: village.name, building, cost, maxStorage },
        }),
      );
    }

    const resources = village.resources;
    const isEnoughResources = resources.wood >= cost.wood && resources.clay >= cost.clay && resources.iron >= cost.iron;
    if (!isEnoughResources) {
      return Result.err(new AgentContextError("NotEnoughResources", { data: { villageName: village.name, building } }));
    }

    // The next level needs this much more population than the current/queued level of the building has.
    const popDelta = buildingPopulation(building, targetLevel) - buildingPopulation(building, targetLevel - 1);
    const population = villageCurrentPopulation(village, this.player);
    const maxPopulation = villageMaxPopulation(village);
    if (popDelta > 0 && population + popDelta > maxPopulation) {
      return Result.err(
        new AgentContextError("NotEnoughPopulation", {
          data: { villageName: village.name, building, population, maxPopulation, needed: popDelta },
        }),
      );
    }
    return Result.ok(null);
  }

  canAfford(villageId: string, cost: Resources): Result<null, AgentContextError> {
    const village = this.player.villages[villageId];
    if (!village) {
      return Result.err(new AgentContextError("NoSuchVillage", { data: { village, villageId, villages: this.player.villages, cost } }));
    }

    const canAffordWood = village.resources.wood >= cost.wood;
    const canAffordClay = village.resources.clay >= cost.wood;
    const canAffordIron = village.resources.iron >= cost.iron;

    if (!canAffordWood || !canAffordClay || !canAffordIron) {
      return Result.err(new AgentContextError("NotEnoughResources", { data: { canAffordWood, canAffordClay, canAffordIron } }));
    }

    return Result.ok(null);
  }

  getEffectiveResources(villageId: string): Result<Resources, AgentContextError> {
    const village = this.player.villages[villageId];
    if (!village) {
      return Result.err(new AgentContextError("NoSuchVillage"));
    }

    const incomingResources = this.getIncomingResources(villageId);
    const effectiveResources = {
      wood: village.resources.wood + incomingResources.wood,
      clay: village.resources.clay + incomingResources.clay,
      iron: village.resources.iron + incomingResources.iron,
    };

    return Result.ok(effectiveResources);
  }

  getIncomingResources(villageId: string): Resources {
    return (
      this.player.commands
        .filter(cmd => cmd.targetId === villageId)
        .map(cmd => cmd.haul)
        .filter(Boolean) as Resources[]
    ).reduce(
      (acc, cur) => {
        acc.wood += cur.wood;
        acc.clay += cur.clay;
        acc.iron += cur.iron;
        return acc;
      },
      { wood: 0, clay: 0, iron: 0 },
    );
  }

  /** Calculate the amount of coins it currently costs to recruit a hetman. */
  getHetmanCoinCost(): number {
    return Object.values(this.player.villages).reduce((acc, cur) => acc + 1 + (cur.units.noble || 0), 0);
  }

  /** One ranking tab; defaults to "points". */
  getRanking<T extends RankingTab = "points">(tab?: T, options?: CacheOptions): Promise<RankingByTab[T]> {
    const effectiveTab = (tab ?? "points") as T;
    return this.cached(`ranking:${effectiveTab}`, () => this.client.worlds.ranking<T>(this.worldId, effectiveTab), options);
  }

  /** An in-world player profile; defaults to this player. */
  getProfile(playerId: PlayerId = this.player.me, options?: CacheOptions): Promise<Profile> {
    return this.cached(`profile:${playerId}`, () => this.client.worlds.profile(this.worldId, playerId), options);
  }

  /** World news, newest first, including only this player's private items. */
  getNews(limit?: number, options?: CacheOptions): Promise<NewsEntry[]> {
    const effectiveLimit = limit !== undefined && limit > 0 && limit <= 100 ? limit : 50;
    return this.cached(`news:${effectiveLimit}`, () => this.client.worlds.news(this.worldId, effectiveLimit), options);
  }

  /** Farm assistant targets for one of the player's villages (and hidden counts by filter). */
  getFarmTargets(villageId?: string, options?: CacheOptions): Promise<FarmTargetList> {
    return this.cached(`farmTargets:${villageId ?? ""}`, () => this.client.worlds.farmTargets(this.worldId, villageId), options);
  }

  /** The signed-in account; uses the account supplied to the constructor when available. */
  getAccount(options?: CacheOptions): Promise<Account> {
    if (this.account !== undefined) return Promise.resolve(this.account);
    return this.cached("account", () => this.client.auth.me(), options);
  }

  // ---- cache management ----

  /** Drops cached entries whose key starts with `prefix` (e.g. "map:", "reports:"). */
  invalidateCache(prefix: string): void {
    for (const key of [...this.cache.keys()]) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
    if ("reports:".startsWith(prefix)) this.unreadReportsCache = [];
  }

  /** Drops all cached responses and the cached unread reports. */
  clearCache(): void {
    this.cache.clear();
    this.unreadReportsCache = [];
  }

  /** Drops cached report pages and the cached unread list. */
  invalidateReports(): void {
    this.invalidateCache("reports:");
    this.unreadReportsCache = [];
  }

  /** Drops cached map regions. */
  invalidateMap(): void {
    this.invalidateCache("map:");
  }

  // ---- internals ----

  private invalidateForOrder(name: string): void {
    if (REPORT_MUTATING_ORDERS.has(name)) {
      this.invalidateReports();
    } else if (MAP_MUTATING_ORDERS.has(name)) {
      this.invalidateMap();
      this.invalidateCache("profile:");
    }
  }

  /**
   * Unread trigger: fetch and cache the unread reports, then order `mark-all-reports-read` so they are
   * read on the server. The fetched unread reports stay available through `unreadReports` /
   * `getUnreadReports()`, and the cached inbox has its read flags updated instead of being discarded.
   */
  private async autoHandleUnread(): Promise<void> {
    if (this._player.unreadReports <= 0) return;
    if (this.markAllReadPromise !== null) {
      await this.markAllReadPromise;
      return;
    }
    const runPromise = (async (): Promise<void> => {
      let rounds = 0;
      while (this._player.unreadReports > 0 && rounds < 3) {
        const unread = await this.getUnreadReports();
        if (this._player.unreadReports <= 0) return;
        const snapshot = unread.length > 0 ? [...unread] : [...this.unreadReportsCache];
        if (this.client.getToken() !== this.token) {
          this.client.setToken(this.token);
        }
        const markAllRead = new MarkAllReportsReadIntent({});
        const state = await markAllRead.execute(this);
        this.markCachedReportsRead(false);
        // Keep the snapshot of the reports that were unread when this trigger ran.
        this._player = state;
        this.playerCachedAt = this.now();
        this.unreadReportsCache = snapshot;
        rounds += 1;
      }
    })();
    this.markAllReadPromise = runPromise;
    try {
      await runPromise;
    } finally {
      if (this.markAllReadPromise === runPromise) this.markAllReadPromise = null;
    }
  }

  /** Sets read=true on cached report pages; when skipAutoFarm, auto-farm reports stay unchanged. */
  private markCachedReportsRead(skipAutoFarm: boolean): void {
    for (const [key, entry] of this.cache) {
      if (!key.startsWith("reports:") || !entry.hasValue || !Array.isArray(entry.value)) {
        continue;
      }
      const reports = entry.value as Report[];
      entry.value = reports.map(report => {
        if (skipAutoFarm && report.autoFarm === true) return report;
        return report.read ? report : { ...report, read: true };
      });
    }
  }

  private requireVillage(villageId: string): PlayerState["villages"][string] {
    const village = this.player.villages[villageId];
    if (village === undefined) {
      throw new Error(`Village ${villageId} is not in this player's state`);
    }
    return village;
  }

  private unreadCacheCountMismatch(): boolean {
    const entry = this.cache.get("reports:0:0") as CacheEntry<Report[]> | undefined;
    if (entry === undefined || entry.pending !== undefined || entry.value === undefined) {
      return false;
    }
    return entry.value.filter(isUnreadReport).length !== this._player.unreadReports;
  }

  /** Starts a background refresh when the cached PlayerState is past its cache TTL. */
  private refreshStateIfStale(): void {
    if (this.stateRefresh !== null) return;
    if (this.now() - this.playerCachedAt < this.cacheTtlMs) return;
    void this.refreshState().catch(() => undefined);
  }

  private cached<T>(key: string, load: () => Promise<T>, options?: CacheOptions): Promise<T> {
    const existing = this.cache.get(key) as CacheEntry<T> | undefined;
    // Single-flight: every caller while a request is in progress shares it.
    if (existing?.pending !== undefined) return existing.pending;
    if (options?.force !== true && existing?.hasValue === true && this.now() < existing.expiresAt) {
      return Promise.resolve(existing.value as T);
    }

    const ttlMs = Math.max(0, options?.ttlMs ?? this.cacheTtlMs);
    const entry: CacheEntry<T> = {
      hasValue: false,
      value: undefined,
      expiresAt: 0,
      pending: undefined,
    };
    const pending: Promise<T> = Promise.resolve()
      .then(load)
      .then(value => {
        if (this.cache.get(key) === (entry as unknown as CacheEntry<unknown>)) {
          entry.value = value;
          entry.hasValue = true;
          entry.expiresAt = this.now() + ttlMs;
          entry.pending = undefined;
        }
        return value;
      })
      .catch((error: unknown) => {
        if (this.cache.get(key) === (entry as unknown as CacheEntry<unknown>)) {
          this.cache.delete(key);
        }
        throw error;
      });
    entry.pending = pending;
    this.cache.set(key, entry as unknown as CacheEntry<unknown>);
    return pending;
  }
}
