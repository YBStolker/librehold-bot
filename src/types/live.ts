/** Topics an update message can name; the browser refetches only what a topic covers. */
export type LiveTopic = "state" | "reports" | "map" | "ranking" | "news";

/** Sent once on every connection (and after every reconnect). */
export interface LiveHelloMessage {
  type: "hello";
  /** Wall ms. */
  serverTime: number;
  /** World time in ms. */
  worldNow: number;
}

/** Tells the client what changed; never carries the data itself. */
export interface LiveUpdateMessage {
  type: "update";
  topics: LiveTopic[];
  villageIds?: string[];
  /** Wall ms. */
  serverTime: number;
  /** World time in ms. */
  worldNow: number;
}

/** Keepalive; the server sends one about every 25 seconds of the clock. */
export interface LivePingMessage {
  type: "ping";
}

export type LiveMessage =
  | LiveHelloMessage
  | LiveUpdateMessage
  | LivePingMessage;

/** WebSocket close codes the server uses. */
export const LIVE_CLOSE = {
  /** The session is gone; reconnect only after signing in again. */
  unauthenticated: 4401,
  /** The account is no longer a member (or no longer the host). */
  notMember: 4403,
  /** The client fell behind and its send buffer filled. */
  tooSlow: 4408,
} as const;
