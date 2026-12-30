import type { AgentContext } from "../agent/agent_context.js";
import type { RequestOptions } from "../http.js";
import type {
  CreateWorldInput,
  UpdateWorldInput,
} from "../types/admin.js";
import type { Intent } from "./base.js";

/** `POST /api/v1/admin/worlds`: create a long world. */
export class AdminCreateWorldIntent implements Intent<{ id: number }> {
  constructor(readonly input: CreateWorldInput) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<{ id: number }> {
    return context.client.admin.createWorld(this.input, options);
  }
}

/** `PATCH /api/v1/admin/worlds/{wid}`: change the context world's settings and/or status. */
export class AdminUpdateWorldIntent implements Intent<void> {
  constructor(readonly patch: UpdateWorldInput) {}

  execute(context: AgentContext, options?: RequestOptions): Promise<void> {
    return context.client.admin.updateWorld(
      context.worldId,
      this.patch,
      options,
    );
  }
}

/** `POST /api/v1/admin/worlds/{wid}/pause`: pause the context world's clock. */
export class AdminPauseWorldIntent implements Intent<void> {
  execute(context: AgentContext, options?: RequestOptions): Promise<void> {
    return context.client.admin.pauseWorld(context.worldId, options);
  }
}

/** `POST /api/v1/admin/worlds/{wid}/resume`: resume the context world. */
export class AdminResumeWorldIntent implements Intent<void> {
  execute(context: AgentContext, options?: RequestOptions): Promise<void> {
    return context.client.admin.resumeWorld(context.worldId, options);
  }
}
