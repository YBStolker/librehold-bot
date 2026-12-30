import type { AgentContext } from "../agent/agent_context.js";
import type { RequestOptions } from "../http.js";
import type { PlayerId } from "../types/common.js";
import type { PlayResult, Quadrant } from "../types/lobby.js";
import type { Intent } from "./base.js";

/** `POST /api/v1/instant/play`: continue the instant game of the context's world. */
export class InstantPlayIntent implements Intent<PlayResult> {
  execute(context: AgentContext, options?: RequestOptions): Promise<PlayResult> {
    return context.client.instant.play(context.worldId, options);
  }
}

/** `POST /api/v1/worlds/{wid}/join`: join the context's world and spawn a new player. */
export class JoinWorldIntent implements Intent<{ playerId: PlayerId }> {
  constructor(readonly quadrant: Quadrant = "random") {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<{ playerId: PlayerId }> {
    return context.client.worlds.join(context.worldId, this.quadrant, options);
  }
}

/** `POST /api/v1/worlds/{wid}/leave`: make the account's player quit the context's world. */
export class LeaveWorldIntent implements Intent<void> {
  execute(context: AgentContext, options?: RequestOptions): Promise<void> {
    return context.client.worlds.leave(context.worldId, options);
  }
}
