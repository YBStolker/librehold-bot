import type { AgentContext } from "../agent/agent_context.js";
import type { InviteCodeResult } from "../api/hosting.js";
import type { RequestOptions } from "../http.js";
import type { PlayerId } from "../types/common.js";
import type {
  HostedCard,
  HostForm,
  JoinResult,
} from "../types/lobby.js";
import type { Intent } from "./base.js";

/** `POST /api/v1/hosted`: create the account's player world (waiting until started). */
export class CreateHostedWorldIntent implements Intent<HostedCard> {
  constructor(readonly form: HostForm) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard> {
    return context.client.hosting.create(this.form, options);
  }
}

/** `POST /api/v1/worlds/{wid}/host/start`: start the context world's clock from world time 0. */
export class StartHostedWorldIntent implements Intent<HostedCard | null> {
  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.start(context.worldId, options);
  }
}

/** `POST /api/v1/worlds/{wid}/host/pause`: pause a running hosted world. */
export class PauseHostedWorldIntent implements Intent<HostedCard | null> {
  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.pause(context.worldId, options);
  }
}

/** `POST /api/v1/worlds/{wid}/host/resume`: resume a host-paused world. */
export class ResumeHostedWorldIntent implements Intent<HostedCard | null> {
  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.resume(context.worldId, options);
  }
}

/** `POST /api/v1/worlds/{wid}/host/end`: end the game now, or close a world still waiting. */
export class EndHostedWorldIntent implements Intent<HostedCard | null> {
  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.end(context.worldId, options);
  }
}

/** `POST /api/v1/worlds/{wid}/host/kick`: remove a player from the world for good. */
export class KickHostedPlayerIntent implements Intent<HostedCard | null> {
  constructor(readonly playerId: PlayerId) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.kick(
      context.worldId,
      this.playerId,
      options,
    );
  }
}

/** `POST /api/v1/worlds/{wid}/host/invite`: replace the world's invite code. */
export class ReplaceInviteCodeIntent implements Intent<InviteCodeResult> {
  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<InviteCodeResult> {
    return context.client.hosting.replaceInvite(context.worldId, options);
  }
}

/** `PATCH /api/v1/worlds/{wid}/host`: set whether only registered accounts may join. */
export class SetHostJoinRuleIntent implements Intent<HostedCard | null> {
  constructor(readonly registeredOnly: boolean) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return context.client.hosting.setJoinRule(
      context.worldId,
      this.registeredOnly,
      options,
    );
  }
}

/** `POST /api/v1/invites/{code}/join`: join the world an invite opens (the host gets its watch view). */
export class JoinInviteIntent implements Intent<JoinResult> {
  constructor(readonly code: string) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<JoinResult> {
    return context.client.hosting.joinInvite(this.code, options);
  }
}
