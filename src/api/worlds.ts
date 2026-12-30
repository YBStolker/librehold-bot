import { query, type HttpClient, type RequestOptions } from "../http.js";
import type { PlayerId } from "../types/common.js";
import type {
  FarmTargetList,
  MapTile,
  NewsEntry,
  PlayerState,
  Report,
} from "../types/game.js";
import type {
  LobbyView,
  Quadrant,
  SpectatorState,
  WatchedVillage,
} from "../types/lobby.js";
import type { OrderName, OrderRequests } from "../types/orders.js";
import { ORDER_NAMES } from "../types/orders.js";
import type { Profile, RankingByTab, RankingTab } from "../types/ranking.js";
import {
  bindOrderMethods,
  orderPath,
  type BoundOrderMethods,
  type OrderMethods,
} from "./orders.js";

export interface ReportQuery {
  /** Return reports older than this world-time ms. Omit for the newest page. */
  before?: number;
  /** Page size; the server uses 50 by default and caps it at the inbox size. */
  limit?: number;
}

export interface MapRegion {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Lobby and in-world endpoints under `/api/v1/worlds`; all need a session. */
export class WorldsApi {
  constructor(
    private readonly http: HttpClient,
    /** The order endpoints (`POST /api/v1/worlds/{wid}/orders/{name}`). */
    readonly orders: OrderMethods,
  ) {}

  /** Long worlds the account plays in or may join, and its player world. */
  list(options?: RequestOptions): Promise<LobbyView> {
    return this.http.request<LobbyView>(
      "GET",
      "/api/v1/worlds",
      undefined,
      options,
    );
  }

  /** Joins an open world; the reply carries the new player's id. */
  join(
    worldId: number,
    quadrant: Quadrant = "random",
    options?: RequestOptions,
  ): Promise<{ playerId: PlayerId }> {
    return this.http.request<{ playerId: PlayerId }>(
      "POST",
      `/api/v1/worlds/${worldId}/join`,
      { quadrant },
      options,
    );
  }

  /** Makes the account's player quit the world. Succeeds with 204 when already out. */
  leave(worldId: number, options?: RequestOptions): Promise<void> {
    return this.http.request<void>(
      "POST",
      `/api/v1/worlds/${worldId}/leave`,
      undefined,
      options,
    );
  }

  /** Everything the player may see of the world, settled to now. */
  state(worldId: number, options?: RequestOptions): Promise<PlayerState> {
    return this.http.request<PlayerState>(
      "GET",
      `/api/v1/worlds/${worldId}/state`,
      undefined,
      options,
    );
  }

  /** Runs one order by name and returns the player's fresh state. */
  order<N extends OrderName>(
    worldId: number,
    name: N,
    body: OrderRequests[N],
    options?: RequestOptions,
  ): Promise<PlayerState> {
    return this.http.request<PlayerState>(
      "POST",
      orderPath(worldId, name),
      body,
      options,
    );
  }

  /** The player's reports, newest first. */
  reports(
    worldId: number,
    params: ReportQuery = {},
    options?: RequestOptions,
  ): Promise<Report[]> {
    const search = query({ before: params.before, limit: params.limit });
    return this.http.request<Report[]>(
      "GET",
      `/api/v1/worlds/${worldId}/reports${search}`,
      undefined,
      options,
    );
  }

  /** Villages in a rectangle of the map, stored and generated, clamped to the map (span at most 100). */
  map(
    worldId: number,
    region: MapRegion,
    options?: RequestOptions,
  ): Promise<MapTile[]> {
    const search = query({
      x0: region.x0,
      y0: region.y0,
      x1: region.x1,
      y1: region.y1,
    });
    return this.http.request<MapTile[]>(
      "GET",
      `/api/v1/worlds/${worldId}/map${search}`,
      undefined,
      options,
    );
  }

  /** One tab of the member ranking; `conquests` times are world time here. */
  ranking<T extends RankingTab = "points">(
    worldId: number,
    tab?: T,
    options?: RequestOptions,
  ): Promise<RankingByTab[T]> {
    const search = query({ tab: tab ?? "points" });
    return this.http.request<RankingByTab[T]>(
      "GET",
      `/api/v1/worlds/${worldId}/ranking${search}`,
      undefined,
      options,
    );
  }

  /** An in-world player profile. */
  profile(
    worldId: number,
    playerId: PlayerId,
    options?: RequestOptions,
  ): Promise<Profile> {
    return this.http.request<Profile>(
      "GET",
      `/api/v1/worlds/${worldId}/players/${encodeURIComponent(playerId)}`,
      undefined,
      options,
    );
  }

  /** The world's news, newest first, including only this player's private items. */
  news(
    worldId: number,
    limit?: number,
    options?: RequestOptions,
  ): Promise<NewsEntry[]> {
    const search = query({ limit });
    return this.http.request<NewsEntry[]>(
      "GET",
      `/api/v1/worlds/${worldId}/news${search}`,
      undefined,
      options,
    );
  }

  /** The farm assistant's targets for one of the player's villages, and counts hidden by each filter. */
  farmTargets(
    worldId: number,
    villageId?: string,
    options?: RequestOptions,
  ): Promise<FarmTargetList> {
    const search = query({ village: villageId });
    return this.http.request<FarmTargetList>(
      "GET",
      `/api/v1/worlds/${worldId}/farm-targets${search}`,
      undefined,
      options,
    );
  }

  /** The host's god view of their player world: every village and every moving army. Host only. */
  watch(worldId: number, options?: RequestOptions): Promise<SpectatorState> {
    return this.http.request<SpectatorState>(
      "GET",
      `/api/v1/worlds/${worldId}/watch`,
      undefined,
      options,
    );
  }

  /** One village in full for the hosting player, settled to now. Host only. */
  watchVillage(
    worldId: number,
    villageId: string,
    options?: RequestOptions,
  ): Promise<WatchedVillage> {
    return this.http.request<WatchedVillage>(
      "GET",
      `/api/v1/worlds/${worldId}/watch/villages/${encodeURIComponent(villageId)}`,
      undefined,
      options,
    );
  }

  /** A handle that binds the world id to the in-world endpoints and every order. */
  session(worldId: number): WorldSession {
    return new WorldSession(this, worldId);
  }
}

export interface WorldSession extends BoundOrderMethods {}

/**
 * In-world endpoints bound to one world id. Every order is also a direct method (`world.build({...})`),
 * and `world.orders` exposes the same methods as a map.
 */
export class WorldSession {
  readonly id: number;
  /** The bound order methods, keyed by order name. */
  readonly orders: BoundOrderMethods;

  constructor(
    private readonly api: WorldsApi,
    worldId: number,
  ) {
    this.id = worldId;
    this.orders = bindOrderMethods(api.orders, worldId);
    const self = this as unknown as Record<string, unknown>;
    const bound = this.orders as unknown as Record<string, unknown>;
    for (const name of ORDER_NAMES) {
      self[name] = bound[name];
    }
  }

  state(options?: RequestOptions): Promise<PlayerState> {
    return this.api.state(this.id, options);
  }

  reports(params?: ReportQuery, options?: RequestOptions): Promise<Report[]> {
    return this.api.reports(this.id, params, options);
  }

  map(region: MapRegion, options?: RequestOptions): Promise<MapTile[]> {
    return this.api.map(this.id, region, options);
  }

  ranking<T extends RankingTab = "points">(
    tab?: T,
    options?: RequestOptions,
  ): Promise<RankingByTab[T]> {
    return this.api.ranking(this.id, tab, options);
  }

  profile(playerId: PlayerId, options?: RequestOptions): Promise<Profile> {
    return this.api.profile(this.id, playerId, options);
  }

  news(limit?: number, options?: RequestOptions): Promise<NewsEntry[]> {
    return this.api.news(this.id, limit, options);
  }

  farmTargets(
    villageId?: string,
    options?: RequestOptions,
  ): Promise<FarmTargetList> {
    return this.api.farmTargets(this.id, villageId, options);
  }

  watch(options?: RequestOptions): Promise<SpectatorState> {
    return this.api.watch(this.id, options);
  }

  watchVillage(
    villageId: string,
    options?: RequestOptions,
  ): Promise<WatchedVillage> {
    return this.api.watchVillage(this.id, villageId, options);
  }

  leave(options?: RequestOptions): Promise<void> {
    return this.api.leave(this.id, options);
  }

  /** Runs an order by name and returns the player's fresh state. */
  order<N extends OrderName>(
    name: N,
    body: OrderRequests[N],
    options?: RequestOptions,
  ): Promise<PlayerState> {
    return this.api.order(this.id, name, body, options);
  }
}
