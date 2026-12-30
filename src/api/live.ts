import type { HttpClient } from "../http.js";
import {
  LIVE_CLOSE,
  type LiveHelloMessage,
  type LiveMessage,
  type LiveUpdateMessage,
} from "../types/live.js";

export const DEFAULT_LIVE_BACKOFF_MS: readonly number[] = [
  1000, 2000, 4000, 8000, 15000,
];

export interface LiveWebSocketOptions {
  /** Handshake headers. Node's built-in WebSocket sends them; browsers send cookies instead. */
  headers?: Record<string, string>;
  protocols?: string | string[];
}

/** The part of a WebSocket the live client uses; a real WebSocket or a test double satisfies it. */
export interface WebSocketLike {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose:
    | ((event: { code?: number; reason?: string; wasClean?: boolean }) => void)
    | null;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (
  url: string,
  options: LiveWebSocketOptions,
) => WebSocketLike;

export interface LiveCloseInfo {
  /** WebSocket close code (1000 for a manual close, 1006 when connecting failed). */
  code: number;
  reason: string;
  /** True when the client will try again by itself. */
  willReconnect: boolean;
}

export interface LiveOptions {
  /** Every decoded message, including hello and ping. */
  onMessage?: (message: LiveMessage) => void;
  onHello?: (message: LiveHelloMessage) => void;
  onUpdate?: (message: LiveUpdateMessage) => void;
  onOpen?: () => void;
  onClose?: (info: LiveCloseInfo) => void;
  onError?: (error: unknown) => void;
  /**
   * Reconnect after a lost connection with the backoff delays. Defaults to true. The client stops when
   * closed manually or when the server closes with 4401 (unauthenticated) or 4403 (not a member).
   */
  autoReconnect?: boolean;
  /** Delays between attempts; the last one repeats. Defaults to 1, 2, 4, 8, then 15 seconds. */
  backoffMs?: readonly number[];
  /** WebSocket factory; defaults to the client's `webSocket` option or the global WebSocket. */
  webSocket?: WebSocketFactory;
  protocols?: string | string[];
  /** Extra handshake headers, merged with the bearer token (when one is set). */
  headers?: Record<string, string>;
  /** Closes the connection when aborted. */
  signal?: AbortSignal;
}

export interface LiveConnection {
  /** Closes the connection and cancels any pending reconnect. */
  close(code?: number, reason?: string): void;
  /** True once closed for good: manually or because the server refused the connection. */
  readonly closed: boolean;
}

interface WebSocketConstructor {
  new (url: string, protocols?: string | string[]): unknown;
}

interface NodeWebSocketConstructor {
  new (
    url: string,
    init: { headers?: Record<string, string>; protocols?: string | string[] },
  ): unknown;
}

/**
 * Default factory. In Node it passes the handshake headers through the WebSocketInit object that Node's
 * built-in WebSocket accepts, so bearer tokens work; browsers only accept subprotocols and send their
 * session cookie automatically.
 */
export function defaultWebSocketFactory(
  url: string,
  options: LiveWebSocketOptions = {},
): WebSocketLike {
  const scope = globalThis as {
    WebSocket?: WebSocketConstructor;
    process?: { versions?: { node?: string } };
  };
  const Ctor = scope.WebSocket;
  if (Ctor === undefined) {
    throw new Error(
      "No global WebSocket available; pass a `webSocket` factory to connect()",
    );
  }
  const headers = options.headers;
  const hasHeaders = headers !== undefined && Object.keys(headers).length > 0;
  const isNode = scope.process?.versions?.node !== undefined;
  if (hasHeaders && isNode) {
    const init: {
      headers?: Record<string, string>;
      protocols?: string | string[];
    } = { headers };
    if (options.protocols !== undefined) init.protocols = options.protocols;
    const NodeCtor = Ctor as unknown as NodeWebSocketConstructor;
    return new NodeCtor(url, init) as WebSocketLike;
  }
  const socket =
    options.protocols === undefined
      ? new Ctor(url)
      : new Ctor(url, options.protocols);
  return socket as WebSocketLike;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isLiveMessage(value: unknown): value is LiveMessage {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (value.type === "ping") return true;
  if (value.type === "hello") {
    return (
      typeof value.serverTime === "number" &&
      typeof value.worldNow === "number"
    );
  }
  if (value.type === "update") {
    return (
      Array.isArray(value.topics) &&
      value.topics.every((topic) => typeof topic === "string") &&
      (value.villageIds === undefined ||
        (Array.isArray(value.villageIds) &&
          value.villageIds.every((id) => typeof id === "string"))) &&
      typeof value.serverTime === "number" &&
      typeof value.worldNow === "number"
    );
  }
  return false;
}

/** The `GET /api/v1/live?world={wid}` WebSocket: refresh hints for one world. */
export class LiveApi {
  constructor(
    private readonly http: HttpClient,
    private readonly defaultWebSocket?: WebSocketFactory,
  ) {}

  /** The WebSocket URL for a world, derived from the client's base URL (http → ws, https → wss). */
  url(worldId: number): string {
    const path = `/api/v1/live?world=${encodeURIComponent(String(worldId))}`;
    const scope = globalThis as { location?: { href: string } };
    const base = scope.location?.href;
    let resolved: URL;
    try {
      resolved = new URL(this.http.url(path), base);
    } catch (cause) {
      throw new Error(
        "Cannot build a WebSocket URL from a relative baseUrl outside a browser; pass an absolute baseUrl",
        { cause },
      );
    }
    if (resolved.protocol === "http:") resolved.protocol = "ws:";
    else if (resolved.protocol === "https:") resolved.protocol = "wss:";
    return resolved.toString();
  }

  /**
   * Connects to a world's live refresh hints. Requires a session (bearer token or cookie) of a member or
   * of the world's host.
   */
  connect(worldId: number, options: LiveOptions = {}): LiveConnection {
    const factory =
      options.webSocket ?? this.defaultWebSocket ?? defaultWebSocketFactory;
    const autoReconnect = options.autoReconnect ?? true;
    const delays =
      options.backoffMs !== undefined && options.backoffMs.length > 0
        ? options.backoffMs
        : DEFAULT_LIVE_BACKOFF_MS;
    const url = this.url(worldId);

    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    const token = this.http.getToken();
    const hasAuthorization = Object.keys(headers).some(
      (key) => key.toLowerCase() === "authorization",
    );
    if (token !== null && token !== "" && !hasAuthorization) {
      headers.Authorization = `Bearer ${token}`;
    }
    const handshakeHeaders =
      Object.keys(headers).length > 0 ? headers : undefined;

    let socket: WebSocketLike | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let finishReported = false;
    let attempt = 0;
    const userOnClose = options.onClose;
    const signal = options.signal;
    let onAbort: (() => void) | undefined;

    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const stopForGood = () => {
      stopped = true;
      clearTimer();
      if (signal !== undefined && onAbort !== undefined) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const reportClose = (
      code: number,
      reason: string,
      willReconnect: boolean,
    ) => {
      if (finishReported) return;
      finishReported = true;
      userOnClose?.({ code, reason, willReconnect });
    };

    const reconnectOrStop = (code: number, reason: string) => {
      const willReconnect =
        autoReconnect &&
        code !== LIVE_CLOSE.unauthenticated &&
        code !== LIVE_CLOSE.notMember;
      if (!willReconnect) stopForGood();
      reportClose(code, reason, willReconnect);
      // onClose may have called close(); do not schedule after that.
      if (!willReconnect || stopped) return;
      const delay = delays[Math.min(attempt, delays.length - 1)] ?? 1000;
      attempt += 1;
      timer = setTimeout(() => {
        timer = undefined;
        open();
      }, delay);
    };

    const detach = (ws: WebSocketLike) => {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
    };

    const open = () => {
      if (stopped) return;
      finishReported = false;
      let ws: WebSocketLike;
      try {
        ws = factory(url, {
          headers: handshakeHeaders,
          protocols: options.protocols,
        });
      } catch (error) {
        options.onError?.(error);
        reconnectOrStop(1006, "connect failed");
        return;
      }
      socket = ws;

      ws.onopen = () => {
        if (stopped || socket !== ws) return;
        options.onOpen?.();
      };
      ws.onmessage = (event) => {
        if (stopped || socket !== ws) return;
        let message: LiveMessage;
        try {
          const raw =
            typeof event.data === "string" ? event.data : String(event.data);
          const parsed: unknown = JSON.parse(raw);
          if (!isLiveMessage(parsed)) {
            throw new Error("Unexpected live message shape");
          }
          message = parsed;
        } catch (error) {
          options.onError?.(error);
          return;
        }
        if (message.type === "hello") {
          attempt = 0;
          options.onHello?.(message);
        } else if (message.type === "update") {
          options.onUpdate?.(message);
        }
        options.onMessage?.(message);
      };
      ws.onerror = (event) => {
        if (stopped || socket !== ws) return;
        options.onError?.(event);
      };
      ws.onclose = (event) => {
        if (socket !== ws) return;
        socket = null;
        if (stopped) return;
        const code = typeof event.code === "number" ? event.code : 1006;
        const reason = typeof event.reason === "string" ? event.reason : "";
        reconnectOrStop(code, reason);
      };
    };

    const connection: LiveConnection = {
      get closed() {
        return stopped;
      },
      close(code = 1000, reason = "") {
        if (stopped) return;
        stopForGood();
        const ws = socket;
        socket = null;
        if (ws !== null) {
          detach(ws);
          try {
            ws.close(code, reason);
          } catch (error) {
            options.onError?.(error);
          }
        }
        reportClose(code, reason, false);
      },
    };

    if (signal?.aborted) {
      stopped = true;
      return connection;
    }
    if (signal !== undefined) {
      onAbort = () => connection.close(1000, "aborted");
      signal.addEventListener("abort", onAbort, { once: true });
    }

    open();
    return connection;
  }
}
