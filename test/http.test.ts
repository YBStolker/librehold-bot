import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ApiError, createClient, isApiError } from "../src/index.js";
import { mockFetch } from "./helpers.js";

const account = {
  id: 1,
  username: "ala",
  isAdmin: false,
  isGuest: false,
  locale: "en",
  tutorialDone: false,
};

describe("client configuration", () => {
  test("defaults to http://localhost:8080", async () => {
    const mock = mockFetch(() => ({ body: {} }));
    const client = createClient({ fetch: mock.fetch });
    await client.public.stats();
    assert.equal(mock.calls[0]!.url, "http://localhost:8080/api/v1/public/stats");
  });

  test("trims trailing slashes and keeps an explicit empty baseUrl relative", async () => {
    const absolute = mockFetch(() => ({ body: {} }));
    await createClient({
      baseUrl: "https://game.example/base///",
      fetch: absolute.fetch,
    }).public.stats();
    assert.equal(
      absolute.calls[0]!.url,
      "https://game.example/base/api/v1/public/stats",
    );

    const relative = mockFetch(() => ({ body: {} }));
    await createClient({ baseUrl: "", fetch: relative.fetch }).public.stats();
    assert.equal(relative.calls[0]!.url, "/api/v1/public/stats");
  });

  test("adds Origin on anonymous state-changing requests for the CSRF guard", async () => {
    const mock = mockFetch((call) => {
      if (call.url.endsWith("/auth/login")) {
        return { body: { account, token: "tok" } };
      }
      return { body: account };
    });
    const client = createClient({
      baseUrl: "https://game.example/lh/",
      fetch: mock.fetch,
    });

    await client.auth.login({ username: "ala", password: "long-password" });
    assert.equal(mock.calls[0]!.headers.get("Origin"), "https://game.example");
    assert.equal(
      mock.calls[0]!.headers.get("Content-Type"),
      "application/json",
    );

    // With a bearer token the guard is bypassed by Authorization instead.
    await client.auth.updateMe({ tutorialDone: true });
    assert.equal(mock.calls[1]!.headers.get("Authorization"), "Bearer tok");
    assert.equal(mock.calls[1]!.headers.get("Origin"), null);

    // An explicit Origin is respected.
    const mock2 = mockFetch(() => ({ body: { account, token: "tok" } }));
    const custom = createClient({
      baseUrl: "http://localhost:8080",
      headers: { Origin: "http://custom.test" },
      fetch: mock2.fetch,
    });
    await custom.auth.guest();
    assert.equal(mock2.calls[0]!.headers.get("Origin"), "http://custom.test");
  });

  test("merges base and per-request headers and forwards the abort signal", async () => {
    const mock = mockFetch(() => ({ body: {} }));
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      headers: { "X-Client": "bot", "X-Override": "base" },
      fetch: mock.fetch,
    });
    const controller = new AbortController();
    await client.public.stats({
      headers: { "X-Override": "request", "X-Extra": "1" },
      signal: controller.signal,
    });
    const call = mock.calls[0]!;
    assert.equal(call.headers.get("X-Client"), "bot");
    assert.equal(call.headers.get("X-Override"), "request");
    assert.equal(call.headers.get("X-Extra"), "1");
    assert.equal(call.headers.get("Authorization"), "Bearer tok");
    assert.equal(call.signal, controller.signal);
  });
});

describe("session token handling", () => {
  test("register, login and guest store their token; logout clears it", async () => {
    const mock = mockFetch((call) => {
      if (call.url.endsWith("/auth/register")) {
        return { status: 201, body: { account, token: "register-token" } };
      }
      if (call.url.endsWith("/auth/login")) {
        return { status: 200, body: { account, token: "login-token" } };
      }
      if (call.url.endsWith("/auth/guest")) {
        return { status: 201, body: { account, token: "guest-token" } };
      }
      if (call.url.endsWith("/auth/logout")) {
        return { status: 204 };
      }
      return { status: 200, body: account };
    });
    const client = createClient({
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    assert.equal(client.token, null);

    const registered = await client.auth.register({
      username: "ala",
      password: "long-password",
      passwordConfirm: "long-password",
    });
    assert.equal(registered.token, "register-token");
    assert.equal(client.token, "register-token");
    assert.equal(client.http.getToken(), "register-token");
    assert.equal(mock.calls[0]!.headers.get("Authorization"), null);
    assert.equal(mock.calls[0]!.credentials, "same-origin");

    await client.auth.me();
    assert.equal(mock.calls[1]!.headers.get("Authorization"), "Bearer register-token");
    assert.equal(mock.calls[1]!.credentials, "omit");

    const loggedIn = await client.auth.login({
      username: "ala",
      password: "long-password",
    });
    assert.equal(loggedIn.token, "login-token");
    assert.equal(client.token, "login-token");

    const guest = await client.auth.guest();
    assert.equal(guest.token, "guest-token");
    assert.equal(client.token, "guest-token");

    await client.auth.logout();
    const logoutCall = mock.calls[4]!;
    assert.equal(logoutCall.url, "http://example.test/api/v1/auth/logout");
    assert.equal(logoutCall.headers.get("Authorization"), "Bearer guest-token");
    assert.equal(client.token, null);

    await client.auth.me();
    assert.equal(mock.calls[5]!.headers.get("Authorization"), null);
    assert.equal(mock.calls[5]!.credentials, "same-origin");
  });

  test("with autoToken off the caller owns the token", async () => {
    const mock = mockFetch((call) => {
      if (call.url.includes("/auth/")) {
        return { status: 200, body: { account, token: "issued" } };
      }
      return { status: 204 };
    });
    const client = createClient({
      baseUrl: "http://example.test",
      token: "manual",
      autoToken: false,
      fetch: mock.fetch,
    });
    await client.auth.login({ username: "ala", password: "long-password" });
    assert.equal(client.token, "manual");
    await client.auth.logout();
    assert.equal(client.token, "manual");
    assert.equal(mock.calls[1]!.headers.get("Authorization"), "Bearer manual");
  });

  test("setToken switches between bearer and cookie credentials", async () => {
    const mock = mockFetch(() => ({ status: 200, body: account }));
    const client = createClient({
      baseUrl: "http://example.test",
      credentials: "include",
      fetch: mock.fetch,
    });
    await client.auth.me();
    assert.equal(mock.calls[0]!.headers.get("Authorization"), null);
    assert.equal(mock.calls[0]!.credentials, "include");

    client.setToken("abc");
    await client.auth.me();
    assert.equal(mock.calls[1]!.headers.get("Authorization"), "Bearer abc");
    assert.equal(mock.calls[1]!.credentials, "omit");

    client.token = null;
    await client.auth.me();
    assert.equal(mock.calls[2]!.headers.get("Authorization"), null);
    assert.equal(mock.calls[2]!.credentials, "include");
  });
});

describe("error handling", () => {
  test("maps a blocked order to ApiError with blockers", async () => {
    const mock = mockFetch(() => ({
      status: 409,
      body: {
        error: {
          code: "blocked",
          blockers: [{ kind: "notEnough", unit: "spear", have: 2 }],
        },
      },
    }));
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      fetch: mock.fetch,
    });
    await assert.rejects(
      () => client.worlds.order(1, "send", {
        originId: "v:1:2",
        x: 3,
        y: 4,
        units: { spear: 10 },
        type: "attack",
      }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.ok(error instanceof Error);
        assert.ok(isApiError(error));
        assert.equal(error.name, "ApiError");
        assert.equal(error.status, 409);
        assert.equal(error.code, "blocked");
        assert.deepEqual(error.blockers, [
          { kind: "notEnough", unit: "spear", have: 2 },
        ]);
        assert.equal(error.params, undefined);
        assert.equal(error.field, undefined);
        return true;
      },
    );
  });

  test("maps validation, rule and auth errors with their details", async () => {
    const responses = [
      {
        status: 400,
        body: { error: { code: "passwordShort", field: "password" } },
      },
      {
        status: 409,
        body: { error: { code: "notEnough", params: { unit: "spear", have: 2 } } },
      },
      { status: 401, body: { error: { code: "badCredentials" } } },
      { status: 403, body: { error: { code: "notMember" } } },
      { status: 404, body: { error: { code: "notFound" } } },
      { status: 423, body: { error: { code: "worldPaused" } } },
      { status: 429, body: { error: { code: "tooFast" } } },
      { status: 500, body: { error: { code: "internal" } } },
    ];
    let index = 0;
    const mock = mockFetch(() => responses[index++]!);
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      fetch: mock.fetch,
    });
    const thrown: ApiError[] = [];
    for (let i = 0; i < responses.length; i++) {
      try {
        await client.public.stats();
        assert.fail("expected the request to fail");
      } catch (error) {
        assert.ok(error instanceof ApiError);
        thrown.push(error);
      }
    }
    assert.deepEqual(
      thrown.map((e) => [e.status, e.code]),
      [
        [400, "passwordShort"],
        [409, "notEnough"],
        [401, "badCredentials"],
        [403, "notMember"],
        [404, "notFound"],
        [423, "worldPaused"],
        [429, "tooFast"],
        [500, "internal"],
      ],
    );
    assert.equal(thrown[0]!.field, "password");
    assert.deepEqual(thrown[1]!.params, { unit: "spear", have: 2 });
  });

  test("reports network failures as status 0 / network with a cause", async () => {
    const cause = new TypeError("fetch failed");
    const client = createClient({
      baseUrl: "http://example.test",
      fetch: async () => {
        throw cause;
      },
    });
    await assert.rejects(
      () => client.public.stats(),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 0);
        assert.equal(error.code, "network");
        assert.equal(error.cause, cause);
        return true;
      },
    );
  });

  test("treats a non-JSON error response as internal and non-JSON 200 as invalidResponse", async () => {
    const errorClient = createClient({
      baseUrl: "http://example.test",
      fetch: async () => new Response("<html>bad gateway</html>", { status: 502 }),
    });
    await assert.rejects(
      () => errorClient.public.stats(),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 502);
        assert.equal(error.code, "internal");
        return true;
      },
    );

    const badOkClient = createClient({
      baseUrl: "http://example.test",
      fetch: async () => new Response("not json", { status: 200 }),
    });
    await assert.rejects(
      () => badOkClient.public.stats(),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 200);
        assert.equal(error.code, "invalidResponse");
        return true;
      },
    );
  });

  test("calls onUnauthenticated only for a 401 unauthenticated", async () => {
    let calls = 0;
    let next = { status: 401, body: { error: { code: "badCredentials" } } };
    const mock = mockFetch(() => next);
    const client = createClient({
      baseUrl: "http://example.test",
      fetch: mock.fetch,
      onUnauthenticated: () => {
        calls += 1;
      },
    });
    await assert.rejects(() => client.auth.login({ username: "ala", password: "x" }));
    assert.equal(calls, 0);

    next = { status: 401, body: { error: { code: "unauthenticated" } } };
    await assert.rejects(
      () => client.auth.me(),
      (error: unknown) => error instanceof ApiError && error.code === "unauthenticated",
    );
    assert.equal(calls, 1);
  });

  test("throws when no fetch implementation is available", () => {
    const original = globalThis.fetch;
    try {
      // The constructor falls back to globalThis.fetch, so hide it for this test.
      Object.defineProperty(globalThis, "fetch", {
        value: undefined,
        configurable: true,
        writable: true,
      });
      assert.throws(() => createClient({ baseUrl: "http://example.test" }), /No fetch/);
    } finally {
      Object.defineProperty(globalThis, "fetch", {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  });
});
