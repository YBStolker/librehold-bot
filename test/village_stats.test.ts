import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AgentContext,
  BUILDING_IDS,
  UNIT_IDS,
  buildingCost,
  buildingMaxLevel,
  buildingPopulation,
  buildingRequirements,
  effectiveResearchLevel,
  researchCost,
  researchRequirements,
  unitCost,
  unitNeedsResearch,
  unitPopulation,
  villageCurrentPopulation,
  villageFreeMerchants,
  villageResearchCost,
  villageMaxPopulation,
  villageMaxStorage,
  villageMerchantsInTransit,
  villageMerchantsTotal,
  villageStats,
  villageUnitPopulation,
  type BuildJob,
  type BuildingId,
  type BuildingRequirement,
  type Buildings,
  type CommandView,
  type PlayerState,
  type RecruitJob,
  type RecruitQueues,
  type UnitCounts,
  type Units,
  type Village,
} from "../src/index.js";
import { mockFetch } from "./helpers.js";

const HOME_ID = "v:1:2";
const OTHER_ID = "v:3:4";
const WID = 42;

function makeBuildings(overrides: Partial<Buildings> = {}): Buildings {
  const out = {} as Buildings;
  for (const id of BUILDING_IDS) out[id] = 0;
  return { ...out, ...overrides };
}

function makeUnits(overrides: Partial<Units> = {}): Units {
  const out = {} as Units;
  for (const id of UNIT_IDS) out[id] = 0;
  return { ...out, ...overrides };
}

function emptyRecruitQueues(): RecruitQueues {
  return { barracks: [], stable: [], workshop: [], academy: [], statue: [] };
}

function makeVillage(overrides: Partial<Village> = {}): Village {
  const base: Village = {
    id: HOME_ID,
    x: 1,
    y: 2,
    name: "Home",
    ownerId: "h1",
    points: 0,
    resources: { wood: 0, clay: 0, iron: 0 },
    resourcesUpdatedAt: 0,
    buildings: makeBuildings(),
    units: makeUnits(),
    supportFrom: {},
    loyalty: 100,
    loyaltyUpdatedAt: 0,
    buildQueue: [],
    recruitQueues: emptyRecruitQueues(),
    researchQueue: [],
    research: makeUnits(),
  };
  return { ...base, ...overrides };
}

function buildJob(
  id: string,
  building: BuildJob["building"],
  targetLevel: number,
): BuildJob {
  return {
    id,
    building,
    targetLevel,
    kind: "build",
    startedAt: 0,
    completesAt: 1_000,
  };
}

function recruitJob(
  id: string,
  unit: RecruitJob["unit"],
  total: number,
  done: number,
): RecruitJob {
  return {
    id,
    unit,
    total,
    done,
    perUnitMs: 1_000,
    startedAt: 0,
    completesAt: 1_000,
  };
}

function makeCommand(
  command: Pick<CommandView, "id" | "type" | "originId" | "targetId"> &
    Partial<CommandView>,
): CommandView {
  return { departedAt: 0, arrivesAt: 1_000, ...command };
}

function makeState(
  villages: Record<string, Village>,
  commands: CommandView[] = [],
  supportAbroad?: Record<string, UnitCounts>,
): PlayerState {
  return {
    me: "h1",
    worldId: WID,
    worldName: "Test",
    now: 1_000,
    serverTime: 1_000,
    clockOriginLocalMs: 0,
    paused: false,
    config: {} as PlayerState["config"],
    villages,
    player: {} as PlayerState["player"],
    players: {},
    commands,
    intel: {},
    scheduled: [],
    human: {} as PlayerState["human"],
    unreadReports: 0,
    ...(supportAbroad === undefined ? {} : { supportAbroad }),
  };
}

/** Home village used by the population tests. */
function populatedHome(): Village {
  return makeVillage({
    id: HOME_ID,
    buildings: makeBuildings({
      main: 1,
      wood: 1,
      clay: 1,
      farm: 1,
      storage: 1,
      barracks: 1,
    }),
    // Queuing main 2 reserves main's level-2 population (6 instead of 5).
    buildQueue: [buildJob("b1", "main", 2)],
    units: makeUnits({ spear: 10, sword: 2, lightCav: 1, noble: 1 }),
    recruitQueues: {
      barracks: [recruitJob("r1", "spear", 5, 2)], // 3 remaining = 3 pop
      stable: [recruitJob("r2", "lightCav", 2, 0)], // 2 * 4 = 8 pop
      workshop: [recruitJob("r4", "catapult", 1, 1)], // finished = 0 pop
      academy: [recruitJob("r3", "noble", 1, 0)], // 100 pop
      statue: [],
    },
  });
}

describe("village population and capacity formulas", () => {
  test("buildingPopulation matches the server's cumulative level formula", () => {
    assert.equal(buildingPopulation("main", 0), 0);
    assert.equal(buildingPopulation("main", 1), 5);
    assert.equal(buildingPopulation("main", 2), 6); // round(5 * 1.17)
    assert.equal(buildingPopulation("main", 3), 7); // round(5 * 1.17^2)
    assert.equal(buildingPopulation("wood", 2), 6); // round(5 * 1.155)
    assert.equal(buildingPopulation("clay", 2), 11); // round(10 * 1.14)
    assert.equal(buildingPopulation("iron", 2), 12); // round(10 * 1.17)
    assert.equal(buildingPopulation("barracks", 2), 8); // round(7 * 1.17)
    assert.equal(buildingPopulation("stable", 2), 9); // round(8 * 1.17)
    assert.equal(buildingPopulation("academy", 2), 94); // round(80 * 1.17)
    assert.equal(buildingPopulation("farm", 5), 0);
    assert.equal(buildingPopulation("storage", 5), 0);
  });

  test("buildingMaxLevel matches the server's building max levels", () => {
    const expected = {
      main: 30,
      barracks: 25,
      stable: 20,
      workshop: 15,
      academy: 3,
      smithy: 20,
      statue: 1,
      market: 25,
      wood: 30,
      clay: 30,
      iron: 30,
      farm: 30,
      storage: 30,
      hide: 10,
      wall: 20,
    } as const;
    for (const id of BUILDING_IDS) {
      assert.equal(buildingMaxLevel(id), expected[id], id);
    }
  });

  test("buildingRequirements returns the server's building requirements", () => {
    const expected: Record<BuildingId, BuildingRequirement[]> = {
      main: [],
      barracks: [{ building: "main", level: 3 }],
      stable: [
        { building: "barracks", level: 5 },
        { building: "smithy", level: 5 },
      ],
      workshop: [
        { building: "main", level: 10 },
        { building: "smithy", level: 10 },
      ],
      academy: [
        { building: "main", level: 20 },
        { building: "market", level: 10 },
        { building: "smithy", level: 20 },
      ],
      smithy: [
        { building: "main", level: 5 },
        { building: "barracks", level: 1 },
      ],
      statue: [{ building: "main", level: 1 }],
      market: [
        { building: "main", level: 3 },
        { building: "storage", level: 2 },
      ],
      wood: [],
      clay: [],
      iron: [],
      farm: [],
      storage: [],
      hide: [],
      wall: [{ building: "barracks", level: 1 }],
    };
    for (const id of BUILDING_IDS) {
      assert.deepEqual(buildingRequirements(id), expected[id], id);
    }

    // Returned requirements are copies; callers cannot change the table.
    const academy = buildingRequirements("academy");
    academy[0]!.level = 99;
    academy.push({ building: "wood", level: 1 });
    assert.deepEqual(buildingRequirements("academy"), expected.academy);
  });

  test("buildingCost matches the server's cost formula", () => {
    assert.deepEqual(buildingCost("main", 1), { wood: 90, clay: 80, iron: 70 });
    assert.deepEqual(buildingCost("main", 2), { wood: 113, clay: 102, iron: 88 });
    assert.deepEqual(buildingCost("wood", 2), { wood: 63, clay: 77, iron: 50 });
    assert.deepEqual(buildingCost("academy", 2), {
      wood: 30_000,
      clay: 50_000,
      iron: 20_000,
    });
    assert.deepEqual(buildingCost("farm", 1), { wood: 45, clay: 40, iron: 30 });
  });

  test("unitPopulation matches the server's unit pop table", () => {
    const expected = {
      spear: 1,
      sword: 1,
      axe: 1,
      archer: 1,
      scout: 2,
      lightCav: 4,
      mountedArcher: 5,
      heavyCav: 6,
      ram: 5,
      catapult: 8,
      paladin: 10,
      noble: 100,
    } as const;
    for (const unit of UNIT_IDS) {
      assert.equal(unitPopulation(unit, 1), expected[unit], unit);
      assert.equal(unitPopulation(unit, 3), expected[unit] * 3, unit);
    }
  });

  test("unitCost matches the server's recruitment prices and noble override", async () => {
    assert.deepEqual(unitCost("spear"), { wood: 50, clay: 30, iron: 10 });
    assert.deepEqual(unitCost("lightCav", 3), { wood: 375, clay: 300, iron: 750 });
    assert.deepEqual(unitCost("noble"), { wood: 40_000, clay: 50_000, iron: 50_000 });
    assert.deepEqual(
      unitCost("noble", 2, { nobleCost: { wood: 18_000, clay: 18_000, iron: 18_000 } }),
      { wood: 36_000, clay: 36_000, iron: 36_000 },
    );
    // An empty nobleCost does not replace the default price.
    assert.deepEqual(
      unitCost("noble", 1, { nobleCost: { wood: 0, clay: 0, iron: 0 } }),
      { wood: 40_000, clay: 50_000, iron: 50_000 },
    );

    const mock = mockFetch(() => ({ body: {} }));
    const state: PlayerState = {
      ...makeState({ [HOME_ID]: makeVillage({ id: HOME_ID }) }),
      config: {
        nobleCost: { wood: 18_000, clay: 18_000, iron: 18_000 },
      } as PlayerState["config"],
    };
    const ctx = new AgentContext("tok", WID, state, {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.deepEqual(ctx.getUnitCost("spear"), { wood: 50, clay: 30, iron: 10 });
    assert.deepEqual(ctx.getUnitCost("spear", 4), { wood: 200, clay: 120, iron: 40 });
    assert.deepEqual(ctx.getUnitCost("noble"), { wood: 18_000, clay: 18_000, iron: 18_000 });
    assert.equal(mock.calls.length, 0);
  });

  test("villageMaxPopulation is the farm capacity with the farm bonus", () => {
    assert.equal(villageMaxPopulation(makeVillage()), 0);
    assert.equal(
      villageMaxPopulation(makeVillage({ buildings: makeBuildings({ farm: 1 }) })),
      240,
    );
    assert.equal(
      villageMaxPopulation(makeVillage({ buildings: makeBuildings({ farm: 2 }) })),
      281, // round(240 * 1.1722)
    );
    assert.equal(
      villageMaxPopulation(
        makeVillage({
          buildings: makeBuildings({ farm: 1 }),
          bonus: { kind: "farm" },
        }),
      ),
      288, // round(240 * 1.2)
    );
    assert.equal(
      villageMaxPopulation(
        makeVillage({
          buildings: makeBuildings({ farm: 2 }),
          bonus: { kind: "farm" },
        }),
      ),
      337, // round(281 * 1.2)
    );
    assert.equal(
      villageMaxPopulation(
        makeVillage({
          buildings: makeBuildings({ farm: 2 }),
          bonus: { kind: "storage" },
        }),
      ),
      281,
    );
  });

  test("villageMaxStorage is the warehouse capacity with the storage bonus", () => {
    assert.equal(villageMaxStorage(makeVillage()), 500); // level 0
    assert.equal(
      villageMaxStorage(
        makeVillage({ buildings: makeBuildings({ storage: 1 }) }),
      ),
      1_000,
    );
    assert.equal(
      villageMaxStorage(
        makeVillage({ buildings: makeBuildings({ storage: 2 }) }),
      ),
      1_229, // round(1000 * 1.2294)
    );
    assert.equal(
      villageMaxStorage(
        makeVillage({ buildings: makeBuildings({ storage: 1 }), bonus: { kind: "storage" } }),
      ),
      1_500, // round(1000 * 1.5)
    );
    assert.equal(
      villageMaxStorage(
        makeVillage({ buildings: makeBuildings({ storage: 2 }), bonus: { kind: "storage" } }),
      ),
      1_844, // round(1229 * 1.5)
    );
    assert.equal(
      villageMaxStorage(makeVillage({ bonus: { kind: "storage" } })),
      750, // round(500 * 1.5) at storage level 0
    );
    assert.equal(
      villageMaxStorage(
        makeVillage({ buildings: makeBuildings({ storage: 2 }), bonus: { kind: "farm" } }),
      ),
      1_229,
    );
  });

  test("villageCurrentPopulation counts buildings, queues, units at home and units away", () => {
    const home = populatedHome();
    const other = makeVillage({
      id: OTHER_ID,
      x: 3,
      y: 4,
      // Home's troops stationed in the player's other village.
      supportFrom: { [HOME_ID]: { spear: 3, sword: 1 } },
    });
    const commands: CommandView[] = [
      // Home's outgoing attack: 5 axe = 5 pop.
      makeCommand({
        id: "c1",
        type: "attack",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { axe: 5 },
      }),
      // Home's returning army: 2 spear = 2 pop.
      makeCommand({
        id: "c2",
        type: "return",
        originId: OTHER_ID,
        targetId: HOME_ID,
        units: { spear: 2 },
      }),
      // Home's support on the way: 1 lightCav = 4 pop.
      makeCommand({
        id: "c3",
        type: "support",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { lightCav: 1 },
      }),
      // Returning trade belongs to its target home: 1 axe = 1 pop.
      makeCommand({
        id: "c4",
        type: "trade",
        originId: OTHER_ID,
        targetId: HOME_ID,
        returning: true,
        units: { axe: 1 },
      }),
      // Cut-loose army belongs to the player, not the village: 100 pop excluded.
      makeCommand({
        id: "c5",
        type: "attack",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { noble: 1 },
        cutLoose: true,
        ownerId: "h1",
      }),
      // Incoming foreign command has no units and is ignored.
      makeCommand({
        id: "c6",
        type: "attack",
        originId: OTHER_ID,
        targetId: HOME_ID,
      }),
      // Another own village's outgoing army is not home's population.
      makeCommand({
        id: "c7",
        type: "attack",
        originId: OTHER_ID,
        targetId: HOME_ID,
        units: { axe: 1 },
      }),
    ];
    const state = makeState(
      { [HOME_ID]: home, [OTHER_ID]: other },
      commands,
      { [HOME_ID]: { sword: 1, scout: 2 } }, // 1 + 2*2 = 5 pop abroad
    );

    // At home:
    // buildings: main 2 = 6, wood 1 = 5, clay 1 = 10, barracks 1 = 7 -> 28
    // units: spear 10 + sword 2 + lightCav 4 + noble 100 -> 116
    // recruits: spear 3 + lightCav 2*4 + noble 100 -> 111
    // total at home = 255
    // Away: commands 5 + 2 + 4 + 1 = 12; own support 4; abroad 5 -> 21
    assert.equal(villageCurrentPopulation(home, state), 276);

    assert.deepEqual(villageStats(home, state), {
      population: 276,
      maxPopulation: 240,
      maxStorage: 1_000,
      freePopulation: -36,
    });
  });

  test("villageUnitPopulation counts home, queued and away units of one type", async () => {
    const home = populatedHome();
    const other = makeVillage({
      id: OTHER_ID,
      x: 3,
      y: 4,
      supportFrom: { [HOME_ID]: { spear: 3, sword: 1 } },
    });
    const state = makeState({ [HOME_ID]: home, [OTHER_ID]: other }, [
      makeCommand({
        id: "c1",
        type: "attack",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { axe: 5 },
      }),
      makeCommand({
        id: "c2",
        type: "return",
        originId: OTHER_ID,
        targetId: HOME_ID,
        units: { spear: 2 },
      }),
      makeCommand({
        id: "c3",
        type: "support",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { lightCav: 1 },
      }),
      makeCommand({
        id: "c5",
        type: "attack",
        originId: HOME_ID,
        targetId: OTHER_ID,
        units: { noble: 1 },
        cutLoose: true,
        ownerId: "h1",
      }),
    ], { [HOME_ID]: { sword: 1, scout: 2 } });

    // spear: 10 at home + 3 remaining recruits + 2 returning + 3 support = 18 pop.
    assert.equal(villageUnitPopulation(home, state, "spear"), 18);
    // sword: 2 at home + 1 support in other village + 1 abroad = 4 pop.
    assert.equal(villageUnitPopulation(home, state, "sword"), 4);
    // lightCav: 1 at home + 2 remaining recruits + 1 support command = 4 units * 4 pop.
    assert.equal(villageUnitPopulation(home, state, "lightCav"), 16);
    // noble: 1 at home + 1 remaining recruit = 2 * 100 pop; cut-loose noble excluded.
    assert.equal(villageUnitPopulation(home, state, "noble"), 200);
    // axe: only the outgoing attack = 5 pop.
    assert.equal(villageUnitPopulation(home, state, "axe"), 5);

    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, state, {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.equal(ctx.getUnitPopulation(HOME_ID, "spear"), 18);
    assert.equal(ctx.getUnitPopulation(HOME_ID, "lightCav"), 16);
    assert.equal(ctx.getUnitPopulation(HOME_ID, "noble"), 200);
    assert.equal(mock.calls.length, 0);
    assert.throws(
      () => ctx.getUnitPopulation("v:9:9", "spear"),
      /not in this player's state/,
    );
  });

  test("getGiftWrappedVillages returns the convex hull by gift wrapping", async () => {
    const villageAt = (x: number, y: number) =>
      makeVillage({ id: `v:${x}:${y}`, name: `V${x},${y}`, x, y });
    const bottomLeft = villageAt(0, 0);
    const bottomMid = villageAt(1, 0);
    const bottomRight = villageAt(2, 0);
    const rightMid = villageAt(2, 1);
    const topRight = villageAt(2, 2);
    const topLeft = villageAt(0, 2);
    const center = villageAt(1, 1);
    const villages = [center, topLeft, bottomMid, topRight, bottomLeft, rightMid, bottomRight];
    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext(
      "tok",
      WID,
      makeState(Object.fromEntries(villages.map((village) => [village.id, village]))),
      { baseUrl: "http://example.test", fetch: mock.fetch },
    );
    await ctx.ready();

    // Counterclockwise from the lowest point; collinear edge villages and the center are omitted.
    assert.deepEqual(ctx.getGiftWrappedVillages(), [bottomLeft, bottomRight, topRight, topLeft]);
    assert.equal(mock.calls.length, 0);

    const collinear = [villageAt(2, 0), villageAt(0, 0), villageAt(1, 0)];
    const lineCtx = new AgentContext(
      "tok",
      WID,
      makeState(Object.fromEntries(collinear.map((village) => [village.id, village]))),
      { baseUrl: "http://example.test", fetch: mock.fetch },
    );
    await lineCtx.ready();
    assert.deepEqual(
      lineCtx.getGiftWrappedVillages().map((village) => village.id),
      ["v:0:0", "v:2:0"],
    );

    const emptyCtx = new AgentContext("tok", WID, makeState({}), {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await emptyCtx.ready();
    assert.deepEqual(emptyCtx.getGiftWrappedVillages(), []);
    assert.equal(mock.calls.length, 0);
  });

  test("getNextConquestCandidate applies oldest-half centroid, starved direction, claimed and reduced-loyalty rules", async () => {
    const ownedVillage = (x: number, y: number, conqueredAt: number) =>
      makeVillage({ id: `v:${x}:${y}`, x, y, conqueredAt });
    // Oldest half is (10,9)+(10,11), so the centroid is (10,10). Direction counts around it:
    // N=1, S=1, E=2 (the two newer villages), W=0.
    const owned = [
      ownedVillage(10, 9, 100),
      ownedVillage(10, 11, 200),
      ownedVillage(30, 30, 300),
      ownedVillage(31, 30, 400),
    ];
    const tile = (x: number, y: number, points = 50, ownerId: string | null = null) => ({
      id: `v:${x}:${y}`,
      x,
      y,
      name: `T${x},${y}`,
      ownerId,
      points,
    });
    const config = {
      worldSpeed: 1,
      unitSpeed: 1,
      mapSize: 1000,
    } as PlayerState["config"];
    const contextWith = (
      tiles: ReturnType<typeof tile>[],
      intel: PlayerState["intel"] = {},
      commands: CommandView[] = [],
    ) => {
      const mock = mockFetch((call) =>
        call.url.includes("/map?")
          ? { body: tiles }
          : { status: 404, body: { error: { code: "notFound" } } },
      );
      const state: PlayerState = {
        ...makeState(
          Object.fromEntries(owned.map((village) => [village.id, village])),
          commands,
        ),
        config,
        now: 100_000,
        intel,
      };
      return new AgentContext("tok", WID, state, {
        baseUrl: "http://example.test",
        fetch: mock.fetch,
      });
    };
    const intelAt = (loyalty: number): PlayerState["intel"][string] => ({
      intel: { at: 100_000, units: {}, wall: 0, loyalty },
    });

    // No intel: the unique starved direction (west, 0 owned villages) wins.
    const west = tile(0, 10);
    const byDirection = contextWith([west, tile(10, 0), tile(20, 10), tile(10, 20)]);
    await byDirection.ready();
    assert.equal((await byDirection.getNextConquestCandidate())?.id, west.id);

    // Reduced loyalty inside the close pool overrides direction; a claimed barbarian
    // (loyalty 20 with one hetman arriving now) and a far-away reduced village are ignored.
    const eastReduced = tile(20, 10);
    const claimed = tile(21, 10);
    const farReduced = tile(500, 10);
    const highPointsReduced = tile(22, 10, 999);
    const withReduced = contextWith(
      [west, eastReduced, claimed, farReduced, highPointsReduced],
      {
        [eastReduced.id]: intelAt(50),
        [claimed.id]: intelAt(20),
        [farReduced.id]: intelAt(1),
        [highPointsReduced.id]: intelAt(1),
      },
      [
        makeCommand({
          id: "atk1",
          type: "attack",
          originId: "v:31:30",
          targetId: claimed.id,
          units: { noble: 1 },
          arrivesAt: 100_000,
        }),
      ],
    );
    await withReduced.ready();
    assert.equal((await withReduced.getNextConquestCandidate())?.id, eastReduced.id);

    // With only the claimed village as competition, the normal west candidate is selected.
    const claimedOnly = contextWith(
      [west, claimed],
      { [claimed.id]: intelAt(20) },
      [
        makeCommand({
          id: "atk2",
          type: "attack",
          originId: "v:31:30",
          targetId: claimed.id,
          units: { noble: 1 },
          arrivesAt: 100_000,
        }),
      ],
    );
    await claimedOnly.ready();
    assert.equal((await claimedOnly.getNextConquestCandidate())?.id, west.id);

    // Owner filter: default is barbarian-only; "any" and "non-barbarian" include player villages.
    const playerWest = tile(0, 10, 1000, "h2");
    const barbarianEast = tile(20, 10);
    const anyContext = contextWith([barbarianEast, playerWest]);
    await anyContext.ready();
    assert.equal((await anyContext.getNextConquestCandidate({ ownerType: "any" }))?.id, playerWest.id);

    const barbarianContext = contextWith([barbarianEast, playerWest]);
    await barbarianContext.ready();
    assert.equal((await barbarianContext.getNextConquestCandidate())?.id, barbarianEast.id);

    const playerEast = tile(20, 10, 1000, "h2");
    const nonBarbarianContext = contextWith([west, playerEast]);
    await nonBarbarianContext.ready();
    assert.equal(
      (await nonBarbarianContext.getNextConquestCandidate({ ownerType: "non-barbarian" }))?.id,
      playerEast.id,
    );
  });

  test("canBuild checks resources, max level, queue space, max storage and population", () => {
    const contextFor = (village: Village, buildQueueSlots = 2) => {
      const state: PlayerState = {
        ...makeState({ [village.id]: village }),
        player: { buildQueueSlots } as PlayerState["player"],
      };
      return new AgentContext("tok", WID, state, {
        baseUrl: "http://example.test",
        fetch: mockFetch(() => ({ body: {} })).fetch,
      });
    };
    const isOk = (village: Village, building: BuildingId, slots = 2) =>
      contextFor(village, slots).canBuild(HOME_ID, building);
    const errId = (village: Village, building: BuildingId, slots = 2): string => {
      const result = contextFor(village, slots).canBuild(HOME_ID, building);
      assert.equal(result.is_err, true);
      return result.err.id;
    };
    const cheapMain = (overrides: Partial<Village> = {}) =>
      makeVillage({
        id: HOME_ID,
        buildings: makeBuildings({ main: 1, farm: 1, storage: 1 }),
        resources: { wood: 113, clay: 102, iron: 88 }, // exact cost of main level 2
        ...overrides,
      });

    // Enough resources, below max level, free queue slot, enough population and storage.
    assert.equal(isOk(cheapMain(), "main").is_ok, true);

    // One resource short in any of the three resources.
    assert.equal(
      errId(cheapMain({ resources: { wood: 112, clay: 102, iron: 88 } }), "main"),
      "NotEnoughResources",
    );
    assert.equal(
      errId(cheapMain({ resources: { wood: 113, clay: 101, iron: 88 } }), "main"),
      "NotEnoughResources",
    );
    assert.equal(
      errId(cheapMain({ resources: { wood: 113, clay: 102, iron: 87 } }), "main"),
      "NotEnoughResources",
    );

    // A full build queue has no free space.
    const fullQueueVillage = cheapMain({
      buildQueue: [buildJob("b1", "wood", 1), buildJob("b2", "clay", 1)],
    });
    assert.equal(errId(fullQueueVillage, "main", 2), "BuildQueueFull");
    assert.equal(isOk(fullQueueVillage, "main", 3).is_ok, true);
    assert.equal(
      isOk(cheapMain({ buildQueue: [buildJob("b1", "wood", 1)] }), "main", 2).is_ok,
      true,
    );

    // A building at its max level cannot be built further.
    const maxedStatue = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ statue: 1, farm: 1, storage: 1 }),
      resources: { wood: 1e9, clay: 1e9, iron: 1e9 },
    });
    assert.equal(errId(maxedStatue, "statue"), "BuildingAtMaxLevel");

    // Queued levels count as the building's level (next target must stay <= max level).
    const main29 = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ main: 29, farm: 30, storage: 30 }),
      resources: { wood: 1e9, clay: 1e9, iron: 1e9 },
    });
    assert.equal(isOk(main29, "main").is_ok, true);
    assert.equal(
      errId({ ...main29, buildQueue: [buildJob("b1", "main", 30)] }, "main"),
      "BuildingAtMaxLevel",
    );

    // With main 2 already queued, the next level is main 3 and its cost applies.
    const queuedMain = cheapMain({
      buildQueue: [buildJob("b1", "main", 2)],
      // Exact cost of main level 3: 143 wood, 130 clay, 111 iron.
      resources: { wood: 143, clay: 130, iron: 111 },
    });
    assert.equal(isOk(queuedMain, "main").is_ok, true);
    assert.equal(
      errId({ ...queuedMain, resources: { wood: 142, clay: 130, iron: 111 } }, "main"),
      "NotEnoughResources",
    );

    // Max storage must be able to hold the next level's cost.
    const lowStorage = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ main: 1, farm: 30, academy: 1, storage: 0 }),
      resources: { wood: 1e9, clay: 1e9, iron: 1e9 }, // even with resources on hand
    });
    assert.equal(errId(lowStorage, "academy"), "StorageCapacityTooLow");
    assert.equal(
      isOk(
        {
          ...lowStorage,
          buildings: makeBuildings({ main: 1, farm: 30, academy: 1, storage: 30 }),
        },
        "academy",
      ).is_ok,
      true,
    );

    // Free population must cover the next level's population need.
    const crowded = cheapMain({
      buildings: makeBuildings({ main: 1, wood: 1, clay: 1, farm: 1, storage: 1 }),
      units: makeUnits({ spear: 220 }), // 20 building pop + 220 units = 240 = farm capacity
    });
    assert.equal(errId(crowded, "main"), "NotEnoughPopulation");
    assert.equal(
      isOk({ ...crowded, units: makeUnits({ spear: 219 }) }, "main").is_ok,
      true,
    );

    // Unknown village returns NoSuchVillage.
    const unknown = contextFor(cheapMain()).canBuild("v:9:9", "main");
    assert.equal(unknown.is_err, true);
    assert.equal(unknown.err.id, "NoSuchVillage");
  });

  test("AgentContext exposes the stats synchronously without server calls", async () => {
    const home = populatedHome();
    const state = makeState({ [HOME_ID]: home });
    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, state, {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();

    assert.equal(ctx.getCurrentPopulation(HOME_ID), 255);
    assert.equal(ctx.getMaxPopulation(HOME_ID), 240);
    assert.equal(ctx.getMaxStorage(HOME_ID), 1_000);
    assert.deepEqual(ctx.getVillageStats(HOME_ID), {
      population: 255,
      maxPopulation: 240,
      maxStorage: 1_000,
      freePopulation: -15,
    });
    assert.equal(ctx.getMaxBuildingLevel("main"), 30);
    assert.equal(ctx.getMaxBuildingLevel("academy"), 3);
    assert.equal(ctx.getMaxBuildingLevel("statue"), 1);
    assert.deepEqual(ctx.getRequirements("academy"), [
      { building: "main", level: 20 },
      { building: "market", level: 10 },
      { building: "smithy", level: 20 },
    ]);
    assert.deepEqual(ctx.getRequirements("main"), []);
    assert.equal(mock.calls.length, 0, "no server call for derived village stats");

    assert.throws(
      () => ctx.getCurrentPopulation("v:9:9"),
      /not in this player's state/,
    );
  });

  test("research costs mirror the server by village research level", async () => {
    assert.equal(unitNeedsResearch("sword"), true);
    assert.equal(unitNeedsResearch("spear"), false);
    assert.deepEqual(researchCost("sword", 1), { wood: 300, clay: 300, iron: 700 });
    assert.deepEqual(researchCost("sword", 2), { wood: 900, clay: 900, iron: 2100 });
    assert.deepEqual(researchCost("sword", 3), { wood: 2700, clay: 2700, iron: 6300 });

    const village = makeVillage({
      id: HOME_ID,
      research: makeUnits({ sword: 1 }),
    });
    assert.equal(effectiveResearchLevel(village, "sword"), 1);
    assert.equal(effectiveResearchLevel(village, "spear"), 1);
    assert.deepEqual(villageResearchCost(village, "sword"), {
      wood: 900,
      clay: 900,
      iron: 2100,
    });
    // Spear gets level 1 free, so its next upgrade is level 2 at 3x cost.
    assert.deepEqual(villageResearchCost(village, "spear"), {
      wood: 1500,
      clay: 900,
      iron: 300,
    });

    const queuedVillage: Village = {
      ...village,
      researchQueue: [
        { id: "r1", unit: "sword", targetLevel: 2, startedAt: 0, completesAt: 1_000 },
      ],
    };
    assert.deepEqual(villageResearchCost(queuedVillage, "sword"), {
      wood: 2700,
      clay: 2700,
      iron: 6300,
    });

    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, makeState({ [HOME_ID]: village }), {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.deepEqual(ctx.getResearchCost(HOME_ID, "sword"), {
      wood: 900,
      clay: 900,
      iron: 2100,
    });
    assert.deepEqual(ctx.getResearchCost(HOME_ID, "spear"), {
      wood: 1500,
      clay: 900,
      iron: 300,
    });
    assert.equal(mock.calls.length, 0);
    assert.throws(
      () => ctx.getResearchCost("v:9:9", "sword"),
      /not in this player's state/,
    );
  });

  test("research requirements and meetsResearchRequirements report missing buildings", async () => {
    assert.deepEqual(researchRequirements("sword"), [
      { building: "barracks", level: 1 },
      { building: "smithy", level: 1 },
    ]);
    // Spear needs no Smithy research, but starting research still requires Smithy 1.
    assert.deepEqual(researchRequirements("spear"), [
      { building: "barracks", level: 1 },
      { building: "smithy", level: 1 },
    ]);
    assert.deepEqual(researchRequirements("heavyCav"), [
      { building: "stable", level: 10 },
      { building: "smithy", level: 15 },
    ]);

    const empty = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ barracks: 1, smithy: 0 }),
    });
    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, makeState({ [HOME_ID]: empty }), {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();

    assert.deepEqual(ctx.getResearchRequirements(HOME_ID, "sword"), [
      { building: "barracks", level: 1 },
      { building: "smithy", level: 1 },
    ]);

    // Missing multiple requirements are all reported as reasons.
    const bothMissing = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ barracks: 0, smithy: 0 }),
    });
    await ctx.updatePlayerState(makeState({ [HOME_ID]: bothMissing }));
    const notMet = ctx.meetsResearchRequirements(HOME_ID, "sword");
    assert.equal(notMet.is_err, true);
    assert.equal(notMet.err.id, "ResearchRequirementsNotMet");
    assert.deepEqual(notMet.err.data, {
      villageName: "Home",
      unitId: "sword",
      missing: [
        { building: "barracks", level: 1 },
        { building: "smithy", level: 1 },
      ],
    });

    // A higher Smithy requirement is reported at its required level, not duplicated as Smithy 1.
    const stableOnly = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ stable: 10, smithy: 0 }),
    });
    await ctx.updatePlayerState(makeState({ [HOME_ID]: stableOnly }));
    const heavyCavNotMet = ctx.meetsResearchRequirements(HOME_ID, "heavyCav");
    assert.equal(heavyCavNotMet.is_err, true);
    assert.deepEqual(heavyCavNotMet.err.data.missing, [
      { building: "smithy", level: 15 },
    ]);

    const ready = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ barracks: 1, smithy: 1 }),
    });
    await ctx.updatePlayerState(makeState({ [HOME_ID]: ready }));
    const met = ctx.meetsResearchRequirements(HOME_ID, "sword");
    assert.equal(met.is_ok, true);
    assert.equal(met.ok, null);

    const unknown = ctx.meetsResearchRequirements("v:9:9", "sword");
    assert.equal(unknown.is_err, true);
    assert.equal(unknown.err.id, "NoSuchVillage");
    assert.equal(mock.calls.length, 0);
  });

  test("free merchants count market levels minus trade merchants away", async () => {
    const village = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ market: 5 }),
    });
    const state = makeState({ [HOME_ID]: village }, [
      // Outgoing trade: 2 merchants away.
      makeCommand({
        id: "t1",
        type: "trade",
        originId: HOME_ID,
        targetId: OTHER_ID,
        merchants: 2,
      }),
      // Returning trade: home is the target; 1 merchant away.
      makeCommand({
        id: "t2",
        type: "trade",
        originId: OTHER_ID,
        targetId: HOME_ID,
        merchants: 1,
        returning: true,
      }),
      // Another village's outgoing trade does not use this village's merchants.
      makeCommand({
        id: "t3",
        type: "trade",
        originId: OTHER_ID,
        targetId: HOME_ID,
        merchants: 4,
      }),
      // Non-trade commands do not count.
      makeCommand({
        id: "a1",
        type: "attack",
        originId: HOME_ID,
        targetId: OTHER_ID,
        merchants: 9,
      }),
    ]);

    assert.equal(villageMerchantsTotal(village), 5);
    assert.equal(villageMerchantsInTransit(village, state), 3);
    assert.equal(villageFreeMerchants(village, state), 2);

    // Free merchants never go negative.
    const exceeded = makeVillage({
      id: HOME_ID,
      buildings: makeBuildings({ market: 1 }),
    });
    assert.equal(
      villageFreeMerchants(
        exceeded,
        makeState({ [HOME_ID]: exceeded }, [
          makeCommand({
            id: "t4",
            type: "trade",
            originId: HOME_ID,
            targetId: OTHER_ID,
            merchants: 3,
          }),
        ]),
      ),
      0,
    );

    const mock = mockFetch(() => ({ body: {} }));
    const ctx = new AgentContext("tok", WID, state, {
      baseUrl: "http://example.test",
      fetch: mock.fetch,
    });
    await ctx.ready();
    assert.equal(ctx.getFreeMerchants(HOME_ID), 2);
    assert.equal(mock.calls.length, 0);
    assert.throws(
      () => ctx.getFreeMerchants("v:9:9"),
      /not in this player's state/,
    );
  });
});
