import { AdminApi } from "./api/admin.js";
import { AuthApi } from "./api/auth.js";
import { HostingApi } from "./api/hosting.js";
import { InstantApi } from "./api/instant.js";
import { LiveApi, type WebSocketFactory } from "./api/live.js";
import { createOrderMethods, type OrderMethods } from "./api/orders.js";
import { PublicApi } from "./api/public.js";
import { ReportsApi } from "./api/reports.js";
import { WorldsApi, type WorldSession } from "./api/worlds.js";
import { HttpClient, type HttpClientOptions } from "./http.js";

export interface LibreholdClientOptions extends HttpClientOptions {
  /** WebSocket factory used by the live API; defaults to the global WebSocket. */
  webSocket?: WebSocketFactory;
}

export type ClientOptions = LibreholdClientOptions;

/**
 * Typed client for every LibreHold server endpoint under `/api/v1` (REST, orders and the live WebSocket).
 *
 * ```ts
 * const client = createClient({ baseUrl: "http://localhost:8080" });
 * await client.auth.login({ username, password });
 * const { worldId } = await client.instant.play();
 * const world = client.world(worldId!);
 * const state = await world.state();
 * const villageId = Object.keys(state.villages)[0]!;
 * const next = await world.build({ villageId, building: "wood" });
 * ```
 */
export class LibreholdClient {
  readonly http: HttpClient;
  readonly auth: AuthApi;
  readonly public: PublicApi;
  readonly instant: InstantApi;
  readonly worlds: WorldsApi;
  /** Every order endpoint (`POST /api/v1/worlds/{wid}/orders/{name}`) with `worldId` first. */
  readonly orders: OrderMethods;
  readonly hosting: HostingApi;
  readonly admin: AdminApi;
  readonly reports: ReportsApi;
  readonly live: LiveApi;

  constructor(options: LibreholdClientOptions = {}) {
    this.http = new HttpClient(options);
    this.auth = new AuthApi(this.http);
    this.public = new PublicApi(this.http);
    this.instant = new InstantApi(this.http);
    this.orders = createOrderMethods(this.http);
    this.worlds = new WorldsApi(this.http, this.orders);
    this.hosting = new HostingApi(this.http);
    this.admin = new AdminApi(this.http);
    this.reports = new ReportsApi(this.http);
    this.live = new LiveApi(this.http, options.webSocket);
  }

  /** The bearer token currently used for requests, if any. */
  get token(): string | null {
    return this.http.getToken();
  }

  set token(token: string | null) {
    this.http.setToken(token);
  }

  /** The session token currently used for requests, if any. */
  getToken(): string | null {
    return this.http.getToken();
  }

  /** Changes the session token sent with requests; `null` falls back to cookie credentials. */
  setToken(token: string | null): void {
    this.http.setToken(token);
  }

  /** A handle binding in-world endpoints and every order to one world id. */
  world(worldId: number): WorldSession {
    return this.worlds.session(worldId);
  }
}

export function createClient(
  options: LibreholdClientOptions = {},
): LibreholdClient {
  return new LibreholdClient(options);
}
