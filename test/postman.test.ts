import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ORDER_NAMES } from "../src/index.js";

interface PostmanScript {
  type?: string;
  exec?: string[];
}

interface PostmanEvent {
  listen?: string;
  script?: PostmanScript;
}

interface PostmanUrl {
  raw: string;
  host?: string[];
  path?: string[];
  query?: Array<{ key: string; value?: string; disabled?: boolean }>;
}

interface PostmanRequest {
  method: string;
  header?: Array<{ key: string; value?: string }>;
  body?: {
    mode?: string;
    raw?: string;
    options?: { raw?: { language?: string } };
  };
  url: PostmanUrl;
  auth?: { type?: string };
  description?: string;
}

interface PostmanItem {
  name: string;
  item?: PostmanItem[];
  request?: PostmanRequest;
  event?: PostmanEvent[];
}

interface PostmanCollection {
  info: { name: string; schema: string; description?: string };
  auth?: { type?: string; bearer?: Array<{ key?: string; value?: string }> };
  event?: PostmanEvent[];
  variable?: Array<{ key: string; value?: string }>;
  item: PostmanItem[];
}

interface PostmanEnvironment {
  name: string;
  values: Array<{ key: string; value?: string; enabled?: boolean }>;
  _postman_variable_scope?: string;
}

interface FlatRequest {
  trail: string;
  name: string;
  request: PostmanRequest;
  event?: PostmanEvent[];
}

const collection = JSON.parse(
  readFileSync(
    new URL("../postman/LibreHold.postman_collection.json", import.meta.url),
    "utf8",
  ),
) as PostmanCollection;

const environment = JSON.parse(
  readFileSync(
    new URL("../postman/LibreHold.postman_environment.json", import.meta.url),
    "utf8",
  ),
) as PostmanEnvironment;

const postmanReadme = readFileSync(
  new URL("../postman/README.md", import.meta.url),
  "utf8",
);

const flatRequests: FlatRequest[] = [];
function flatten(items: PostmanItem[], trail: string[]): void {
  for (const item of items) {
    if (item.item !== undefined) {
      flatten(item.item, [...trail, item.name]);
      continue;
    }
    if (item.request === undefined) {
      throw new Error(`item ${item.name} has neither request nor item`);
    }
    flatRequests.push({
      trail: trail.join(" / "),
      name: item.name,
      request: item.request,
      event: item.event,
    });
  }
}
flatten(collection.item, []);

function keyOf(request: PostmanRequest): string {
  return `${request.method} /${(request.url.path ?? []).join("/")}`;
}

const byKey = new Map(flatRequests.map((r) => [keyOf(r.request), r]));

const publicGetKeys = [
  "GET /api/v1/public/stats",
  "GET /api/v1/public/live",
  "GET /api/v1/public/worlds",
  "GET /api/v1/public/worlds/{{worldId}}",
  "GET /api/v1/public/worlds/{{worldId}}/villages",
  "GET /api/v1/public/worlds/{{worldId}}/ranking",
  "GET /api/v1/public/worlds/{{worldId}}/players/{{playerId}}",
  "GET /api/v1/public/games/{{gameRef}}",
  "GET /api/v1/public/games/{{gameRef}}/timeline",
  "GET /api/v1/public/invites/{{inviteCode}}",
];

const expectedNonOrderKeys = [
  // Auth & Account
  "POST /api/v1/auth/register",
  "POST /api/v1/auth/login",
  "POST /api/v1/auth/logout",
  "POST /api/v1/auth/guest",
  "POST /api/v1/auth/claim",
  "GET /api/v1/me",
  "PATCH /api/v1/me",
  // Public
  ...publicGetKeys.slice(0, 9),
  "GET /api/v1/public/profiles/{{profileUsername}}",
  // Instant
  "GET /api/v1/instant/games",
  "POST /api/v1/instant/play",
  // Hosting & invites
  "POST /api/v1/hosted",
  "POST /api/v1/worlds/{{worldId}}/host/start",
  "POST /api/v1/worlds/{{worldId}}/host/pause",
  "POST /api/v1/worlds/{{worldId}}/host/resume",
  "POST /api/v1/worlds/{{worldId}}/host/end",
  "POST /api/v1/worlds/{{worldId}}/host/kick",
  "POST /api/v1/worlds/{{worldId}}/host/invite",
  "PATCH /api/v1/worlds/{{worldId}}/host",
  "GET /api/v1/public/invites/{{inviteCode}}",
  "POST /api/v1/invites/{{inviteCode}}/join",
  // Worlds & game
  "GET /api/v1/worlds",
  "POST /api/v1/worlds/{{worldId}}/join",
  "POST /api/v1/worlds/{{worldId}}/leave",
  "GET /api/v1/worlds/{{worldId}}/state",
  "GET /api/v1/worlds/{{worldId}}/reports",
  "GET /api/v1/worlds/{{worldId}}/map",
  "GET /api/v1/worlds/{{worldId}}/ranking",
  "GET /api/v1/worlds/{{worldId}}/players/{{playerId}}",
  "GET /api/v1/worlds/{{worldId}}/news",
  "GET /api/v1/worlds/{{worldId}}/farm-targets",
  "GET /api/v1/worlds/{{worldId}}/watch",
  "GET /api/v1/worlds/{{worldId}}/watch/villages/{{villageId}}",
  // Admin
  "GET /api/v1/admin/accounts",
  "POST /api/v1/admin/accounts/{{accountId}}/password",
  "GET /api/v1/admin/worlds",
  "POST /api/v1/admin/worlds",
  "PATCH /api/v1/admin/worlds/{{worldId}}",
  "POST /api/v1/admin/worlds/{{worldId}}/pause",
  "POST /api/v1/admin/worlds/{{worldId}}/resume",
  "GET /api/v1/admin/reports",
  "PATCH /api/v1/admin/reports/{{reportId}}",
  "GET /api/v1/admin/host-settings",
  "PUT /api/v1/admin/host-settings",
  // Reports
  "POST /api/v1/reports",
];

const orderKeys = ORDER_NAMES.map(
  (name) => `POST /api/v1/worlds/{{worldId}}/orders/${name}`,
);

function testEvents(flat: FlatRequest): string[] {
  return (flat.event ?? [])
    .filter((event) => event.listen === "test" && event.script?.exec !== undefined)
    .flatMap((event) => event.script?.exec ?? []);
}

describe("Postman project", () => {
  test("collection header and environment are importable v2.1 shapes", () => {
    assert.equal(collection.info.name, "LibreHold API");
    assert.equal(
      collection.info.schema,
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    );
    assert.equal(collection.auth?.type, "bearer");
    assert.deepEqual(
      collection.auth?.bearer?.find((entry) => entry.key === "token"),
      { key: "token", value: "{{token}}", type: "string" },
    );

    const keys = (collection.variable ?? []).map((v) => v.key);
    for (const key of [
      "baseUrl",
      "token",
      "username",
      "password",
      "worldId",
      "playerId",
      "villageId",
      "inviteCode",
      "gameRef",
      "reportId",
      "rankingTab",
      "quadrant",
    ]) {
      assert.ok(keys.includes(key), `collection variable ${key}`);
    }

    const preRequest = (collection.event ?? [])
      .filter((event) => event.listen === "prerequest")
      .flatMap((event) => event.script?.exec ?? [])
      .join("\n");
    assert.match(preRequest, /Origin/);
    assert.match(preRequest, /pm\.request\.headers\.upsert/);

    assert.equal(environment.name, "LibreHold Local");
    assert.equal(environment._postman_variable_scope, "environment");
    const baseUrl = environment.values.find((v) => v.key === "baseUrl");
    assert.equal(baseUrl?.value, "http://localhost:8080");
    assert.equal(baseUrl?.enabled, true);
  });

  test("covers every REST endpoint and every order action once", () => {
    assert.equal(expectedNonOrderKeys.length, 53);
    const expected = [...expectedNonOrderKeys, ...orderKeys].sort();
    const actual = flatRequests.map((r) => keyOf(r.request)).sort();
    assert.equal(new Set(actual).size, actual.length, "no duplicate requests");
    assert.deepEqual(actual, expected);
    assert.equal(flatRequests.length, 92);
    assert.equal(orderKeys.length, 39);
  });

  test("every request URL uses {{baseUrl}} and a consistent structured path", () => {
    for (const flat of flatRequests) {
      const url = flat.request.url;
      const label = `${flat.trail} / ${flat.name}`;
      assert.deepEqual(url.host, ["{{baseUrl}}"], label);
      const path = `/${(url.path ?? []).join("/")}`;
      assert.ok(
        url.raw === `{{baseUrl}}${path}` ||
          url.raw.startsWith(`{{baseUrl}}${path}?`),
        `${label}: ${url.raw} vs ${path}`,
      );
      if (url.query !== undefined) {
        const parts = url.query
          .filter((q) => q.disabled !== true)
          .map((q) => `${q.key}=${q.value ?? ""}`);
        assert.equal(
          url.raw,
          `{{baseUrl}}${path}${parts.length > 0 ? `?${parts.join("&")}` : ""}`,
          label,
        );
      }
    }
  });

  test("every non-GET request has a JSON body that parses after variable substitution", () => {
    for (const flat of flatRequests) {
      const label = `${flat.trail} / ${flat.name}`;
      const request = flat.request;
      if (request.method === "GET") {
        assert.equal(request.body, undefined, `${label}: GET has no body`);
        continue;
      }
      const contentType = request.header?.find(
        (h) => h.key.toLowerCase() === "content-type",
      )?.value;
      assert.equal(contentType, "application/json", label);
      assert.equal(request.body?.mode, "raw", label);
      assert.equal(request.body?.options?.raw?.language, "json", label);
      const raw = request.body?.raw ?? "";
      assert.ok(raw.length > 0, `${label}: body not empty`);
      const substituted = raw
        .replaceAll("{{worldId}}", "1")
        .replace(/\{\{[^}]+\}\}/g, "sample");
      assert.doesNotThrow(
        () => JSON.parse(substituted) as unknown,
        `${label}: raw body is not JSON after substitution: ${raw}`,
      );
    }
  });

  test("auth overrides: public and credential-free requests are noauth", () => {
    for (const key of [
      "POST /api/v1/auth/register",
      "POST /api/v1/auth/login",
      "POST /api/v1/auth/guest",
      ...publicGetKeys,
      "GET /api/v1/public/profiles/{{profileUsername}}",
    ]) {
      if (key === "GET /api/v1/public/profiles/{{profileUsername}}") {
        // Profile keeps built-in auth so an account sees its own private games.
        assert.notEqual(byKey.get(key)?.request.auth?.type, "noauth", key);
        continue;
      }
      assert.equal(byKey.get(key)?.request.auth?.type, "noauth", key);
    }
    for (const key of [
      "GET /api/v1/me",
      "PATCH /api/v1/me",
      "POST /api/v1/auth/logout",
      "POST /api/v1/auth/claim",
      "GET /api/v1/worlds",
      "POST /api/v1/worlds/{{worldId}}/join",
      "POST /api/v1/admin/worlds",
    ]) {
      assert.equal(byKey.get(key)?.request.auth, undefined, key);
    }
  });

  test("order requests use the expected sample bodies", () => {
    const build = byKey.get("POST /api/v1/worlds/{{worldId}}/orders/build");
    assert.deepEqual(JSON.parse(build?.request.body?.raw ?? ""), {
      villageId: "{{villageId}}",
      building: "wood",
    });
    const send = byKey.get("POST /api/v1/worlds/{{worldId}}/orders/send");
    assert.deepEqual(JSON.parse(send?.request.body?.raw ?? ""), {
      originId: "{{villageId}}",
      x: 10,
      y: 10,
      units: { axe: 10 },
      type: "attack",
    });
    const trade = byKey.get("POST /api/v1/worlds/{{worldId}}/orders/trade");
    assert.deepEqual(JSON.parse(trade?.request.body?.raw ?? ""), {
      originId: "{{villageId}}",
      targetId: "v:3:4",
      amount: { wood: 100, clay: 0, iron: 0 },
    });
    for (const name of ORDER_NAMES) {
      const flat = byKey.get(
        `POST /api/v1/worlds/{{worldId}}/orders/${name}`,
      );
      assert.equal(flat?.trail, "Worlds & Game / Orders", name);
    }
  });

  test("scripted requests capture the variables later requests need", () => {
    for (const key of [
      "POST /api/v1/auth/register",
      "POST /api/v1/auth/login",
      "POST /api/v1/auth/guest",
    ]) {
      const flat = byKey.get(key);
      assert.ok(flat);
      assert.match(testEvents(flat).join("\n"), /collectionVariables\.set\("token"/);
    }
    for (const [key, variable] of [
      ["POST /api/v1/auth/logout", "token"],
      ["POST /api/v1/instant/play", "worldId"],
      ["POST /api/v1/hosted", "worldId"],
      ["POST /api/v1/hosted", "inviteCode"],
      ["POST /api/v1/worlds/{{worldId}}/join", "playerId"],
      ["POST /api/v1/worlds/{{worldId}}/host/invite", "inviteCode"],
      ["POST /api/v1/invites/{{inviteCode}}/join", "worldId"],
      ["POST /api/v1/admin/worlds", "worldId"],
      ["POST /api/v1/reports", "reportId"],
    ] as const) {
      const flat = byKey.get(key);
      assert.ok(flat, key);
      assert.match(
        testEvents(flat).join("\n"),
        new RegExp(`collectionVariables\\.set\\("${variable}"`),
        `${key} → ${variable}`,
      );
    }
  });

  test("README documents importing the files and the WebSocket endpoint", () => {
    assert.match(postmanReadme, /LibreHold\.postman_collection\.json/);
    assert.match(postmanReadme, /LibreHold\.postman_environment\.json/);
    assert.match(postmanReadme, /\/api\/v1\/live\?world=/);
    assert.match(postmanReadme, /ws:\/\/localhost:8080\/api\/v1\/live\?world=/);
  });
});
