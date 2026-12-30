import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AgentContext,
  ApiError,
  BuildIntent,
  DEFAULT_CACHE_TTL_MS,
  DeleteReportIntent,
  MarkAllReportsReadIntent,
  QUESTS,
  QUEST_BY_ID,
  RenameVillageIntent,
  type Account,
  type MapTile,
  type PlayerState,
  type Report,
} from "../src/index.js";
import {
  deferred,
  delay,
  mockFetch,
  type MockResponse,
  type RecordedCall,
} from "./helpers.js";

const WID = 42;
const BASE = "http://example.test";

const baseState: PlayerState = {
  me: "h1",
  worldId: WID,
  worldName: "Test",
  now: 1_000,
  serverTime: 1_000,
  clockOriginLocalMs: 0,
  paused: false,
  config: {} as PlayerState["config"],
  villages: {},
  player: {} as PlayerState["player"],
  players: {},
  commands: [],
  intel: {},
  scheduled: [],
  human: {} as PlayerState["human"],
  unreadReports: 0,
};

function makeState(overrides: Partial<PlayerState> = {}): PlayerState {
  return { ...baseState, ...overrides };
}

function makeReport(id: string, read = false, autoFarm = false): Report {
  return {
    id,
    read,
    ...(autoFarm ? { autoFarm: true } : {}),
  } as unknown as Report;
}

function makeTile(x: number, y: number): MapTile {
  return {
    x,
    y,
    id: `v:${x}:${y}`,
    name: `Village ${x},${y}`,
    ownerId: null,
    points: 10,
  };
}

function pathAndQuery(call: RecordedCall): string {
  const url = new URL(call.url);
  return `${url.pathname}${url.search}`;
}

function ids(reports: readonly Report[]): string[] {
  return reports.map((report) => report.id);
}

describe("AgentContext caching", () => {
  test("getReports caches for one minute by default and shares concurrent calls", async () => {
    let now = 5_000_000;
    const inbox = [makeReport("r1")];
    const mock = mockFetch(() => ({ body: inbox }));
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
      now: () => now,
    });
    await ctx.ready();
    assert.equal(mock.calls.length, 0, "no unread reports means no automatic fetch");

    const [first, second] = await Promise.all([
      ctx.getReports(),
      ctx.getReports(),
    ]);
    assert.deepEqual(first, inbox);
    assert.deepEqual(second, inbox);
    assert.equal(mock.calls.length, 1, "concurrent calls share one request");
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=0`,
    );
    assert.equal(mock.calls[0]!.headers.get("Authorization"), "Bearer tok");

    await ctx.getReports();
    assert.equal(mock.calls.length, 1, "fresh cache serves later calls");

    now += DEFAULT_CACHE_TTL_MS - 1;
    await ctx.getReports();
    assert.equal(mock.calls.length, 1, "still fresh just before one minute");

    now += 1;
    await ctx.getReports();
    assert.equal(mock.calls.length, 2, "expired after one minute");

    assert.equal(DEFAULT_CACHE_TTL_MS, 60 * 1000);
  });

  test("different report queries have separate cache entries", async () => {
    const mock = mockFetch(() => ({ body: [] }));
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    await ctx.getReports({ limit: 20 });
    await ctx.getReports({ limit: 20 });
    assert.equal(mock.calls.length, 1);
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=20`,
    );

    await ctx.getReports({ before: 5000, limit: 20 });
    assert.equal(mock.calls.length, 2);
    assert.equal(
      pathAndQuery(mock.calls[1]!),
      `/api/v1/worlds/${WID}/reports?before=5000&limit=20`,
    );

    // limit 0 and omitted limit both mean the whole inbox.
    await ctx.getReports();
    await ctx.getReports({ limit: 0 });
    assert.equal(mock.calls.length, 3);
    assert.equal(
      pathAndQuery(mock.calls[2]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=0`,
    );
  });

  test("unreadReports > 0 fetches unread reports, caches them, then marks all read", async () => {
    const gate = deferred<MockResponse>();
    const inbox = [
      makeReport("u1"),
      makeReport("r1", true),
      makeReport("auto", false, true),
      makeReport("u2"),
    ];
    const markedState = makeState({ unreadReports: 0, now: 9_999 });
    const mock = mockFetch((call) => {
      if (
        pathAndQuery(call) ===
        `/api/v1/worlds/${WID}/orders/mark-all-reports-read`
      ) {
        return { body: markedState };
      }
      return gate.promise;
    });
    const ctx = new AgentContext("tok", WID, makeState({ unreadReports: 2 }), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });

    // Called before the automatic request has resolved: every call must share it.
    const unread1 = ctx.getUnreadReports();
    const reports = ctx.getReports();
    const unread2 = ctx.getUnreadReports();
    await delay(0);
    assert.equal(mock.calls.length, 1);
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=0`,
    );

    gate.resolve({ status: 200, body: inbox });
    const [u1, all, u2] = await Promise.all([unread1, reports, unread2]);
    await ctx.ready();

    assert.equal(mock.calls.length, 2, "one reports fetch + one mark-all-read order");
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=0`,
    );
    assert.equal(
      pathAndQuery(mock.calls[1]!),
      `/api/v1/worlds/${WID}/orders/mark-all-reports-read`,
    );
    assert.equal(mock.calls[1]!.headers.get("Authorization"), "Bearer tok");
    assert.deepEqual(mock.calls[1]!.body, {});
    assert.deepEqual(u1.map((r) => r.id), ["u1", "u2"]);
    assert.deepEqual(u2.map((r) => r.id), ["u1", "u2"]);
    assert.equal(all.length, 4);
    assert.deepEqual(ctx.player, markedState);
    assert.equal(ctx.player.unreadReports, 0);
    assert.deepEqual(ids(ctx.unreadReports), ["u1", "u2"]);

    // Both the snapshot and the cached (now read) inbox stay available without another request.
    assert.deepEqual(ids(await ctx.getUnreadReports()), ["u1", "u2"]);
    const cachedInbox = await ctx.getReports();
    assert.equal(cachedInbox.length, 4);
    assert.ok(cachedInbox.every((report) => report.read));
    assert.equal(mock.calls.length, 2, "later calls use the cache");
  });

  test("no automatic fetch when unreadReports is 0; later unread triggers fetch and mark", async () => {
    let inbox = [makeReport("u1")];
    let marks = 0;
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/reports?before=0&limit=0`) {
        return { body: inbox };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/mark-all-reports-read`) {
        marks += 1;
        return { body: makeState({ unreadReports: 0 }) };
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState({ unreadReports: 0 }), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.equal(mock.calls.length, 0);
    assert.deepEqual(await ctx.getUnreadReports(), []);
    assert.equal(mock.calls.length, 0, "zero unread returns without a request");

    await ctx.updatePlayerState(makeState({ unreadReports: 1 }));
    assert.equal(mock.calls.length, 2, "reports fetch + mark-all-read");
    assert.equal(marks, 1);
    assert.equal(ctx.player.unreadReports, 0);
    assert.deepEqual(ids(ctx.unreadReports), ["u1"]);

    await ctx.updatePlayerState(makeState({ unreadReports: 0 }));
    assert.deepEqual(ids(ctx.unreadReports), []);
    assert.equal(mock.calls.length, 2, "no calls for a state with zero unread");

    // A new unread report triggers a fresh inbox fetch and another mark-all-read.
    await ctx.updatePlayerState(makeState({ unreadReports: 1 }));
    assert.equal(mock.calls.length, 4);
    assert.equal(marks, 2);
    assert.deepEqual(ids(ctx.unreadReports), ["u1"]);
  });

  test("getMap caches regions and tiles, and invalidation forces a refetch", async () => {
    const regionTiles = [makeTile(0, 0), makeTile(1, 1)];
    const tile = makeTile(5, 6);
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/map?x0=5&y0=6&x1=5&y1=6`) {
        return { body: [tile] };
      }
      if (pq.startsWith(`/api/v1/worlds/${WID}/map?`)) {
        return { body: regionTiles };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/rename-village`) {
        return { body: makeState({ now: 2_000 }) };
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    const [a, b] = await Promise.all([
      ctx.getMap({ x0: 0, y0: 0, x1: 1, y1: 1 }),
      ctx.getMapRegion({ x0: 0, y0: 0, x1: 1, y1: 1 }),
    ]);
    assert.deepEqual(a, regionTiles);
    assert.deepEqual(b, regionTiles);
    assert.equal(mock.calls.length, 1);
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/map?x0=0&y0=0&x1=1&y1=1`,
    );

    await ctx.getMap({ x0: 0, y0: 0, x1: 1, y1: 1 });
    assert.equal(mock.calls.length, 1);

    const [tile1, tile2] = await Promise.all([
      ctx.getMapTile(5, 6),
      ctx.getMapTile(5, 6),
    ]);
    assert.deepEqual(tile1, tile);
    assert.deepEqual(tile2, tile);
    assert.equal(mock.calls.length, 2);
    assert.equal(await ctx.getMapTile(9, 9), undefined);

    // rename-village invalidates cached map regions after executing the order.
    await ctx.execute(
      new RenameVillageIntent({ villageId: "v:1:2", name: "New" }),
    );
    assert.equal(ctx.player.now, 2_000);
    await ctx.getMap({ x0: 0, y0: 0, x1: 1, y1: 1 });
    assert.equal(mock.calls.length, 5, "order + new map request");
  });

  test("ranking, profile, news, farm targets and account are cached per key", async () => {
    const account = { id: 3, username: "ala" } as Account;
    const profileH1 = { player: { id: "h1" } };
    const profileH2 = { player: { id: "h2" } };
    const farmList = { targets: [], hidden: {} };
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/ranking?tab=points`) {
        return { body: [{ id: "points-row" }] };
      }
      if (pq === `/api/v1/worlds/${WID}/ranking?tab=daily`) {
        return { body: [{ id: "daily-row" }] };
      }
      if (pq === `/api/v1/worlds/${WID}/players/h1`) return { body: profileH1 };
      if (pq === `/api/v1/worlds/${WID}/players/h2`) return { body: profileH2 };
      if (pq === `/api/v1/worlds/${WID}/news?limit=50`) {
        return { body: [{ id: "n50" }] };
      }
      if (pq === `/api/v1/worlds/${WID}/news?limit=10`) {
        return { body: [{ id: "n10" }] };
      }
      if (pq === `/api/v1/worlds/${WID}/farm-targets?village=v%3A1%3A2`) {
        return { body: farmList };
      }
      if (pq === `/api/v1/worlds/${WID}/farm-targets`) {
        return { body: farmList };
      }
      if (pq === "/api/v1/me") return { body: account };
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    const [r1, r2] = await Promise.all([
      ctx.getRanking(),
      ctx.getRanking("points"),
    ]);
    assert.deepEqual(r1, [{ id: "points-row" }]);
    assert.deepEqual(r2, [{ id: "points-row" }]);
    assert.equal(mock.calls.length, 1);
    await ctx.getRanking("daily");
    await ctx.getRanking("daily");
    assert.equal(mock.calls.length, 2);

    const [p1, p2] = await Promise.all([
      ctx.getProfile(),
      ctx.getProfile("h1"),
    ]);
    assert.deepEqual(p1, profileH1);
    assert.deepEqual(p2, profileH1);
    assert.equal(mock.calls.length, 3);
    await ctx.getProfile("h2");
    assert.equal(mock.calls.length, 4);

    // Undefined, 0 and >100 limits all normalize to the server default of 50.
    const [n1, n2, n3] = await Promise.all([
      ctx.getNews(),
      ctx.getNews(0),
      ctx.getNews(500),
    ]);
    assert.deepEqual(n1, [{ id: "n50" }]);
    assert.deepEqual(n2, [{ id: "n50" }]);
    assert.deepEqual(n3, [{ id: "n50" }]);
    assert.equal(mock.calls.length, 5);
    await ctx.getNews(10);
    await ctx.getNews(10);
    assert.equal(mock.calls.length, 6);

    const [f1, f2] = await Promise.all([
      ctx.getFarmTargets("v:1:2"),
      ctx.getFarmTargets("v:1:2"),
    ]);
    assert.deepEqual(f1, farmList);
    assert.deepEqual(f2, farmList);
    assert.equal(mock.calls.length, 7);
    await ctx.getFarmTargets();
    assert.equal(mock.calls.length, 8);

    const [a1, a2] = await Promise.all([ctx.getAccount(), ctx.getAccount()]);
    assert.deepEqual(a1, account);
    assert.deepEqual(a2, account);
    assert.equal(mock.calls.length, 9);
    assert.equal(pathAndQuery(mock.calls[8]!), "/api/v1/me");

    // force bypasses a fresh cached value once, then stores the new value.
    await ctx.getRanking("points", { force: true });
    assert.equal(mock.calls.length, 10);
    await ctx.getRanking("points");
    assert.equal(mock.calls.length, 10);
  });

  test("getQuest returns copied quest data by id", async () => {
    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    assert.equal(QUESTS.length, 42);
    assert.deepEqual(ctx.getQuest("wood1"), {
      id: "wood1",
      requires: [],
      reward: { resources: { wood: 60, clay: 40, iron: 20 } },
    });
    assert.equal(ctx.getQuest("wood1"), QUEST_BY_ID["wood1"]);
    assert.equal(ctx.getQuest("loot5000")?.reward.autoFarm, true);
    assert.equal(ctx.getQuest("conquest1")?.reward.buildQueueSlot, true);
    assert.equal(ctx.getQuest("missing"), undefined);
    assert.equal(mock.calls.length, 0);
  });

  test("getAccount uses the supplied account without any request", async () => {
    const account = { id: 3, username: "ala" } as Account;
    const mock = mockFetch(() => ({ body: account }));
    const ctx = new AgentContext("tok", String(WID), makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
      account,
    });
    assert.equal(ctx.worldId, WID);
    assert.deepEqual(await ctx.getAccount(), account);
    assert.equal(mock.calls.length, 0);
  });

  test("TTL can be configured and overridden per call", async () => {
    let now = 0;
    let n = 0;
    const mock = mockFetch(() => ({ body: [{ id: `n${++n}` }] }));
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
      cacheTtlMs: 1_000,
      now: () => now,
    });
    await ctx.ready();

    assert.deepEqual(await ctx.getNews(), [{ id: "n1" }]);
    now = 999;
    assert.deepEqual(await ctx.getNews(), [{ id: "n1" }]);
    now = 1_000;
    assert.deepEqual(await ctx.getNews(), [{ id: "n2" }]);
    assert.equal(mock.calls.length, 2);

    // A forced refresh stores its value with a 5000 ms TTL (until now = 6000).
    assert.deepEqual(
      await ctx.getNews(undefined, { ttlMs: 5_000, force: true }),
      [{ id: "n3" }],
    );
    assert.equal(mock.calls.length, 3);
    now = 2_000;
    assert.deepEqual(await ctx.getNews(), [{ id: "n3" }]);
    assert.equal(mock.calls.length, 3);
    now = 5_999;
    assert.deepEqual(await ctx.getNews(), [{ id: "n3" }]);
    now = 6_000;
    assert.deepEqual(await ctx.getNews(), [{ id: "n4" }]);
    assert.equal(mock.calls.length, 4);

    assert.deepEqual(await ctx.getNews(undefined, { force: true }), [
      { id: "n5" },
    ]);
    assert.equal(mock.calls.length, 5);
  });

  test("failed requests are not cached", async () => {
    let attempt = 0;
    const tile = makeTile(2, 3);
    const mock = mockFetch(() => {
      attempt += 1;
      if (attempt === 1) {
        return { status: 500, body: { error: { code: "internal" } } };
      }
      return { body: [tile] };
    });
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    await assert.rejects(
      () => ctx.getMap({ x0: 2, y0: 3, x1: 2, y1: 3 }),
      (error: unknown) => error instanceof ApiError && error.status === 500,
    );
    assert.deepEqual(await ctx.getMap({ x0: 2, y0: 3, x1: 2, y1: 3 }), [tile]);
    assert.equal(mock.calls.length, 2);
  });

  test("stale context getters refresh PlayerState in the background", async () => {
    let now = 0;
    const initial = makeState({ now: 1_000 });
    const refreshed = makeState({ now: 2_000 });
    const gate = deferred<MockResponse>();
    let stateCalls = 0;
    const mock = mockFetch((call) => {
      if (pathAndQuery(call) === `/api/v1/worlds/${WID}/state`) {
        stateCalls += 1;
        return gate.promise;
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, initial, {
      baseUrl: BASE,
      fetch: mock.fetch,
      cacheTtlMs: 1_000,
      now: () => now,
    });
    await ctx.ready();

    // Fresh cache: no request.
    assert.equal(ctx.player, initial);
    ctx.getMaxBuildingLevel("main");
    ctx.getRequirements("main");
    await delay(0);
    assert.equal(stateCalls, 0);

    now = 999;
    assert.equal(ctx.player, initial);
    await delay(0);
    assert.equal(stateCalls, 0);

    // Stale: return the old snapshot immediately and refresh once in the background.
    now = 1_000;
    assert.equal(ctx.player, initial);
    assert.equal(ctx.unreadReports.length, 0);
    ctx.getMaxBuildingLevel("main");
    ctx.getRequirements("main");
    await delay(0);
    assert.equal(stateCalls, 1);

    gate.resolve({ body: refreshed });
    await ctx.refreshState();
    assert.deepEqual(ctx.player, refreshed);
    assert.equal(stateCalls, 1);

    // The fresh state resets the TTL.
    now = 1_999;
    assert.deepEqual(ctx.player, refreshed);
    await delay(0);
    assert.equal(stateCalls, 1);
  });

  test("stale unreadReports getter also refreshes PlayerState in the background", async () => {
    let now = 0;
    const initial = makeState();
    const refreshed = makeState({ now: 9_000 });
    const mock = mockFetch(() => ({ body: refreshed }));
    const ctx = new AgentContext("tok", WID, initial, {
      baseUrl: BASE,
      fetch: mock.fetch,
      cacheTtlMs: 1_000,
      now: () => now,
    });
    await ctx.ready();

    now = 1_000;
    assert.deepEqual(ctx.unreadReports, []);
    await delay(0);
    assert.equal(mock.calls.length, 1);
    assert.equal(pathAndQuery(mock.calls[0]!), `/api/v1/worlds/${WID}/state`);
    assert.equal(ctx.player.now, 9_000);
  });
});

describe("AgentContext state and intents", () => {
  test("execute applies returned state, fills token, loads unread reports and marks them read", async () => {
    const orderState = makeState({ now: 2_222, serverTime: 2_222, unreadReports: 1 });
    const markedState = makeState({ now: 2_222, serverTime: 3_000, unreadReports: 0 });
    const inbox = [makeReport("new1")];
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/orders/build`) {
        return { body: orderState };
      }
      if (pq === `/api/v1/worlds/${WID}/reports?before=0&limit=0`) {
        return { body: inbox };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/mark-all-reports-read`) {
        return { body: markedState };
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState({ now: 1_000 }), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.equal(mock.calls.length, 0);

    // A stale client token is replaced from the context before executing.
    ctx.client.setToken("stale");
    const result = await ctx.execute(
      new BuildIntent({ villageId: "v:1:2", building: "wood" }),
    );

    assert.deepEqual(result, orderState);
    assert.deepEqual(ctx.player, markedState);
    assert.equal(ctx.player.unreadReports, 0);
    assert.equal(ctx.client.getToken(), "tok");
    assert.deepEqual(ids(ctx.unreadReports), ["new1"]);
    assert.equal(
      mock.calls.length,
      3,
      "order + automatic unread fetch + automatic mark-all-read",
    );
    assert.equal(
      mock.calls[0]!.headers.get("Authorization"),
      "Bearer tok",
    );
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/orders/build`,
    );
    assert.deepEqual(mock.calls[0]!.body, {
      villageId: "v:1:2",
      building: "wood",
    });
    assert.equal(
      pathAndQuery(mock.calls[1]!),
      `/api/v1/worlds/${WID}/reports?before=0&limit=0`,
    );
    assert.equal(
      pathAndQuery(mock.calls[2]!),
      `/api/v1/worlds/${WID}/orders/mark-all-reports-read`,
    );
    assert.deepEqual(mock.calls[2]!.body, {});

    assert.deepEqual(ids(await ctx.getUnreadReports()), ["new1"]);
    assert.ok((await ctx.getReports()).every((report) => report.read));
    assert.equal(mock.calls.length, 3, "auto-fetched reports are cached");

    ctx.setToken("new-token");
    assert.equal(ctx.token, "new-token");
    assert.equal(ctx.client.getToken(), "new-token");
  });

  test("mark-all-reports-read updates cached read flags; other report orders invalidate", async () => {
    let inbox = [makeReport("r1")];
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/reports?before=0&limit=0`) {
        return { body: inbox };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/mark-all-reports-read`) {
        return { body: makeState({ unreadReports: 0 }) };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/delete-report`) {
        return { body: makeState({ unreadReports: 0 }) };
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState({ unreadReports: 0 }), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    assert.deepEqual(await ctx.getReports(), [makeReport("r1")]);
    assert.equal(mock.calls.length, 1);

    await ctx.execute(new MarkAllReportsReadIntent({}));
    assert.equal(ctx.player.unreadReports, 0);
    assert.deepEqual(ids(ctx.unreadReports), []);
    assert.equal(mock.calls.length, 2, "order call only");

    // The cached inbox is updated in place rather than refetched.
    assert.deepEqual(await ctx.getReports(), [makeReport("r1", true)]);
    assert.equal(mock.calls.length, 2);

    inbox = [];
    await ctx.execute(new DeleteReportIntent({ id: "r1" }));
    assert.equal(mock.calls.length, 3, "delete-report order");
    assert.deepEqual(await ctx.getReports(), []);
    assert.equal(mock.calls.length, 4, "delete-report invalidated the reports cache");
    assert.deepEqual(await ctx.getUnreadReports(), []);
    assert.equal(mock.calls.length, 4);
  });

  test("a failed automatic mark-all-read leaves the state unread and retries on the next trigger", async () => {
    let markCalls = 0;
    const inbox = [makeReport("u1")];
    const mock = mockFetch((call) => {
      const pq = pathAndQuery(call);
      if (pq === `/api/v1/worlds/${WID}/reports?before=0&limit=0`) {
        return { body: inbox };
      }
      if (pq === `/api/v1/worlds/${WID}/orders/mark-all-reports-read`) {
        markCalls += 1;
        if (markCalls === 1) {
          return { status: 500, body: { error: { code: "internal" } } };
        }
        return { body: makeState({ unreadReports: 0 }) };
      }
      return { status: 404, body: { error: { code: "notFound" } } };
    });
    const ctx = new AgentContext("tok", WID, makeState({ unreadReports: 1 }), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    assert.equal(ctx.player.unreadReports, 1, "state stays unread after a failed order");
    assert.deepEqual(ids(ctx.unreadReports), ["u1"]);
    assert.equal(mock.calls.length, 2, "reports fetch + failed mark attempt");

    await ctx.updatePlayerState(makeState({ unreadReports: 1 }));
    assert.equal(ctx.player.unreadReports, 0);
    assert.equal(markCalls, 2);
    assert.deepEqual(ids(ctx.unreadReports), ["u1"]);
    assert.equal(
      mock.calls.length,
      3,
      "cached inbox reused; only the mark order retried",
    );
  });

  test("concurrent refreshState calls share one request", async () => {
    const gate = deferred<MockResponse>();
    const mock = mockFetch(() => gate.promise);
    const ctx = new AgentContext("tok", WID, makeState(), {
      baseUrl: BASE,
      fetch: mock.fetch,
    });
    await ctx.ready();

    const p1 = ctx.refreshState();
    const p2 = ctx.refreshState();
    await delay(0);
    assert.equal(mock.calls.length, 1);
    gate.resolve({ body: makeState({ now: 9_999 }) });
    const [s1, s2] = await Promise.all([p1, p2]);
    assert.equal(s1.now, 9_999);
    assert.equal(s2.now, 9_999);
    assert.equal(ctx.player.now, 9_999);
    assert.equal(mock.calls.length, 1);
    assert.equal(
      pathAndQuery(mock.calls[0]!),
      `/api/v1/worlds/${WID}/state`,
    );
  });
});
