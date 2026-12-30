import { readFile, readdir } from "node:fs/promises";
import { getAction } from "./agent/agent.js";
import { AgentContext, DEFAULT_CACHE_TTL_MS } from "./agent/agent_context.js";
import { createClient } from "./client.js";
import { sleep } from "./util/general.js";

const POLL_TIME_MS = 5000;
const RUN_TIME_HR = 2;
const RUN_TIME_MS = RUN_TIME_HR * 60 * 60 * 1000;
const SECRETS_DIR = "secrets";

interface Login {
  url: string;
  username: string;
  password: string;
}

function isLogin(value: unknown): value is Login {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.url === "string" && typeof candidate.username === "string" && typeof candidate.password === "string";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Reads `secrets/login.json` and any sibling `secrets/login*.json` files, concatenating their `logins`
 * arrays and skipping duplicate url+username pairs.
 */
async function loadLogins(): Promise<Login[]> {
  let files: string[] = [];
  try {
    files = (await readdir(SECRETS_DIR)).filter(file => /^login\.json$/.test(file)).sort();
  } catch {
    files = [];
  }
  if (!files.includes("login.json")) files.unshift("login.json");

  const logins: Login[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(`${SECRETS_DIR}/${file}`, "utf8"));
    } catch (error) {
      console.warn(`Skipping ${file}: ${errorMessage(error)}`);
      continue;
    }
    const entries =
      parsed !== null && typeof parsed === "object" && Array.isArray((parsed as { logins?: unknown }).logins) ? (parsed as { logins: unknown[] }).logins : [];
    for (const entry of entries) {
      if (!isLogin(entry)) continue;
      const key = `${entry.url}\n${entry.username}`;
      if (seen.has(key)) continue;
      seen.add(key);
      logins.push(entry);
    }
  }
  if (logins.length === 0) {
    throw new Error(`No logins found in ${SECRETS_DIR}/login*.json`);
  }
  return logins;
}

/** Logs in, then creates one AgentContext per world the account plays in. */
async function contextsForLogin(login: Login): Promise<AgentContext[]> {
  const client = createClient({ baseUrl: login.url });
  const session = await client.auth.login({
    username: login.username,
    password: login.password,
  });
  const { token, account } = session;
  client.setToken(token);

  // Long worlds (mine, open) skip instant and player worlds, so collect every membership source:
  // mine = joined long worlds, playing = joined player worlds, instant games with mine = current instant game.
  const lobby = await client.worlds.list();
  const worldIds = new Set<number>();
  for (const world of lobby.mine) worldIds.add(world.id);
  for (const world of lobby.playing ?? []) worldIds.add(world.id);
  try {
    const instant = await client.instant.games();
    for (const game of instant.games) {
      if (game.mine) worldIds.add(game.id);
    }
  } catch (error) {
    console.warn(`Could not list instant games for ${login.username}: ${errorMessage(error)}`);
  }

  const contexts: AgentContext[] = [];
  for (const worldId of worldIds) {
    try {
      const player = await client.worlds.state(worldId);
      const context = new AgentContext(token, worldId, player, {
        baseUrl: login.url,
        account,
      });
      await context.ready();
      contexts.push(context);
    } catch (error) {
      console.error(`Could not load world ${worldId} for ${login.username}: ${errorMessage(error)}`);
    }
  }
  return contexts;
}

function log(message: string) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

async function main(): Promise<void> {
  const logins = await loadLogins();
  const contexts: AgentContext[] = [];

  for (const login of logins) {
    try {
      const created = await contextsForLogin(login);
      contexts.push(...created);
      console.log(`Logged in ${login.username} at ${login.url}: ${created.length} world context${created.length > 1 ? "s" : ""}`);
    } catch (error) {
      console.error(`Login failed for ${login.username}: ${JSON.stringify(error, null, 2)}`);
    }
  }

  let iContext = 0;
  let noActionCount = 0;
  while (true) {
    const context = contexts[iContext] as AgentContext;
    if (iContext === 0) noActionCount = 0;
    iContext = (iContext + 1) % contexts.length;
    const actionResult = getAction(context);
    if (actionResult.is_ok) {
      // execute applies the response to the context (PlayerState, unread reports, cache invalidation).
      log(`Action: ${JSON.stringify(actionResult.ok)}`);
      await context.execute(actionResult.ok);
    } else {
      if (actionResult.err.id !== "NoAction") {
        log(`Error: ${JSON.stringify(actionResult.err, null, 2)}`);
      }
      noActionCount += Number(actionResult.err.id === "NoAction");
    }
    if (noActionCount < contexts.length) {
      await sleep(POLL_TIME_MS);
    } else {
      const waitTime = Math.max(DEFAULT_CACHE_TTL_MS, Math.min(...contexts.map(ctx => Number(ctx.cacheTtlMs) || 0)));
      log(`All NoAction wait for ${waitTime / 1000}s`);
      await sleep(waitTime);
      for (const ctx of contexts) await ctx.refreshState();
    }
  }
}

await main();
