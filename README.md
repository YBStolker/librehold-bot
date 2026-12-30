# LibreHold API (TypeScript)

A zero-dependency, fully typed TypeScript client for the LibreHold server API: every REST route under
`/api/v1`, all 39 player orders, and the `/api/v1/live` WebSocket.

The client mirrors the JSON the Go server sends and accepts (field names, optional fields, nullable
`ownerId`s, world-time vs wall-clock times), and turns the server's error envelope into a typed `ApiError`.
The web pages and operational routes (`/healthz`, `/robots.txt`, `/sitemap.xml`) are served by the server
but are not part of this API client.

## Quick start

```ts
import { createClient } from "librehold-api";

const client = createClient({ baseUrl: "http://localhost:8080" });

// Guest -> instant game (or use auth.login / auth.register)
await client.auth.guest({ locale: "en" });
const play = await client.instant.play();
const world = client.world(play.worldId!);

let state = await world.state();
const villageId = Object.keys(state.villages)[0]!;

// Orders return the player's fresh PlayerState.
state = await world.build({ villageId, building: "wood" });
state = await world.recruit({ villageId, unit: "spear", count: 10 });
```

Bearer token handling is automatic: `auth.register`, `auth.login` and `auth.guest` store the returned
token on the client, add `Authorization: Bearer <token>` to later requests, and `auth.logout` clears it.
Set `autoToken: false` to manage the token yourself, or pass `token: null` and `autoToken: false` for
cookie sessions in a browser.

## Client options

```ts
interface LibreholdClientOptions {
  baseUrl?: string;                 // default "http://localhost:8080"; "" means same-origin relative URLs
  token?: string | null;            // initial bearer token
  autoToken?: boolean;              // default true: store/clear the token on auth calls
  fetch?: FetchLike;                // default global fetch
  credentials?: RequestCredentials; // cookie mode only; default "same-origin"
  headers?: HeadersInit;            // extra headers on every request
  onUnauthenticated?: () => void;   // called on 401 { code: "unauthenticated" }
  webSocket?: WebSocketFactory;     // default global WebSocket
}
```

```ts
const client = new LibreholdClient({ baseUrl, token });
// or
const client = createClient({ baseUrl });
client.setToken(token);            // also: client.token = token; client.getToken()
```

Every REST method accepts optional `RequestOptions` (`{ signal?, headers? }`) as its last argument for
cancellation and per-request headers.

## Errors

A refused request throws `ApiError`:

```ts
import { ApiError, isApiError } from "librehold-api";

try {
  await world.send({ originId, x, y, units: { axe: 10 }, type: "attack" });
} catch (err) {
  if (isApiError(err)) {
    err.status;   // HTTP status, or 0 for a network failure
    err.code;     // e.g. "blocked", "passwordShort", "unauthenticated", "network"
    err.params;   // rule values, e.g. { have: 2, unit: "spear" }
    err.blockers; // for code "blocked": [{ kind: "noUnits" }, ...]
    err.field;    // rejected request field, when the server names one
  }
}
```

Non-JSON error responses become `ApiError(status, "internal")`; a non-JSON 2xx response becomes
`ApiError(status, "invalidResponse")`. A `204 No Content` reply resolves to `undefined`.

## Bound world handle

`client.world(worldId)` binds the world id to the in-world endpoints and to every order, both as direct
methods (`world.build(body)`) and on `world.orders`:

```ts
const world = client.world(worldId);

await world.state();                                  // GET /state
await world.build({ villageId, building: "clay" });   // POST /orders/build
await world.orders.build({ villageId, building: "clay" });
await world.order("rename-village", { villageId, name: "New Name" });

await world.reports({ limit: 50, before });           // GET /reports
await world.map({ x0: 0, y0: 0, x1: 49, y1: 49 });    // GET /map
await world.ranking("points");                        // GET /ranking?tab=points
await world.profile(playerId);                        // GET /players/{pid}
await world.news(50);                                 // GET /news
await world.farmTargets(villageId);                   // GET /farm-targets
await world.watch();                                  // host only: GET /watch
await world.watchVillage(villageId);                  // host only: GET /watch/villages/{vid}
await world.leave();                                  // POST /leave
```

## Live updates (WebSocket)

`/api/v1/live?world={wid}` sends refresh hints, never the data itself. The client reconnects with
backoff (`1, 2, 4, 8, 15` seconds, reset on every `hello`) unless closed manually or refused with `4401`
(unauthenticated) or `4403` (no longer a member).

```ts
const live = client.live.connect(worldId, {
  onHello: (m) => console.log("world now", m.worldNow),
  onUpdate: (m) => {
    if (m.topics.includes("state")) void refreshState();
    if (m.topics.includes("reports")) void refreshReports();
  },
  onClose: (info) => console.log("closed", info.code, info.willReconnect),
  onError: (err) => console.warn(err),
});

// later
live.close();
```

In Node 24+, the built-in `WebSocket` receives the `Authorization: Bearer <token>` header through the
default factory. In a browser, the WebSocket handshake uses the `lh_session` cookie instead (browsers
cannot set WebSocket headers); sign in with `autoToken: false` to run purely on cookies. For a custom
WebSocket implementation pass `webSocket: (url, { headers }) => ...` per connection or on the client.

The live message types are `LiveHelloMessage`, `LiveUpdateMessage` (`topics: LiveTopic[]`) and
`LivePingMessage`; close codes are exported as `LIVE_CLOSE`.

## REST endpoints

Every server route has a method; the tables show its client path. World parameters are plain numbers,
`worldId`-first methods live under `client.worlds` and `client.orders`, and the bound handle covers the same
in-world routes.

### Auth and account

| Method | HTTP | Path |
| --- | --- | --- |
| `auth.register(input)` | POST | `/api/v1/auth/register` |
| `auth.login(input)` | POST | `/api/v1/auth/login` |
| `auth.logout()` | POST | `/api/v1/auth/logout` |
| `auth.guest(input)` | POST | `/api/v1/auth/guest` |
| `auth.claim(input)` | POST | `/api/v1/auth/claim` |
| `auth.me()` | GET | `/api/v1/me` |
| `auth.updateMe(input)` | PATCH | `/api/v1/me` |

### Public

| Method | HTTP | Path |
| --- | --- | --- |
| `public.stats()` | GET | `/api/v1/public/stats` |
| `public.live()` | GET | `/api/v1/public/live` |
| `public.worlds()` | GET | `/api/v1/public/worlds` |
| `public.world(wid)` | GET | `/api/v1/public/worlds/{wid}` |
| `public.map(wid)` | GET | `/api/v1/public/worlds/{wid}/villages` |
| `public.ranking(wid, tab?)` | GET | `/api/v1/public/worlds/{wid}/ranking?tab=` |
| `public.worldPlayer(wid, pid)` | GET | `/api/v1/public/worlds/{wid}/players/{pid}` |
| `public.game(ref)` | GET | `/api/v1/public/games/{ref}` |
| `public.timeline(ref)` | GET | `/api/v1/public/games/{ref}/timeline` |
| `public.profile(username)` | GET | `/api/v1/public/profiles/{username}` |
| `hosting.inviteInfo(code)` | GET | `/api/v1/public/invites/{code}` |

`public.ranking` and `worlds.ranking` are typed by tab: `points`, `villages`, `od` → `PlayerRow[]`;
`daily` → `DailyRow[]`; `conquests` → `ConquestRow[]`. Conquest times are wall ms in the public ranking
and world time in the member ranking. `public.timeline` returns the decompressed `TimelineFile`.

### Instant games and hosting

| Method | HTTP | Path |
| --- | --- | --- |
| `instant.games()` | GET | `/api/v1/instant/games` |
| `instant.play(worldId?)` | POST | `/api/v1/instant/play` |
| `hosting.create(form)` | POST | `/api/v1/hosted` |
| `hosting.action(wid, action, body?)` | POST | `/api/v1/worlds/{wid}/host/{action}` |
| `hosting.start(wid)` / `pause` / `resume` / `end` | POST | `/api/v1/worlds/{wid}/host/{action}` |
| `hosting.kick(wid, playerId)` | POST | `/api/v1/worlds/{wid}/host/kick` |
| `hosting.replaceInvite(wid)` | POST | `/api/v1/worlds/{wid}/host/invite` → `{ inviteCode }` |
| `hosting.setJoinRule(wid, registeredOnly)` | PATCH | `/api/v1/worlds/{wid}/host` |
| `hosting.joinInvite(code)` | POST | `/api/v1/invites/{code}/join` |

Host controls return `HostedCard | null`; `null` means a waiting world was closed (204). `action` also
accepts the raw action names, including `"invite"` and `"kick"`.

### Worlds and players

| Method | HTTP | Path |
| --- | --- | --- |
| `worlds.list()` | GET | `/api/v1/worlds` |
| `worlds.join(wid, quadrant?)` | POST | `/api/v1/worlds/{wid}/join` |
| `worlds.leave(wid)` | POST | `/api/v1/worlds/{wid}/leave` |
| `worlds.state(wid)` | GET | `/api/v1/worlds/{wid}/state` |
| `worlds.order(wid, name, body)` | POST | `/api/v1/worlds/{wid}/orders/{name}` |
| `orders.<name>(wid, body)` | POST | `/api/v1/worlds/{wid}/orders/{name}` |
| `worlds.reports(wid, { before?, limit? }?)` | GET | `/api/v1/worlds/{wid}/reports` |
| `worlds.map(wid, { x0, y0, x1, y1 })` | GET | `/api/v1/worlds/{wid}/map` |
| `worlds.ranking(wid, tab?)` | GET | `/api/v1/worlds/{wid}/ranking?tab=` |
| `worlds.profile(wid, pid)` | GET | `/api/v1/worlds/{wid}/players/{pid}` |
| `worlds.news(wid, limit?)` | GET | `/api/v1/worlds/{wid}/news` |
| `worlds.farmTargets(wid, villageId?)` | GET | `/api/v1/worlds/{wid}/farm-targets` |
| `worlds.watch(wid)` | GET | `/api/v1/worlds/{wid}/watch` |
| `worlds.watchVillage(wid, vid)` | GET | `/api/v1/worlds/{wid}/watch/villages/{vid}` |

`join` defaults `quadrant` to `"random"` (also `"nw"`, `"ne"`, `"sw"`, `"se"`). `watch` and `watchVillage`
need the account that hosts the player world.

### Admin

| Method | HTTP | Path |
| --- | --- | --- |
| `admin.accounts()` | GET | `/api/v1/admin/accounts` |
| `admin.resetPassword(id, password)` | POST | `/api/v1/admin/accounts/{id}/password` |
| `admin.worlds()` | GET | `/api/v1/admin/worlds` |
| `admin.createWorld({ name, settings? })` | POST | `/api/v1/admin/worlds` |
| `admin.updateWorld(wid, { settings?, status? })` | PATCH | `/api/v1/admin/worlds/{wid}` |
| `admin.pauseWorld(wid)` | POST | `/api/v1/admin/worlds/{wid}/pause` |
| `admin.resumeWorld(wid)` | POST | `/api/v1/admin/worlds/{wid}/resume` |
| `admin.reports()` | GET | `/api/v1/admin/reports` |
| `admin.setReportStatus(id, status)` | PATCH | `/api/v1/admin/reports/{id}` |
| `admin.hostSettings()` | GET | `/api/v1/admin/host-settings` |
| `admin.setHostSettings({ maxSeats, maxBots })` | PUT | `/api/v1/admin/host-settings` |

`settings` in `createWorld` accepts a partial `WorldConfig` (omitted fields use server defaults).
`updateWorld` accepts only the settings that may change in a running world (`WorldSettingsPatch`).

### Reports

| Method | HTTP | Path |
| --- | --- | --- |
| `reports.submit(input)` | POST | `/api/v1/reports` |

### Live

| Method | HTTP | Path |
| --- | --- | --- |
| `live.url(wid)` | — | builds the `ws://` / `wss://` URL for `/api/v1/live?world={wid}` |
| `live.connect(wid, options?)` | GET (upgrade) | `/api/v1/live?world={wid}` |

## Orders

`ORDER_NAMES` lists all 39 names, and `OrderRequests` maps each name to its request body type. Every
order returns `PlayerState`.

`accept-trader`, `apply-build-template`, `build`, `cancel-build`, `cancel-command`, `cancel-recruit`,
`cancel-research`, `cancel-scheduled`, `claim-quest`, `clear-build-plan`, `delete-build-template`,
`delete-group`, `delete-read-reports`, `delete-report`, `demolish`, `dodge`, `hide-farm-on-map`,
`intercept`, `mark-all-reports-read`, `mark-reports-read`, `mass-build`, `mass-recruit`, `mint`, `recruit`,
`rename-village`, `research`, `save-build-template`, `save-group`, `schedule-send`, `send`,
`send-farm-template`, `send-template-c`, `set-auto-farm`, `set-build-plan`, `set-farm-filters`,
`set-farm-template`, `snipe`, `trade`, `withdraw-support`.

```ts
// Static, fully typed:
await client.worlds.order(worldId, "build", { villageId, building: "wood" });
await client.orders.build(worldId, { villageId, building: "wood" });

// Dynamic:
for (const name of ORDER_NAMES) {
  await client.orders[name](worldId, bodyFor(name) as never);
}
```

Order refusals use the same `ApiError`: `code: "blocked"` carries `blockers`, rule refusals carry
`code` + `params`, and validation failures carry `code` + `field`.

## Intents (state-changing game endpoints)

Every endpoint that changes a world's state has an intent class. Constructors take only data that is not
already in the `AgentContext` (never the world id or token); `execute(context, options?)` makes the call
with the context's world, client and token and returns the same result as the matching client method.
`ctx.execute(intent, options?)` is the usual entry point: it runs `intent.execute(ctx, options?)` and applies
the response to the context (fresh `PlayerState`, unread reports, cache invalidation).

```ts
import { BuildIntent, RecruitIntent, SetAutoFarmIntent } from "librehold-api";

const build = new BuildIntent({ villageId, building: "wood" });
const state = await ctx.execute(build); // or: await build.execute(ctx)

await ctx.execute(new RecruitIntent({ villageId, unit: "spear", count: 5 }));
await ctx.execute(new SetAutoFarmIntent({ enabled: true })); // omitting villageIds keeps them

// RequestOptions are the second argument of both forms:
await ctx.execute(build, { signal: controller.signal });
await build.execute(ctx, { signal: controller.signal });
```

Order intents extend `OrderIntent<N>` and expose `name` and `body`; every order intent takes only `body`
and resolves to `PlayerState` when executed with a context. `MarkAllReportsReadIntent`,
`DeleteReadReportsIntent` and `SetFarmFiltersIntent` have an all-optional body and default it to `{}`.

### Game-state endpoints

| Endpoint | Intent | Result |
| --- | --- | --- |
| `POST /api/v1/instant/play` | `new InstantPlayIntent()` | `PlayResult` |
| `POST /api/v1/hosted` | `new CreateHostedWorldIntent(form)` | `HostedCard` |
| `POST /api/v1/invites/{code}/join` | `new JoinInviteIntent(code)` | `JoinResult` |
| `POST /api/v1/worlds/{wid}/join` | `new JoinWorldIntent(quadrant?)` | `{ playerId }` |
| `POST /api/v1/worlds/{wid}/leave` | `new LeaveWorldIntent()` | `void` |
| `POST /api/v1/worlds/{wid}/host/start` | `new StartHostedWorldIntent()` | `HostedCard \| null` |
| `POST /api/v1/worlds/{wid}/host/pause` | `new PauseHostedWorldIntent()` | `HostedCard \| null` |
| `POST /api/v1/worlds/{wid}/host/resume` | `new ResumeHostedWorldIntent()` | `HostedCard \| null` |
| `POST /api/v1/worlds/{wid}/host/end` | `new EndHostedWorldIntent()` | `HostedCard \| null` |
| `POST /api/v1/worlds/{wid}/host/kick` | `new KickHostedPlayerIntent(playerId)` | `HostedCard \| null` |
| `POST /api/v1/worlds/{wid}/host/invite` | `new ReplaceInviteCodeIntent()` | `{ inviteCode }` |
| `PATCH /api/v1/worlds/{wid}/host` | `new SetHostJoinRuleIntent(registeredOnly)` | `HostedCard \| null` |
| `POST /api/v1/admin/worlds` | `new AdminCreateWorldIntent(input)` | `{ id }` |
| `PATCH /api/v1/admin/worlds/{wid}` | `new AdminUpdateWorldIntent(patch)` | `void` |
| `POST /api/v1/admin/worlds/{wid}/pause` | `new AdminPauseWorldIntent()` | `void` |
| `POST /api/v1/admin/worlds/{wid}/resume` | `new AdminResumeWorldIntent()` | `void` |

### Order endpoints

Every `POST /api/v1/worlds/{wid}/orders/{name}` (`OrderRequests` holds each body type):

| Order `name` | Intent class | Body type |
| --- | --- | --- |
| `accept-trader` | `AcceptTraderIntent` | `VillageOrderInput` |
| `apply-build-template` | `ApplyBuildTemplateIntent` | `TemplateOrderInput` |
| `build` | `BuildIntent` | `BuildingOrderInput` |
| `cancel-build` | `CancelBuildIntent` | `JobOrderInput` |
| `cancel-command` | `CancelCommandIntent` | `CommandOrderInput` |
| `cancel-recruit` | `CancelRecruitIntent` | `JobOrderInput` |
| `cancel-research` | `CancelResearchIntent` | `JobOrderInput` |
| `cancel-scheduled` | `CancelScheduledIntent` | `IdOrderInput` |
| `claim-quest` | `ClaimQuestIntent` | `ClaimQuestOrderInput` |
| `clear-build-plan` | `ClearBuildPlanIntent` | `VillageOrderInput` |
| `delete-build-template` | `DeleteBuildTemplateIntent` | `IdOrderInput` |
| `delete-group` | `DeleteGroupIntent` | `IdOrderInput` |
| `delete-read-reports` | `DeleteReadReportsIntent` | `AllReportsOrderInput` |
| `delete-report` | `DeleteReportIntent` | `IdOrderInput` |
| `demolish` | `DemolishIntent` | `BuildingOrderInput` |
| `dodge` | `DodgeIntent` | `CommandOrderInput` |
| `hide-farm-on-map` | `HideFarmOnMapIntent` | `HideFarmOrderInput` |
| `intercept` | `InterceptIntent` | `InterceptOrderInput` |
| `mark-all-reports-read` | `MarkAllReportsReadIntent` | `AllReportsOrderInput` |
| `mark-reports-read` | `MarkReportsReadIntent` | `ReadReportsOrderInput` |
| `mass-build` | `MassBuildIntent` | `MassBuildOrderInput` |
| `mass-recruit` | `MassRecruitIntent` | `MassRecruitOrderInput` |
| `mint` | `MintIntent` | `VillageOrderInput` |
| `recruit` | `RecruitIntent` | `RecruitOrderInput` |
| `rename-village` | `RenameVillageIntent` | `RenameVillageOrderInput` |
| `research` | `ResearchIntent` | `ResearchOrderInput` |
| `save-build-template` | `SaveBuildTemplateIntent` | `BuildTemplate` |
| `save-group` | `SaveGroupIntent` | `VillageGroup` |
| `schedule-send` | `ScheduleSendIntent` | `ScheduleSendOrderInput` |
| `send` | `SendIntent` | `SendOrderInput` |
| `send-farm-template` | `SendFarmTemplateIntent` | `FarmSendOrderInput` |
| `send-template-c` | `SendTemplateCIntent` | `SendTemplateCInput` |
| `set-auto-farm` | `SetAutoFarmIntent` | `AutoFarmOrderInput` |
| `set-build-plan` | `SetBuildPlanIntent` | `BuildPlanOrderInput` |
| `set-farm-filters` | `SetFarmFiltersIntent` | `FarmFiltersPatch` |
| `set-farm-template` | `SetFarmTemplateIntent` | `FarmTemplateOrderInput` |
| `snipe` | `SnipeIntent` | `SnipeOrderInput` |
| `trade` | `TradeIntent` | `TradeOrderInput` |
| `withdraw-support` | `WithdrawSupportIntent` | `WithdrawSupportOrderInput` |

### Other mutating endpoints (no intent)

These non-GET endpoints change accounts, reports, or configuration rather than a game world, so they have
no intent class; call them through the client directly:

- Accounts and sessions: `POST /api/v1/auth/register`, `/auth/login`, `/auth/logout`, `/auth/guest`,
  `/auth/claim`, `PATCH /api/v1/me`, `POST /api/v1/admin/accounts/{id}/password`
- Problem reports: `POST /api/v1/reports`, `PATCH /api/v1/admin/reports/{id}`
- Global hosting limits for future worlds: `PUT /api/v1/admin/host-settings`

## Types and conventions

All request and response types are exported from the package root, including `PlayerState`, `Village`,
`CommandView`, `Report`, `WorldConfig`, `HostForm`, `HostedCard`, `SpectatorState`, `PublicWorld`,
`ArchivedGame`, `TimelineFile`, `PublicProfile`, `AdminWorld`, `ProblemReport`, `LiveMessage`, and the
`OrderRequests` map.

- `PlayerId` is a string (`"h1"`, `"bot_0"`, …); `ownerId` is `null` for barbarian villages.
- `UnitCounts` is a partial unit record (zero entries omitted); `Units` and `Buildings` are full records.
- Times are milliseconds. `now` is world time; `serverTime` and wall-clock fields are real time; report
  and news `time` values are world time.
- Gzip-encoded JSON (`/public/games/{ref}/timeline`) is decoded transparently by `fetch`.

## Postman

`postman/` holds an importable Postman project:

- `LibreHold.postman_collection.json` — all 92 HTTP requests (every `/api/v1` route, with the 39 order
  names and 6 host actions expanded, plus token/world variable capture scripts)
- `LibreHold.postman_environment.json` — the `LibreHold Local` environment (`baseUrl`)
- `README.md` — import steps, variables, typical flows and the live WebSocket endpoint details

## Development

```bash
npm install
npm run typecheck   # src + test
npm test            # node:test via tsx
npm run build       # emits dist/ (JS + .d.ts)
```
