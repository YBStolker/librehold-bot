import type { HttpClient, RequestOptions } from "../http.js";
import type { InstantList, PlayResult } from "../types/lobby.js";

/** Instant-game endpoints under `/api/v1/instant`; both need a session. */
export class InstantApi {
  constructor(private readonly http: HttpClient) {}

  /** Running instant games, the account's own first, and whether it can start a new one. */
  games(options?: RequestOptions): Promise<InstantList> {
    return this.http.request<InstantList>(
      "GET",
      "/api/v1/instant/games",
      undefined,
      options,
    );
  }

  /**
   * Joins a running instant game (`worldId` given), or continues the account's game / opens a new one while
   * fewer than the server's cap run. With every game full it returns `waitMs` instead of a `worldId`.
   */
  play(worldId?: number, options?: RequestOptions): Promise<PlayResult> {
    const body = worldId === undefined ? {} : { worldId };
    return this.http.request<PlayResult>(
      "POST",
      "/api/v1/instant/play",
      body,
      options,
    );
  }
}
