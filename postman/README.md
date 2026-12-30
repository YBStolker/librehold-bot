# LibreHold Postman project

Import these two files into Postman (**Import → Files** or drop them onto Postman):

- `LibreHold.postman_collection.json` — every LibreHold `/api/v1` HTTP endpoint as **92 requests**
  - all 49 router routes, with `POST /worlds/{wid}/orders/{name}` expanded to its 39 order names and
    `POST /worlds/{wid}/host/{action}` expanded to its 6 host actions
- `LibreHold.postman_environment.json` — the `LibreHold Local` environment (`baseUrl = http://localhost:8080`)

Select the **LibreHold Local** environment, start the server (`npm run dev:all` or the Go server on
`:8080`), and run the requests.

## Authentication

The collection uses collection-level Bearer auth with `{{token}}`:

- Run **Auth & Account → Register**, **Login**, or **Guest** first. Their test script stores the returned
  token in `{{token}}` (and account id in `{{accountId}}`).
- Protected requests inherit `Authorization: Bearer {{token}}`.
- Public requests and Register/Login/Guest use `No auth`.
- **Logout** clears `{{token}}`.
- For admin requests, log in with the admin account (`admin` / the configured `LH_ADMIN_PASSWORD`).

The server has a CSRF guard on state-changing requests: non-bearer POST/PATCH/PUT requests must carry
`Content-Type: application/json` and an `Origin` whose host equals the server's `Host`. The collection
pre-request script adds `Origin: {{baseUrl}}` to every request, and every request body has an explicit
`Content-Type: application/json` header. If you change `baseUrl`, the `Origin` follows it.

## Variables

Collection variables can be edited in the collection's **Variables** tab (or via the environment):

| Variable | Default | Filled by / notes |
| --- | --- | --- |
| `baseUrl` | `http://localhost:8080` | Environment `LibreHold Local` overrides the collection default |
| `token` | empty | Register / Login / Guest; cleared by Logout |
| `username` | `player_one` | Change before Register (3–24 of `A-Za-z0-9_-`) |
| `password` | `password123` | Password for register/login/claim/reset examples |
| `locale` | `en` | `en` or `pl` |
| `worldId` | `1` | Admin Create world, Instant Play, Create hosted world, Join by invite |
| `playerId` | `h1` | Join world (also used for World player, Kick hosted player) |
| `villageId` | `v:1:2` | Copy one of your village ids from **Worlds & Game → State**; used by all orders |
| `accountId` | `2` | Target for Admin Reset password |
| `reportId` | `1` | Submit report; used by Admin Set report status |
| `inviteCode` | `replace-with-invite-code` | Create hosted world / Replace invite code |
| `gameRef` | `1` | Instant game world id or a player world's results code for public game/timeline |
| `profileUsername` | `admin` | Public profile page |
| `rankingTab` | `points` | `points` \| `villages` \| `od` \| `daily` \| `conquests` |
| `quadrant` | `random` | `random` \| `nw` \| `ne` \| `sw` \| `se` |
| `worldName` | `My World` | Admin Create world |

## Typical flows

**Instant game as a guest**

1. `Auth & Account → Guest` (stores `{{token}}` and `{{accountId}}`)
2. `Instant Games → Play` (stores `{{worldId}}`)
3. `Worlds & Game → State` — copy a village id from `villages` into `{{villageId}}`
4. `Worlds & Game → Orders → build` / `recruit` / `send` / ... — each order returns the fresh
   `PlayerState`
5. `Worlds & Game → Leave world`

**Admin-created long world**

1. Log in as admin (`Auth & Account → Login` after setting `{{username}}`/`{{password}}`)
2. `Admin → Create world` (stores `{{worldId}}`)
3. Run `Auth & Account → Login` as a player (or `Register`/`Guest`)
4. `Worlds & Game → Join world` (stores `{{playerId}}`), then `State` and orders

**Player-hosted world**

1. Log in as a registered account and run `Hosting & Invites → Create hosted world` (stores `{{worldId}}`
   and `{{inviteCode}}`)
2. Other accounts run `Hosting & Invites → Join by invite` (or use `Invite info` to inspect it)
3. Host runs `Start hosted world`, `Pause hosted world`, `Resume hosted world`, `Kick hosted player`,
   `Replace invite code`, `Set host join rule`
4. `Worlds & Game → Watch (host god view)` / `Watch village (host)`
5. `End hosted world`

Notes:

- Orders return `200` with the player's `PlayerState`; refusals are `400` validation (`field` + `code`),
  `409` blocked (`blockers`) or rule refusal (`code` + `params`), `401`/`403`, `423` world paused,
  `410` world ended.
- Placeholder ids in order bodies (`c1`, `b1`, `r1`, `s1`, `tpl1`, `g1`, `rep1`, `q1`, `sched1`,
  `v:3:4`) are examples; replace them with real ids from `State`/`Reports`/`News`.
- The `Orders` folder uses `{{worldId}}` and `{{villageId}}`; change them once and all orders follow.
- Public game timeline is gzip-compressed JSON; Postman decodes it automatically and the test checks
  `v === 1`.

## Live WebSocket endpoint

`GET /api/v1/live?world={wid}` is a WebSocket upgrade endpoint and cannot be represented as a normal
HTTP request in a v2.1 Postman collection. Create it in Postman as a **WebSocket** request:

- URL: `ws://localhost:8080/api/v1/live?world={{worldId}}` (or `wss://` for HTTPS)
- Headers: `Authorization: Bearer {{token}}` (or use the `lh_session` cookie in a browser-style client)
- Query: `world` must be a world the account is a member of; the host of a player world may connect as a
  spectator

Messages received from the server (JSON):

```json
{ "type": "hello", "serverTime": 1766900000000, "worldNow": 420000 }
{ "type": "update", "topics": ["state", "reports"], "villageIds": ["v:1:2"], "serverTime": 1766900001000, "worldNow": 421000 }
{ "type": "ping" }
```

`update.topics` lists what to refetch: `state`, `reports`, `map`, `ranking`, `news`. The server closes
with `4401` (session gone), `4403` (no longer a member/host) or `4408` (too slow).

## What is not in this folder

- `/healthz` (returns plain text `ok`), `/robots.txt`, `/sitemap.xml` and the web pages are not part of
  the JSON API.
- The collection covers every route in `server/internal/adapters/httpapi/router.go`; see the package
  `README.md` for the typed TypeScript client.
