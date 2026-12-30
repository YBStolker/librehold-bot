import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { test } from "node:test";
import { ApiError, createClient } from "../src/index.js";

const account = {
  id: 3,
  username: "ala",
  isAdmin: false,
  isGuest: false,
  locale: "en",
  tutorialDone: false,
};

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text === "" ? undefined : (JSON.parse(text) as unknown);
}

function send(res: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
}

test("real fetch: login, bearer auth, orders, 204, gzip timeline and errors", async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "POST" && url.pathname === "/api/v1/auth/login") {
      const body = (await readJson(req)) as { username?: string; password?: string };
      if (body.username === "ala" && body.password === "long-password") {
        res.setHeader("Set-Cookie", "lh_session=cookie-token; Path=/; HttpOnly");
        send(res, 200, { account, token: "live-token" });
      } else {
        send(res, 401, { error: { code: "badCredentials" } });
      }
      return;
    }
    if (req.headers.authorization !== "Bearer live-token") {
      send(res, 401, { error: { code: "unauthenticated" } });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/v1/me") {
      send(res, 200, account);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/v1/worlds/5/state") {
      send(res, 200, { me: "h3", worldId: 5, worldName: "Test", villages: { "v:1:2": {} } });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/v1/worlds/5/orders/build") {
      const body = (await readJson(req)) as { villageId?: string; building?: string };
      if (body.villageId === "bad") {
        send(res, 409, {
          error: { code: "blocked", blockers: [{ kind: "notOwner" }] },
        });
        return;
      }
      send(res, 200, {
        me: "h3",
        worldId: 5,
        worldName: "Test",
        echo: body,
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/v1/worlds/5/leave") {
      send(res, 204);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/v1/public/games/abc/timeline") {
      const timeline = {
        v: 1,
        mapSize: 40,
        endAt: 3_600_000,
        owners: [{ playerId: "h3", color: "#fff" }],
        barbarians: [[1, 2]],
        events: [[1000, 0, 1, 2, 1]],
      };
      const compressed = gzipSync(Buffer.from(JSON.stringify(timeline)));
      res
        .writeHead(200, {
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
          "Cache-Control": "public, max-age=3600",
        })
        .end(compressed);
      return;
    }
    send(res, 404, { error: { code: "notFound" } });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  const client = createClient({ baseUrl: `http://127.0.0.1:${address.port}` });

  try {
    await assert.rejects(
      () => client.auth.login({ username: "ala", password: "wrong" }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 401 &&
        error.code === "badCredentials",
    );
    assert.equal(client.token, null);

    const session = await client.auth.login({
      username: "ala",
      password: "long-password",
    });
    assert.equal(session.token, "live-token");
    assert.equal(client.token, "live-token");

    const me = await client.auth.me();
    assert.equal(me.username, "ala");

    const world = client.world(5);
    const state = await world.state();
    assert.equal((state as unknown as { me: string }).me, "h3");

    const after = (await world.build({ villageId: "v:1:2", building: "wood" })) as unknown as {
      echo: unknown;
    };
    assert.deepEqual(after.echo, { villageId: "v:1:2", building: "wood" });

    await assert.rejects(
      () => world.build({ villageId: "bad", building: "wood" }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === "blocked" &&
        error.blockers?.[0]?.kind === "notOwner",
    );

    assert.equal(await world.leave(), undefined);

    const timeline = await client.public.timeline("abc");
    assert.equal(timeline.v, 1);
    assert.equal(timeline.barbarians[0]?.[0], 1);
    assert.deepEqual(timeline.events[0]?.slice(0, 2), [1000, 0]);

    await assert.rejects(
      () => client.public.world(999),
      (error: unknown) =>
        error instanceof ApiError && error.status === 404 && error.code === "notFound",
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
