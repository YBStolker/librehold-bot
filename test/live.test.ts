import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { Duplex } from "node:stream";
import { describe, test } from "node:test";
import {
  createClient,
  LIVE_CLOSE,
  type LiveCloseInfo,
  type LiveConnection,
  type LiveHelloMessage,
  type LiveMessage,
  type LiveUpdateMessage,
  type LiveWebSocketOptions,
  type WebSocketLike,
} from "../src/index.js";
import { delay } from "./helpers.js";

class FakeSocket implements WebSocketLike {
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null =
    null;
  closedWith: { code?: number; reason?: string } | undefined;

  constructor(
    readonly url: string,
    readonly options: LiveWebSocketOptions,
  ) {}

  close(code?: number, reason?: string): void {
    this.closedWith = { code, reason };
  }

  open(): void {
    this.onopen?.({});
  }

  message(data: unknown): void {
    this.onmessage?.({ data });
  }

  error(event: unknown = { type: "error" }): void {
    this.onerror?.(event);
  }

  serverClose(code: number, reason = ""): void {
    this.onclose?.({ code, reason });
  }
}

class FakeSockets {
  readonly sockets: FakeSocket[] = [];

  factory = (url: string, options: LiveWebSocketOptions): FakeSocket => {
    const socket = new FakeSocket(url, options);
    this.sockets.push(socket);
    return socket;
  };

  get latest(): FakeSocket {
    const socket = this.sockets.at(-1);
    assert.ok(socket, "expected a socket to have been created");
    return socket;
  }
}

const hello: LiveHelloMessage = {
  type: "hello",
  serverTime: 1_700_000_000_000,
  worldNow: 42_000,
};

const update: LiveUpdateMessage = {
  type: "update",
  topics: ["state", "reports"],
  villageIds: ["v:1:2"],
  serverTime: 1_700_000_001_000,
  worldNow: 43_000,
};

describe("live URL", () => {
  test("derives ws/wss URLs and keeps a base path prefix", () => {
    const httpClient = createClient({ baseUrl: "http://localhost:8080" });
    assert.equal(
      httpClient.live.url(7),
      "ws://localhost:8080/api/v1/live?world=7",
    );
    const httpsClient = createClient({
      baseUrl: "https://game.example/lh/",
    });
    assert.equal(
      httpsClient.live.url(7),
      "wss://game.example/lh/api/v1/live?world=7",
    );
  });

  test("rejects a relative baseUrl outside a browser", () => {
    const client = createClient({ baseUrl: "" });
    assert.throws(() => client.live.url(7), /absolute baseUrl/);
  });
});

describe("live connection", () => {
  test("sends the bearer token and handshake headers through the factory", () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });
    const connection = client.live.connect(7);
    assert.equal(fake.sockets.length, 1);
    const socket = fake.latest;
    assert.equal(socket.url, "ws://example.test/api/v1/live?world=7");
    assert.deepEqual(socket.options.headers, { Authorization: "Bearer tok" });
    connection.close();

    const fake2 = new FakeSockets();
    const cookieClient = createClient({
      baseUrl: "http://example.test",
      fetch: async () => new Response("{}"),
      webSocket: fake2.factory,
    });
    const c2 = cookieClient.live.connect(7, {
      headers: { Cookie: "lh_session=cookie-token", "X-Test": "1" },
      protocols: "chat",
    });
    assert.deepEqual(fake2.latest.options.headers, {
      Cookie: "lh_session=cookie-token",
      "X-Test": "1",
    });
    assert.equal(fake2.latest.options.protocols, "chat");
    c2.close();
  });

  test("dispatches hello, update and ping, and reports bad messages", () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });
    const messages: LiveMessage[] = [];
    const hellos: LiveHelloMessage[] = [];
    const updates: LiveUpdateMessage[] = [];
    const closes: LiveCloseInfo[] = [];
    const errors: unknown[] = [];
    let opens = 0;

    const connection = client.live.connect(7, {
      onOpen: () => {
        opens += 1;
      },
      onMessage: (m) => messages.push(m),
      onHello: (m) => hellos.push(m),
      onUpdate: (m) => updates.push(m),
      onClose: (info) => closes.push(info),
      onError: (error) => errors.push(error),
    });
    const socket = fake.latest;
    assert.equal(connection.closed, false);
    socket.open();
    assert.equal(opens, 1);
    socket.message(JSON.stringify(hello));
    socket.message(JSON.stringify(update));
    socket.message(JSON.stringify({ type: "ping" }));
    socket.message("not json");
    socket.message(JSON.stringify({ type: "mystery" }));
    socket.message(JSON.stringify({ type: "hello", serverTime: "soon" }));
    socket.error({ type: "error" });

    assert.deepEqual(hellos, [hello]);
    assert.deepEqual(updates, [update]);
    assert.deepEqual(messages, [
      hello,
      update,
      { type: "ping" },
    ]);
    assert.equal(errors.length, 4);

    connection.close(1000, "done");
    assert.equal(connection.closed, true);
    assert.deepEqual(socket.closedWith, { code: 1000, reason: "done" });
    assert.deepEqual(closes, [
      { code: 1000, reason: "done", willReconnect: false },
    ]);

    // A late server close after manual close is ignored.
    socket.serverClose(1006, "late");
    assert.equal(closes.length, 1);

    // Closing again is a no-op.
    connection.close();
    assert.equal(closes.length, 1);
  });

  test("reconnects with backoff, resets it on hello, and stops on manual close", async () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });
    const closes: LiveCloseInfo[] = [];
    const connection = client.live.connect(7, {
      backoffMs: [5, 20],
      onClose: (info) => closes.push(info),
    });

    // First disconnect right after hello: delay is the first backoff (5ms).
    fake.latest.message(JSON.stringify(hello));
    fake.latest.serverClose(1006, "gone");
    assert.equal(fake.sockets.length, 1);
    await delay(20);
    assert.equal(fake.sockets.length, 2);

    // Second disconnect without a hello: delay moves to the second backoff (20ms).
    fake.latest.serverClose(1006, "still gone");
    await delay(10);
    assert.equal(fake.sockets.length, 2);
    await delay(25);
    assert.equal(fake.sockets.length, 3);

    // A hello resets the backoff to the first delay.
    fake.latest.message(JSON.stringify(hello));
    fake.latest.serverClose(1006, "reset");
    await delay(20);
    assert.equal(fake.sockets.length, 4);

    // Manual close cancels the next reconnect.
    connection.close();
    await delay(40);
    assert.equal(fake.sockets.length, 4);
    assert.equal(connection.closed, true);
    assert.deepEqual(
      closes.map((c) => [c.code, c.reason, c.willReconnect]),
      [
        [1006, "gone", true],
        [1006, "still gone", true],
        [1006, "reset", true],
        [1000, "", false],
      ],
    );
  });

  test("stops on 4401 unauthenticated and 4403 not a member", async () => {
    for (const code of [LIVE_CLOSE.unauthenticated, LIVE_CLOSE.notMember]) {
      const fake = new FakeSockets();
      const client = createClient({
        baseUrl: "http://example.test",
        token: "tok",
        webSocket: fake.factory,
      });
      const closes: LiveCloseInfo[] = [];
      const connection = client.live.connect(7, {
        backoffMs: [1],
        onClose: (info) => closes.push(info),
      });
      fake.latest.serverClose(code, "bye");
      assert.equal(connection.closed, true);
      assert.deepEqual(closes, [{ code, reason: "bye", willReconnect: false }]);
      await delay(15);
      assert.equal(fake.sockets.length, 1);
    }
  });

  test("does not reconnect when autoReconnect is false", async () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });
    const closes: LiveCloseInfo[] = [];
    const connection = client.live.connect(7, {
      autoReconnect: false,
      backoffMs: [1],
      onClose: (info) => closes.push(info),
    });
    fake.latest.serverClose(1006, "gone");
    assert.equal(connection.closed, true);
    assert.deepEqual(closes, [
      { code: 1006, reason: "gone", willReconnect: false },
    ]);
    await delay(15);
    assert.equal(fake.sockets.length, 1);
  });

  test("a factory failure is reported and retried", async () => {
    let calls = 0;
    const fake = new FakeSockets();
    const errors: unknown[] = [];
    const closes: LiveCloseInfo[] = [];
    const client = createClient({
      baseUrl: "http://example.test",
      fetch: async () => new Response("{}"),
      webSocket: (url, options) => {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return fake.factory(url, options);
      },
    });
    const connection = client.live.connect(7, {
      backoffMs: [5],
      onError: (error) => errors.push(error),
      onClose: (info) => closes.push(info),
    });
    assert.equal(connection.closed, false);
    assert.equal(errors.length, 1);
    assert.match(String(errors[0]), /boom/);
    assert.deepEqual(closes, [
      { code: 1006, reason: "connect failed", willReconnect: true },
    ]);
    assert.equal(fake.sockets.length, 0);

    await delay(20);
    assert.equal(calls, 2);
    assert.equal(fake.sockets.length, 1);
    connection.close();
  });

  test("closing inside onClose prevents a scheduled reconnect", async () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });
    let connection: LiveConnection | undefined;
    connection = client.live.connect(7, {
      backoffMs: [5],
      onClose: (info) => {
        if (info.willReconnect) connection?.close();
      },
    });
    fake.latest.serverClose(1006, "gone");
    assert.equal(connection?.closed, true);
    await delay(20);
    assert.equal(fake.sockets.length, 1);
  });

  test("honours an AbortSignal", () => {
    const fake = new FakeSockets();
    const client = createClient({
      baseUrl: "http://example.test",
      token: "tok",
      webSocket: fake.factory,
    });

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const refused = client.live.connect(7, {
      signal: alreadyAborted.signal,
    });
    assert.equal(refused.closed, true);
    assert.equal(fake.sockets.length, 0);

    const controller = new AbortController();
    const closes: LiveCloseInfo[] = [];
    const connection = client.live.connect(7, {
      signal: controller.signal,
      onClose: (info) => closes.push(info),
    });
    controller.abort();
    assert.equal(connection.closed, true);
    assert.deepEqual(fake.latest.closedWith, { code: 1000, reason: "aborted" });
    assert.deepEqual(closes, [
      { code: 1000, reason: "aborted", willReconnect: false },
    ]);
  });

  test("the default Node WebSocket sends the bearer header and reads server frames", async () => {
    const seenHeaders: Record<string, string | string[] | undefined> = {};
    const frame = (opcode: number, payload: Buffer): Buffer => {
      assert.ok(payload.length < 126);
      return Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]);
    };
    const text = (value: unknown): Buffer =>
      frame(0x1, Buffer.from(JSON.stringify(value), "utf8"));

    let upgradedSocket: Duplex | undefined;
    const server = createServer();
    server.on("upgrade", (req, socket) => {
      upgradedSocket = socket;
      socket.on("error", () => undefined);
      seenHeaders.authorization = req.headers.authorization;
      seenHeaders.cookie = req.headers.cookie;
      const key = req.headers["sec-websocket-key"];
      assert.equal(typeof key, "string");
      const accept = createHash("sha1")
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      socket.write(text(hello));
      socket.write(text(update));
      const closePayload = Buffer.alloc(2);
      closePayload.writeUInt16BE(LIVE_CLOSE.unauthenticated, 0);
      setTimeout(() => {
        socket.end(frame(0x8, closePayload));
      }, 25);
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address !== null && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const client = createClient({
        baseUrl,
        token: "sock-token",
        // Extra headers exercise the Node WebSocketInit path alongside the bearer token.
        headers: { "X-Ignored-For-Ws": "1" },
      });
      const messages: LiveMessage[] = [];
      const closes: LiveCloseInfo[] = [];
      const errors: unknown[] = [];
      const closed = new Promise<void>((resolve) => {
        const connection = client.live.connect(7, {
          headers: { Cookie: "lh_session=also-cookie" },
          onMessage: (message) => messages.push(message),
          onError: (error) => errors.push(error),
          onClose: (info) => {
            closes.push(info);
            assert.equal(connection.closed, true);
            resolve();
          },
        });
      });

      await Promise.race([
        closed,
        delay(3000).then(() => {
          throw new Error(`live connection timed out; errors: ${String(errors)}`);
        }),
      ]);

      assert.equal(seenHeaders.authorization, "Bearer sock-token");
      assert.equal(seenHeaders.cookie, "lh_session=also-cookie");
      assert.deepEqual(messages, [hello, update]);
      assert.deepEqual(closes, [
        {
          code: LIVE_CLOSE.unauthenticated,
          reason: "",
          willReconnect: false,
        },
      ]);
      assert.equal(errors.length, 0);
    } finally {
      upgradedSocket?.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
