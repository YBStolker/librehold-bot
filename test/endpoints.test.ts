import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createClient, ORDER_NAMES, type LibreholdClient } from "../src/index.js";
import { mockFetch } from "./helpers.js";
import { orderBodies } from "./samples.js";

const WID = 42;
const VID = "v:1:2";

const account = {
  id: 3,
  username: "ala",
  isAdmin: false,
  isGuest: false,
  locale: "en",
  tutorialDone: false,
};

const session = { account, token: "new-token" };

const registerBody = {
  username: "ala",
  password: "long-password",
  passwordConfirm: "long-password",
  locale: "pl" as const,
};

const hostForm = {
  name: "Friday",
  seats: 4,
  bots: 2,
  registeredOnly: true,
};

interface EndpointCase {
  name: string;
  method: string;
  path: string;
  /** Expected JSON body for non-GET methods; defaults to `{}`. */
  body?: unknown;
  status?: number;
  response?: unknown;
  call: (client: LibreholdClient) => Promise<unknown>;
}

const cases: EndpointCase[] = [
  // auth
  {
    name: "auth.register",
    method: "POST",
    path: "/api/v1/auth/register",
    body: registerBody,
    status: 201,
    response: session,
    call: (c) => c.auth.register(registerBody),
  },
  {
    name: "auth.login",
    method: "POST",
    path: "/api/v1/auth/login",
    body: { username: "ala", password: "long-password" },
    response: session,
    call: (c) =>
      c.auth.login({ username: "ala", password: "long-password" }),
  },
  {
    name: "auth.guest",
    method: "POST",
    path: "/api/v1/auth/guest",
    body: { locale: "en" },
    status: 201,
    response: session,
    call: (c) => c.auth.guest({ locale: "en" }),
  },
  {
    name: "auth.claim",
    method: "POST",
    path: "/api/v1/auth/claim",
    body: {
      username: "ala",
      password: "long-password",
      passwordConfirm: "long-password",
    },
    response: account,
    call: (c) =>
      c.auth.claim({
        username: "ala",
        password: "long-password",
        passwordConfirm: "long-password",
      }),
  },
  {
    name: "auth.me",
    method: "GET",
    path: "/api/v1/me",
    response: account,
    call: (c) => c.auth.me(),
  },
  {
    name: "auth.updateMe",
    method: "PATCH",
    path: "/api/v1/me",
    body: { locale: "pl", tutorialDone: true, username: "Gosc_Nowy" },
    response: account,
    call: (c) =>
      c.auth.updateMe({ locale: "pl", tutorialDone: true, username: "Gosc_Nowy" }),
  },
  {
    name: "auth.logout",
    method: "POST",
    path: "/api/v1/auth/logout",
    status: 204,
    call: (c) => c.auth.logout(),
  },

  // public
  {
    name: "public.stats",
    method: "GET",
    path: "/api/v1/public/stats",
    call: (c) => c.public.stats(),
  },
  {
    name: "public.live",
    method: "GET",
    path: "/api/v1/public/live",
    call: (c) => c.public.live(),
  },
  {
    name: "public.worlds",
    method: "GET",
    path: "/api/v1/public/worlds",
    call: (c) => c.public.worlds(),
  },
  {
    name: "public.world",
    method: "GET",
    path: `/api/v1/public/worlds/${WID}`,
    call: (c) => c.public.world(WID),
  },
  {
    name: "public.map",
    method: "GET",
    path: `/api/v1/public/worlds/${WID}/villages`,
    call: (c) => c.public.map(WID),
  },
  {
    name: "public.ranking (default tab)",
    method: "GET",
    path: `/api/v1/public/worlds/${WID}/ranking?tab=points`,
    call: (c) => c.public.ranking(WID),
  },
  {
    name: "public.ranking (daily)",
    method: "GET",
    path: `/api/v1/public/worlds/${WID}/ranking?tab=daily`,
    call: (c) => c.public.ranking(WID, "daily"),
  },
  {
    name: "public.worldPlayer",
    method: "GET",
    path: `/api/v1/public/worlds/${WID}/players/h1`,
    call: (c) => c.public.worldPlayer(WID, "h1"),
  },
  {
    name: "public.game",
    method: "GET",
    path: "/api/v1/public/games/abc123",
    call: (c) => c.public.game("abc123"),
  },
  {
    name: "public.timeline",
    method: "GET",
    path: "/api/v1/public/games/abc123/timeline",
    call: (c) => c.public.timeline("abc123"),
  },
  {
    name: "public.profile",
    method: "GET",
    path: "/api/v1/public/profiles/ala",
    call: (c) => c.public.profile("ala"),
  },

  // instant
  {
    name: "instant.games",
    method: "GET",
    path: "/api/v1/instant/games",
    call: (c) => c.instant.games(),
  },
  {
    name: "instant.play (new game)",
    method: "POST",
    path: "/api/v1/instant/play",
    call: (c) => c.instant.play(),
  },
  {
    name: "instant.play (join game)",
    method: "POST",
    path: "/api/v1/instant/play",
    body: { worldId: WID },
    call: (c) => c.instant.play(WID),
  },

  // hosting
  {
    name: "hosting.create",
    method: "POST",
    path: "/api/v1/hosted",
    body: hostForm,
    status: 201,
    call: (c) => c.hosting.create(hostForm),
  },
  {
    name: "hosting.start",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/start`,
    call: (c) => c.hosting.start(WID),
  },
  {
    name: "hosting.pause",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/pause`,
    call: (c) => c.hosting.pause(WID),
  },
  {
    name: "hosting.resume",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/resume`,
    call: (c) => c.hosting.resume(WID),
  },
  {
    name: "hosting.end",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/end`,
    call: (c) => c.hosting.end(WID),
  },
  {
    name: "hosting.kick",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/kick`,
    body: { playerId: "h1" },
    call: (c) => c.hosting.kick(WID, "h1"),
  },
  {
    name: "hosting.replaceInvite",
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/invite`,
    response: { inviteCode: "newcode" },
    call: (c) => c.hosting.replaceInvite(WID),
  },
  {
    name: "hosting.setJoinRule",
    method: "PATCH",
    path: `/api/v1/worlds/${WID}/host`,
    body: { registeredOnly: true },
    call: (c) => c.hosting.setJoinRule(WID, true),
  },
  {
    name: "hosting.inviteInfo",
    method: "GET",
    path: "/api/v1/public/invites/abc123",
    call: (c) => c.hosting.inviteInfo("abc123"),
  },
  {
    name: "hosting.joinInvite",
    method: "POST",
    path: "/api/v1/invites/abc123/join",
    call: (c) => c.hosting.joinInvite("abc123"),
  },

  // worlds
  {
    name: "worlds.list",
    method: "GET",
    path: "/api/v1/worlds",
    call: (c) => c.worlds.list(),
  },
  {
    name: "worlds.join",
    method: "POST",
    path: `/api/v1/worlds/${WID}/join`,
    body: { quadrant: "nw" },
    call: (c) => c.worlds.join(WID, "nw"),
  },
  {
    name: "worlds.leave",
    method: "POST",
    path: `/api/v1/worlds/${WID}/leave`,
    status: 204,
    call: (c) => c.worlds.leave(WID),
  },
  {
    name: "worlds.state",
    method: "GET",
    path: `/api/v1/worlds/${WID}/state`,
    call: (c) => c.worlds.state(WID),
  },
  {
    name: "worlds.reports",
    method: "GET",
    path: `/api/v1/worlds/${WID}/reports`,
    call: (c) => c.worlds.reports(WID),
  },
  {
    name: "worlds.reports (paged)",
    method: "GET",
    path: `/api/v1/worlds/${WID}/reports?before=1000&limit=20`,
    call: (c) => c.worlds.reports(WID, { before: 1000, limit: 20 }),
  },
  {
    name: "worlds.map",
    method: "GET",
    path: `/api/v1/worlds/${WID}/map?x0=1&y0=2&x1=3&y1=4`,
    call: (c) => c.worlds.map(WID, { x0: 1, y0: 2, x1: 3, y1: 4 }),
  },
  {
    name: "worlds.ranking (default tab)",
    method: "GET",
    path: `/api/v1/worlds/${WID}/ranking?tab=points`,
    call: (c) => c.worlds.ranking(WID),
  },
  {
    name: "worlds.ranking (conquests)",
    method: "GET",
    path: `/api/v1/worlds/${WID}/ranking?tab=conquests`,
    call: (c) => c.worlds.ranking(WID, "conquests"),
  },
  {
    name: "worlds.profile",
    method: "GET",
    path: `/api/v1/worlds/${WID}/players/h1`,
    call: (c) => c.worlds.profile(WID, "h1"),
  },
  {
    name: "worlds.news",
    method: "GET",
    path: `/api/v1/worlds/${WID}/news`,
    call: (c) => c.worlds.news(WID),
  },
  {
    name: "worlds.news (limit)",
    method: "GET",
    path: `/api/v1/worlds/${WID}/news?limit=10`,
    call: (c) => c.worlds.news(WID, 10),
  },
  {
    name: "worlds.farmTargets",
    method: "GET",
    path: `/api/v1/worlds/${WID}/farm-targets`,
    call: (c) => c.worlds.farmTargets(WID),
  },
  {
    name: "worlds.farmTargets (village)",
    method: "GET",
    path: `/api/v1/worlds/${WID}/farm-targets?village=v%3A1%3A2`,
    call: (c) => c.worlds.farmTargets(WID, VID),
  },
  {
    name: "worlds.watch",
    method: "GET",
    path: `/api/v1/worlds/${WID}/watch`,
    call: (c) => c.worlds.watch(WID),
  },
  {
    name: "worlds.watchVillage",
    method: "GET",
    path: `/api/v1/worlds/${WID}/watch/villages/v%3A1%3A2`,
    call: (c) => c.worlds.watchVillage(WID, VID),
  },

  // admin
  {
    name: "admin.accounts",
    method: "GET",
    path: "/api/v1/admin/accounts",
    call: (c) => c.admin.accounts(),
  },
  {
    name: "admin.resetPassword",
    method: "POST",
    path: "/api/v1/admin/accounts/3/password",
    body: { password: "new-password" },
    status: 204,
    call: (c) => c.admin.resetPassword(3, "new-password"),
  },
  {
    name: "admin.worlds",
    method: "GET",
    path: "/api/v1/admin/worlds",
    call: (c) => c.admin.worlds(),
  },
  {
    name: "admin.createWorld",
    method: "POST",
    path: "/api/v1/admin/worlds",
    body: { name: "World", settings: { worldSpeed: 2 } },
    status: 201,
    response: { id: 77 },
    call: (c) =>
      c.admin.createWorld({ name: "World", settings: { worldSpeed: 2 } }),
  },
  {
    name: "admin.updateWorld",
    method: "PATCH",
    path: `/api/v1/admin/worlds/${WID}`,
    body: { settings: { worldSpeed: 2 }, status: "closed" },
    status: 204,
    call: (c) =>
      c.admin.updateWorld(WID, {
        settings: { worldSpeed: 2 },
        status: "closed",
      }),
  },
  {
    name: "admin.pauseWorld",
    method: "POST",
    path: `/api/v1/admin/worlds/${WID}/pause`,
    status: 204,
    call: (c) => c.admin.pauseWorld(WID),
  },
  {
    name: "admin.resumeWorld",
    method: "POST",
    path: `/api/v1/admin/worlds/${WID}/resume`,
    status: 204,
    call: (c) => c.admin.resumeWorld(WID),
  },
  {
    name: "admin.reports",
    method: "GET",
    path: "/api/v1/admin/reports",
    call: (c) => c.admin.reports(),
  },
  {
    name: "admin.setReportStatus",
    method: "PATCH",
    path: "/api/v1/admin/reports/5",
    body: { status: "read" },
    status: 204,
    call: (c) => c.admin.setReportStatus(5, "read"),
  },
  {
    name: "admin.hostSettings",
    method: "GET",
    path: "/api/v1/admin/host-settings",
    call: (c) => c.admin.hostSettings(),
  },
  {
    name: "admin.setHostSettings",
    method: "PUT",
    path: "/api/v1/admin/host-settings",
    body: { maxSeats: 8, maxBots: 3 },
    call: (c) => c.admin.setHostSettings({ maxSeats: 8, maxBots: 3 }),
  },

  // reports
  {
    name: "reports.submit",
    method: "POST",
    path: "/api/v1/reports",
    body: {
      kind: "bug",
      text: "The map stays black after login.",
      worldId: WID,
    },
    status: 201,
    response: { id: 9 },
    call: (c) =>
      c.reports.submit({
        kind: "bug",
        text: "The map stays black after login.",
        worldId: WID,
      }),
  },
];

describe("every REST endpoint", () => {
  for (const endpoint of cases) {
    test(endpoint.name, async () => {
      const mock = mockFetch(() => ({
        status: endpoint.status ?? 200,
        body: endpoint.response ?? (endpoint.status === 204 ? undefined : {}),
      }));
      const client = createClient({
        baseUrl: "http://example.test/",
        token: "tok",
        fetch: mock.fetch,
      });

      const result = await endpoint.call(client);

      assert.equal(mock.calls.length, 1);
      const call = mock.calls[0]!;
      assert.equal(call.method, endpoint.method, "method");
      assert.equal(call.url, `http://example.test${endpoint.path}`, "url");
      assert.equal(call.headers.get("Authorization"), "Bearer tok");
      if (endpoint.method === "GET") {
        assert.equal(call.body, undefined, "GET has no body");
      } else {
        assert.equal(
          call.headers.get("Content-Type"),
          "application/json",
          "JSON content type",
        );
        assert.deepEqual(call.body, endpoint.body ?? {}, "JSON body");
      }
      if (endpoint.status === 204) {
        assert.equal(result, undefined, "204 returns undefined");
      } else {
        assert.deepEqual(result, endpoint.response ?? {}, "decoded body");
      }
    });
  }
});

describe("every order endpoint", () => {
  test("order list has 39 sorted names, each with a test body", () => {
    assert.equal(ORDER_NAMES.length, 39);
    assert.deepEqual([...ORDER_NAMES], [...ORDER_NAMES].sort());
    assert.deepEqual(Object.keys(orderBodies).sort(), [...ORDER_NAMES]);
  });

  test("client.orders.<name>(worldId, body) hits the order route", async () => {
    for (const name of ORDER_NAMES) {
      const mock = mockFetch(() => ({
        status: 200,
        body: { me: "h1" },
      }));
      const client = createClient({
        baseUrl: "http://example.test",
        token: "tok",
        fetch: mock.fetch,
      });
      const body = orderBodies[name];
      const result = await client.orders[name](WID, body as never);
      assert.equal(mock.calls.length, 1, name);
      const call = mock.calls[0]!;
      assert.equal(call.method, "POST", name);
      assert.equal(
        call.url,
        `http://example.test/api/v1/worlds/${WID}/orders/${name}`,
        name,
      );
      assert.deepEqual(call.body, body, name);
      assert.deepEqual(result, { me: "h1" }, name);
    }
  });

  test("client.world(id) binds orders, generic order and world reads", async () => {
    const mock = mockFetch(() => ({ status: 200, body: { ok: true } }));
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      fetch: mock.fetch,
    });
    const world = client.world(WID);

    const state = await world.state();
    const built = await world.build({ villageId: VID, building: "wood" });
    const renamed = await world.order("rename-village", {
      villageId: VID,
      name: "New Name",
    });
    await world.leave();

    assert.equal(world.id, WID);
    assert.deepEqual(state, { ok: true });
    assert.deepEqual(built, { ok: true });
    assert.deepEqual(renamed, { ok: true });
    assert.deepEqual(
      mock.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`),
      [
        `GET /api/v1/worlds/${WID}/state`,
        `POST /api/v1/worlds/${WID}/orders/build`,
        `POST /api/v1/worlds/${WID}/orders/rename-village`,
        `POST /api/v1/worlds/${WID}/leave`,
      ],
    );
    assert.deepEqual(mock.calls[1]!.body, { villageId: VID, building: "wood" });
    assert.deepEqual(mock.calls[2]!.body, {
      villageId: VID,
      name: "New Name",
    });
    // Every bound order is callable both directly and through `.orders`.
    for (const name of ORDER_NAMES) {
      assert.equal(typeof world.orders[name], "function", name);
      assert.equal(
        typeof (world as unknown as Record<string, unknown>)[name],
        "function",
        name,
      );
    }
  });

  test("session delegates every in-world read to its world id", async () => {
    const mock = mockFetch(() => ({ status: 200, body: {} }));
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      fetch: mock.fetch,
    });
    const world = client.world(WID);
    await world.reports({ limit: 5 });
    await world.map({ x0: 0, y0: 0, x1: 1, y1: 1 });
    await world.ranking("od");
    await world.profile("h1");
    await world.news(7);
    await world.farmTargets(VID);
    await world.watch();
    await world.watchVillage(VID);

    assert.deepEqual(
      mock.calls.map((c) => new URL(c.url).pathname + new URL(c.url).search),
      [
        `/api/v1/worlds/${WID}/reports?limit=5`,
        `/api/v1/worlds/${WID}/map?x0=0&y0=0&x1=1&y1=1`,
        `/api/v1/worlds/${WID}/ranking?tab=od`,
        `/api/v1/worlds/${WID}/players/h1`,
        `/api/v1/worlds/${WID}/news?limit=7`,
        `/api/v1/worlds/${WID}/farm-targets?village=v%3A1%3A2`,
        `/api/v1/worlds/${WID}/watch`,
        `/api/v1/worlds/${WID}/watch/villages/v%3A1%3A2`,
      ],
    );
  });

  test("url parameters are percent-encoded", async () => {
    const mock = mockFetch(() => ({ status: 200, body: {} }));
    const client = createClient({
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await client.public.worldPlayer(WID, "h 1/2");
    await client.public.game("a/b c");
    await client.public.timeline("a/b c");
    await client.public.profile("Jan Kowalski");
    await client.worlds.profile(WID, "h 1/2");
    await client.worlds.watchVillage(WID, "v:1:2");
    await client.hosting.inviteInfo("code+/=");
    await client.hosting.joinInvite("code+/=");

    assert.deepEqual(
      mock.calls.map((c) => new URL(c.url).pathname),
      [
        `/api/v1/public/worlds/${WID}/players/h%201%2F2`,
        "/api/v1/public/games/a%2Fb%20c",
        "/api/v1/public/games/a%2Fb%20c/timeline",
        "/api/v1/public/profiles/Jan%20Kowalski",
        `/api/v1/worlds/${WID}/players/h%201%2F2`,
        `/api/v1/worlds/${WID}/watch/villages/v%3A1%3A2`,
        "/api/v1/public/invites/code%2B%2F%3D",
        "/api/v1/invites/code%2B%2F%3D/join",
      ],
    );
  });

  test("join defaults to the random quadrant", async () => {
    const mock = mockFetch(() => ({ status: 200, body: { playerId: "h1" } }));
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      fetch: mock.fetch,
    });
    const result = await client.worlds.join(WID);
    assert.deepEqual(result, { playerId: "h1" });
    assert.deepEqual(mock.calls[0]!.body, { quadrant: "random" });
  });
});
