import assert from "node:assert/strict";
import { describe, test } from "node:test";
import * as lib from "../src/index.js";
import type {
  Intent,
  OrderName,
  OrderRequests,
  PlayerState,
} from "../src/index.js";
import { mockFetch, type MockFetch } from "./helpers.js";
import { orderBodies } from "./samples.js";

const WID = 42;
const BASE = "http://example.test";

const baseState: PlayerState = {
  me: "h1",
  worldId: WID,
  worldName: "Test",
  now: 0,
  serverTime: 0,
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

/** The context supplies world id and token; intents only carry their own body/parameters. */
function contextFor(mock: MockFetch): lib.AgentContext {
  return new lib.AgentContext("tok", WID, baseState, {
    baseUrl: BASE,
    fetch: mock.fetch,
  });
}

type OrderIntentFactories = {
  [N in OrderName]: (body: OrderRequests[N]) => lib.OrderIntent<N>;
};

const orderIntentFactories: OrderIntentFactories = {
  "accept-trader": (b) => new lib.AcceptTraderIntent(b),
  "apply-build-template": (b) => new lib.ApplyBuildTemplateIntent(b),
  build: (b) => new lib.BuildIntent(b),
  "cancel-build": (b) => new lib.CancelBuildIntent(b),
  "cancel-command": (b) => new lib.CancelCommandIntent(b),
  "cancel-recruit": (b) => new lib.CancelRecruitIntent(b),
  "cancel-research": (b) => new lib.CancelResearchIntent(b),
  "cancel-scheduled": (b) => new lib.CancelScheduledIntent(b),
  "claim-quest": (b) => new lib.ClaimQuestIntent(b),
  "clear-build-plan": (b) => new lib.ClearBuildPlanIntent(b),
  "delete-build-template": (b) => new lib.DeleteBuildTemplateIntent(b),
  "delete-group": (b) => new lib.DeleteGroupIntent(b),
  "delete-read-reports": (b) => new lib.DeleteReadReportsIntent(b),
  "delete-report": (b) => new lib.DeleteReportIntent(b),
  demolish: (b) => new lib.DemolishIntent(b),
  dodge: (b) => new lib.DodgeIntent(b),
  "hide-farm-on-map": (b) => new lib.HideFarmOnMapIntent(b),
  intercept: (b) => new lib.InterceptIntent(b),
  "mark-all-reports-read": (b) => new lib.MarkAllReportsReadIntent(b),
  "mark-reports-read": (b) => new lib.MarkReportsReadIntent(b),
  "mass-build": (b) => new lib.MassBuildIntent(b),
  "mass-recruit": (b) => new lib.MassRecruitIntent(b),
  mint: (b) => new lib.MintIntent(b),
  recruit: (b) => new lib.RecruitIntent(b),
  "rename-village": (b) => new lib.RenameVillageIntent(b),
  research: (b) => new lib.ResearchIntent(b),
  "save-build-template": (b) => new lib.SaveBuildTemplateIntent(b),
  "save-group": (b) => new lib.SaveGroupIntent(b),
  "schedule-send": (b) => new lib.ScheduleSendIntent(b),
  send: (b) => new lib.SendIntent(b),
  "send-farm-template": (b) => new lib.SendFarmTemplateIntent(b),
  "send-template-c": (b) => new lib.SendTemplateCIntent(b),
  "set-auto-farm": (b) => new lib.SetAutoFarmIntent(b),
  "set-build-plan": (b) => new lib.SetBuildPlanIntent(b),
  "set-farm-filters": (b) => new lib.SetFarmFiltersIntent(b),
  "set-farm-template": (b) => new lib.SetFarmTemplateIntent(b),
  snipe: (b) => new lib.SnipeIntent(b),
  trade: (b) => new lib.TradeIntent(b),
  "withdraw-support": (b) => new lib.WithdrawSupportIntent(b),
};

function makeOrderIntent<N extends OrderName>(
  name: N,
  body: OrderRequests[N],
): lib.OrderIntent<N> {
  return orderIntentFactories[name](body);
}

describe("order intents", () => {
  test("every order name has an intent class", () => {
    assert.deepEqual(
      Object.keys(orderIntentFactories).sort(),
      [...lib.ORDER_NAMES],
    );
  });

  for (const name of lib.ORDER_NAMES) {
    test(`${name} intent executes in the context's world`, async () => {
      const mock = mockFetch(() => ({
        status: 200,
        body: { me: "h1" },
      }));
      const ctx = contextFor(mock);
      const body = orderBodies[name];
      const intent = makeOrderIntent(name, body);

      assert.ok(intent instanceof lib.OrderIntent);
      assert.equal(intent.name, name);
      assert.equal(intent.body, body);
      assert.equal("worldId" in intent, false, "world id comes from the context");

      const result = await ctx.execute(intent);

      assert.deepEqual(result, { me: "h1" });
      assert.equal(mock.calls.length, 1);
      const call = mock.calls[0]!;
      assert.equal(call.method, "POST");
      assert.equal(
        call.url,
        `${BASE}/api/v1/worlds/${WID}/orders/${name}`,
      );
      assert.deepEqual(call.body, body);
      assert.equal(call.headers.get("Authorization"), "Bearer tok");
      assert.equal(call.headers.get("Content-Type"), "application/json");
    });
  }

  test("orders with an all-optional body default to {}", async () => {
    const intents = [
      new lib.MarkAllReportsReadIntent(),
      new lib.DeleteReadReportsIntent(),
      new lib.SetFarmFiltersIntent(),
    ];
    for (const intent of intents) {
      const mock = mockFetch(() => ({ status: 200, body: { me: "h1" } }));
      await intent.execute(contextFor(mock));
      assert.deepEqual(mock.calls[0]!.body, {});
      assert.ok(mock.calls[0]!.url.endsWith(`/orders/${intent.name}`));
    }
  });

  test("execute forwards RequestOptions to the request", async () => {
    const mock = mockFetch(() => ({ status: 200, body: { me: "h1" } }));
    const ctx = contextFor(mock);
    const controller = new AbortController();
    const intent = new lib.BuildIntent(orderBodies.build);

    await ctx.execute(intent, {
      signal: controller.signal,
      headers: { "X-Intent": "build" },
    });

    const call = mock.calls[0]!;
    assert.equal(call.headers.get("X-Intent"), "build");
    assert.equal(call.signal, controller.signal);
  });
});

interface OtherIntentCase {
  name: string;
  make: () => Intent<unknown>;
  method: string;
  path: string;
  body?: unknown;
  status?: number;
  response?: unknown;
}

const hostForm = {
  name: "Friday",
  seats: 4,
  bots: 2,
  registeredOnly: true,
};

// Every constructor takes only data not available in AgentContext: world id 42 and the
// session token come from the context used to execute the intent.
const otherCases: OtherIntentCase[] = [
  {
    name: "InstantPlayIntent",
    make: () => new lib.InstantPlayIntent(),
    method: "POST",
    path: "/api/v1/instant/play",
    body: { worldId: WID },
    response: { worldId: WID },
  },
  {
    name: "JoinWorldIntent (default quadrant)",
    make: () => new lib.JoinWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/join`,
    body: { quadrant: "random" },
    response: { playerId: "h1" },
  },
  {
    name: "JoinWorldIntent (explicit quadrant)",
    make: () => new lib.JoinWorldIntent("nw"),
    method: "POST",
    path: `/api/v1/worlds/${WID}/join`,
    body: { quadrant: "nw" },
    response: { playerId: "h1" },
  },
  {
    name: "LeaveWorldIntent",
    make: () => new lib.LeaveWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/leave`,
    status: 204,
  },
  {
    name: "JoinInviteIntent",
    make: () => new lib.JoinInviteIntent("code+/="),
    method: "POST",
    path: "/api/v1/invites/code%2B%2F%3D/join",
    response: { worldId: WID },
  },
  {
    name: "CreateHostedWorldIntent",
    make: () => new lib.CreateHostedWorldIntent(hostForm),
    method: "POST",
    path: "/api/v1/hosted",
    body: hostForm,
    status: 201,
    response: { worldId: WID, status: "waiting" },
  },
  {
    name: "StartHostedWorldIntent",
    make: () => new lib.StartHostedWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/start`,
    response: { worldId: WID, status: "running" },
  },
  {
    name: "PauseHostedWorldIntent",
    make: () => new lib.PauseHostedWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/pause`,
    response: { worldId: WID, status: "paused" },
  },
  {
    name: "ResumeHostedWorldIntent",
    make: () => new lib.ResumeHostedWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/resume`,
    response: { worldId: WID, status: "running" },
  },
  {
    name: "EndHostedWorldIntent",
    make: () => new lib.EndHostedWorldIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/end`,
    response: { worldId: WID, status: "ended" },
  },
  {
    name: "KickHostedPlayerIntent",
    make: () => new lib.KickHostedPlayerIntent("h1"),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/kick`,
    body: { playerId: "h1" },
    response: { worldId: WID },
  },
  {
    name: "ReplaceInviteCodeIntent",
    make: () => new lib.ReplaceInviteCodeIntent(),
    method: "POST",
    path: `/api/v1/worlds/${WID}/host/invite`,
    response: { inviteCode: "newcode" },
  },
  {
    name: "SetHostJoinRuleIntent",
    make: () => new lib.SetHostJoinRuleIntent(true),
    method: "PATCH",
    path: `/api/v1/worlds/${WID}/host`,
    body: { registeredOnly: true },
    response: { worldId: WID, registeredOnly: true },
  },
  {
    name: "AdminCreateWorldIntent",
    make: () =>
      new lib.AdminCreateWorldIntent({
        name: "World",
        settings: { worldSpeed: 2 },
      }),
    method: "POST",
    path: "/api/v1/admin/worlds",
    body: { name: "World", settings: { worldSpeed: 2 } },
    status: 201,
    response: { id: 77 },
  },
  {
    name: "AdminUpdateWorldIntent",
    make: () =>
      new lib.AdminUpdateWorldIntent({
        settings: { worldSpeed: 2 },
        status: "closed",
      }),
    method: "PATCH",
    path: `/api/v1/admin/worlds/${WID}`,
    body: { settings: { worldSpeed: 2 }, status: "closed" },
    status: 204,
  },
  {
    name: "AdminPauseWorldIntent",
    make: () => new lib.AdminPauseWorldIntent(),
    method: "POST",
    path: `/api/v1/admin/worlds/${WID}/pause`,
    status: 204,
  },
  {
    name: "AdminResumeWorldIntent",
    make: () => new lib.AdminResumeWorldIntent(),
    method: "POST",
    path: `/api/v1/admin/worlds/${WID}/resume`,
    status: 204,
  },
];

describe("other game-state intents", () => {
  for (const intentCase of otherCases) {
    test(intentCase.name, async () => {
      const mock = mockFetch(() => ({
        status: intentCase.status ?? 200,
        body: intentCase.response ?? (intentCase.status === 204 ? undefined : {}),
      }));
      const ctx = contextFor(mock);
      const intent = intentCase.make();

      const result = await ctx.execute(intent);

      assert.equal(mock.calls.length, 1);
      const call = mock.calls[0]!;
      assert.equal(call.method, intentCase.method);
      assert.equal(call.url, `${BASE}${intentCase.path}`);
      assert.equal(call.headers.get("Authorization"), "Bearer tok");
      assert.equal(call.headers.get("Content-Type"), "application/json");
      assert.deepEqual(call.body, intentCase.body ?? {});
      if (intentCase.status === 204) {
        assert.equal(result, undefined);
      } else {
        assert.deepEqual(result, intentCase.response ?? {});
      }
    });
  }

  test("all and only the 55 game-state intents are exported", () => {
    const expected = [
      "AcceptTraderIntent",
      "ApplyBuildTemplateIntent",
      "BuildIntent",
      "CancelBuildIntent",
      "CancelCommandIntent",
      "CancelRecruitIntent",
      "CancelResearchIntent",
      "CancelScheduledIntent",
      "ClaimQuestIntent",
      "ClearBuildPlanIntent",
      "DeleteBuildTemplateIntent",
      "DeleteGroupIntent",
      "DeleteReadReportsIntent",
      "DeleteReportIntent",
      "DemolishIntent",
      "DodgeIntent",
      "HideFarmOnMapIntent",
      "InterceptIntent",
      "MarkAllReportsReadIntent",
      "MarkReportsReadIntent",
      "MassBuildIntent",
      "MassRecruitIntent",
      "MintIntent",
      "RecruitIntent",
      "RenameVillageIntent",
      "ResearchIntent",
      "SaveBuildTemplateIntent",
      "SaveGroupIntent",
      "ScheduleSendIntent",
      "SendIntent",
      "SendFarmTemplateIntent",
      "SendTemplateCIntent",
      "SetAutoFarmIntent",
      "SetBuildPlanIntent",
      "SetFarmFiltersIntent",
      "SetFarmTemplateIntent",
      "SnipeIntent",
      "TradeIntent",
      "WithdrawSupportIntent",
      "InstantPlayIntent",
      "JoinWorldIntent",
      "LeaveWorldIntent",
      "CreateHostedWorldIntent",
      "StartHostedWorldIntent",
      "PauseHostedWorldIntent",
      "ResumeHostedWorldIntent",
      "EndHostedWorldIntent",
      "KickHostedPlayerIntent",
      "ReplaceInviteCodeIntent",
      "SetHostJoinRuleIntent",
      "JoinInviteIntent",
      "AdminCreateWorldIntent",
      "AdminUpdateWorldIntent",
      "AdminPauseWorldIntent",
      "AdminResumeWorldIntent",
    ];
    assert.equal(expected.length, 55);

    const exported = Object.entries(lib)
      .filter(
        ([name, value]) =>
          typeof value === "function" &&
          name.endsWith("Intent") &&
          name !== "OrderIntent",
      )
      .map(([name]) => name)
      .sort();
    assert.deepEqual(exported, [...expected].sort());
  });
});
