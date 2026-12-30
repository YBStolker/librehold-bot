import type { AgentContext } from "../agent/agent_context.js";
import type { RequestOptions } from "../http.js";
import type { PlayerState } from "../types/game.js";
import type { OrderName, OrderRequests } from "../types/orders.js";

/**
 * One state-changing call, captured as data. The constructor of each intent takes only data that is
 * not already available in the AgentContext (e.g. not the world id); `execute` performs the call using
 * the context's world, token and client.
 */
export interface Intent<TResult = unknown> {
  execute(context: AgentContext, options?: RequestOptions): Promise<TResult>;
}

/**
 * Base class for the order intents (`POST /api/v1/worlds/{wid}/orders/{name}`). The world id comes
 * from the AgentContext when executed; the constructor takes only the order body. Every order returns
 * the player's fresh state.
 */
export abstract class OrderIntent<N extends OrderName>
  implements Intent<PlayerState>
{
  protected constructor(
    readonly name: N,
    readonly body: OrderRequests[N],
  ) {}

  execute(
    context: AgentContext,
    options?: RequestOptions,
  ): Promise<PlayerState> {
    return context.client.worlds.order(
      context.worldId,
      this.name,
      this.body,
      options,
    );
  }
}
