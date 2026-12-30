import { query, type HttpClient, type RequestOptions } from "../http.js";
import type { PlayerId } from "../types/common.js";
import type {
  ArchivedGame,
  LiveStrip,
  PublicMap,
  PublicProfile,
  PublicStats,
  PublicWorld,
  PublicWorldList,
  PublicWorldPlayer,
  TimelineFile,
} from "../types/public.js";
import type { RankingByTab, RankingTab } from "../types/ranking.js";

/** Public endpoints under `/api/v1/public`, none of which need a session. */
export class PublicApi {
  constructor(private readonly http: HttpClient) {}

  /** The landing page's totals, hidden until enough games were played. */
  stats(options?: RequestOptions): Promise<PublicStats> {
    return this.http.request<PublicStats>(
      "GET",
      "/api/v1/public/stats",
      undefined,
      options,
    );
  }

  /** Running instant games, the latest conquests and when the last battle was. */
  live(options?: RequestOptions): Promise<LiveStrip> {
    return this.http.request<LiveStrip>(
      "GET",
      "/api/v1/public/live",
      undefined,
      options,
    );
  }

  /** Running instant games, long worlds and the latest finished games. */
  worlds(options?: RequestOptions): Promise<PublicWorldList> {
    return this.http.request<PublicWorldList>(
      "GET",
      "/api/v1/public/worlds",
      undefined,
      options,
    );
  }

  /** One long world or running instant game: its card, settings and latest large battles. */
  world(worldId: number, options?: RequestOptions): Promise<PublicWorld> {
    return this.http.request<PublicWorld>(
      "GET",
      `/api/v1/public/worlds/${worldId}`,
      undefined,
      options,
    );
  }

  /** A public world's villages as dots on its map. */
  map(worldId: number, options?: RequestOptions): Promise<PublicMap> {
    return this.http.request<PublicMap>(
      "GET",
      `/api/v1/public/worlds/${worldId}/villages`,
      undefined,
      options,
    );
  }

  /** One tab of a public world's ranking; conquest times are wall ms. */
  ranking<T extends RankingTab = "points">(
    worldId: number,
    tab?: T,
    options?: RequestOptions,
  ): Promise<RankingByTab[T]> {
    const search = query({ tab: tab ?? "points" });
    return this.http.request<RankingByTab[T]>(
      "GET",
      `/api/v1/public/worlds/${worldId}/ranking${search}`,
      undefined,
      options,
    );
  }

  /** One joined player of a public world: in-game profile, rank and conquests. */
  worldPlayer(
    worldId: number,
    playerId: PlayerId,
    options?: RequestOptions,
  ): Promise<PublicWorldPlayer> {
    return this.http.request<PublicWorldPlayer>(
      "GET",
      `/api/v1/public/worlds/${worldId}/players/${encodeURIComponent(playerId)}`,
      undefined,
      options,
    );
  }

  /**
   * A finished short game's results page. `ref` is an instant game's world id or a player world's results
   * code; a running instant game returns its current standings.
   */
  game(ref: string | number, options?: RequestOptions): Promise<ArchivedGame> {
    return this.http.request<ArchivedGame>(
      "GET",
      `/api/v1/public/games/${encodeURIComponent(String(ref))}`,
      undefined,
      options,
    );
  }

  /** A finished short game's replay timeline (the server sends it gzip-compressed JSON). */
  timeline(ref: string | number, options?: RequestOptions): Promise<TimelineFile> {
    return this.http.request<TimelineFile>(
      "GET",
      `/api/v1/public/games/${encodeURIComponent(String(ref))}/timeline`,
      undefined,
      options,
    );
  }

  /**
   * An account's public page. When signed in as that account, its private player-world games are included too.
   */
  profile(username: string, options?: RequestOptions): Promise<PublicProfile> {
    return this.http.request<PublicProfile>(
      "GET",
      `/api/v1/public/profiles/${encodeURIComponent(username)}`,
      undefined,
      options,
    );
  }
}
