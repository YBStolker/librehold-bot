import type { HttpClient, RequestOptions } from "../http.js";
import type { PlayerState } from "../types/game.js";
import {
  ORDER_NAMES,
  type OrderName,
  type OrderRequests,
} from "../types/orders.js";

/** All order endpoints with `worldId` as the first argument. */
export type OrderMethods = {
  [N in OrderName]: (
    worldId: number,
    body: OrderRequests[N],
    options?: RequestOptions,
  ) => Promise<PlayerState>;
};

/** All order endpoints bound to one world. */
export type BoundOrderMethods = {
  [N in OrderName]: (
    body: OrderRequests[N],
    options?: RequestOptions,
  ) => Promise<PlayerState>;
};

export function orderPath(worldId: number, name: OrderName): string {
  return `/api/v1/worlds/${worldId}/orders/${name}`;
}

/** Builds one method per order; every order returns the player's fresh state. */
export function createOrderMethods(http: HttpClient): OrderMethods {
  const methods: Record<string, unknown> = {};
  for (const name of ORDER_NAMES) {
    methods[name] = (
      worldId: number,
      body: unknown,
      options?: RequestOptions,
    ): Promise<PlayerState> =>
      http.request<PlayerState>("POST", orderPath(worldId, name), body, options);
  }
  return methods as OrderMethods;
}

/** Binds every order method to one world id. */
export function bindOrderMethods(
  orders: OrderMethods,
  worldId: number,
): BoundOrderMethods {
  const bound: Record<string, unknown> = {};
  for (const name of ORDER_NAMES) {
    const call = orders[name] as unknown as (
      id: number,
      body: unknown,
      options?: RequestOptions,
    ) => Promise<PlayerState>;
    bound[name] = (body: unknown, options?: RequestOptions): Promise<PlayerState> =>
      call(worldId, body, options);
  }
  return bound as BoundOrderMethods;
}
