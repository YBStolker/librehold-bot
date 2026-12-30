import { ApiError, type Blocker } from "./errors.js";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RequestOptions {
  signal?: AbortSignal;
  /** Extra headers for this request; they override the client's headers. */
  headers?: HeadersInit;
}

export interface HttpClientOptions {
  /** Server origin, e.g. `http://localhost:8080`. Defaults to `http://localhost:8080`. */
  baseUrl?: string;
  /** Session token sent as `Authorization: Bearer <token>`. */
  token?: string | null;
  /**
   * When true (the default), register/login/guest store the returned session token on the client and
   * logout clears it. Set false to manage the token yourself (e.g. cookie-only browser sessions).
   */
  autoToken?: boolean;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetch?: FetchLike;
  /** Sent when no bearer token is set (cookie sessions). Defaults to `same-origin`. */
  credentials?: RequestCredentials;
  /** Headers added to every request. */
  headers?: HeadersInit;
  /** Called when the server answers 401 `unauthenticated`. */
  onUnauthenticated?: () => void;
}

interface ErrorPayload {
  code: string;
  params?: Record<string, unknown>;
  blockers?: Blocker[];
  field?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function errorPayload(data: unknown): ErrorPayload {
  if (isRecord(data) && isRecord(data.error)) {
    const raw = data.error;
    const out: ErrorPayload = {
      code: typeof raw.code === "string" ? raw.code : "internal",
    };
    if (isRecord(raw.params)) out.params = raw.params;
    if (Array.isArray(raw.blockers)) out.blockers = raw.blockers as Blocker[];
    if (typeof raw.field === "string") out.field = raw.field;
    return out;
  }
  return { code: "internal" };
}

export const DEFAULT_BASE_URL = "http://localhost:8080";

/** Low-level JSON transport shared by all API domains. */
export class HttpClient {
  readonly baseUrl: string;
  readonly autoToken: boolean;
  private readonly fetchImpl: FetchLike;
  private readonly credentials: RequestCredentials;
  private readonly baseHeaders: HeadersInit | undefined;
  private readonly onUnauthenticated: (() => void) | undefined;
  private token: string | null;

  constructor(options: HttpClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    const globalFetch = (
      globalThis as { fetch?: FetchLike }
    ).fetch;
    const fetchImpl =
      options.fetch ??
      (globalFetch ? (input, init) => globalFetch(input, init) : undefined);
    if (!fetchImpl) {
      throw new Error(
        "No fetch implementation available: use Node 18+ or pass `fetch`",
      );
    }
    this.fetchImpl = fetchImpl;
    this.credentials = options.credentials ?? "same-origin";
    this.baseHeaders = options.headers;
    this.onUnauthenticated = options.onUnauthenticated;
    this.autoToken = options.autoToken ?? true;
    this.token = options.token ?? null;
  }

  getToken(): string | null {
    return this.token;
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  /** Absolute (or browser-relative) URL for an API path such as `/api/v1/me`. */
  url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    const headers = new Headers(this.baseHeaders);
    if (options?.headers !== undefined) {
      new Headers(options.headers).forEach((value, key) => {
        headers.set(key, value);
      });
    }
    const token = this.token;
    const hasToken = token !== null && token !== "";
    if (hasToken) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let payload: string | undefined;
    if (method !== "GET" && method !== "DELETE") {
      // The server's CSRF guard requires JSON for state-changing requests.
      headers.set("Content-Type", "application/json");
      payload = JSON.stringify(body ?? {});
      // Node's fetch does not add Origin like a browser does. On cookie/anonymous
      // state-changing requests (login, guest, register, reports...) the server's
      // sameOrigin guard rejects a missing Origin with 403 "csrf", so derive it
      // from an absolute baseUrl unless the caller already set one.
      if (!hasToken && !headers.has("Origin") && this.baseUrl !== "") {
        try {
          const origin = new URL(this.baseUrl).origin;
          if (origin !== "null") headers.set("Origin", origin);
        } catch {
          // Relative baseUrl: a browser supplies Origin itself.
        }
      }
    }

    let response: Response;
    try {
      response = await this.fetchImpl(this.url(path), {
        method,
        headers,
        body: payload,
        credentials: token ? "omit" : this.credentials,
        signal: options?.signal,
      });
    } catch (cause) {
      throw new ApiError(0, "network", undefined, undefined, undefined, {
        cause,
      });
    }

    let text: string;
    try {
      text = await response.text();
    } catch (cause) {
      throw new ApiError(0, "network", undefined, undefined, undefined, {
        cause,
      });
    }

    let data: unknown;
    if (text !== "") {
      try {
        data = JSON.parse(text) as unknown;
      } catch (cause) {
        if (response.ok) {
          throw new ApiError(
            response.status,
            "invalidResponse",
            undefined,
            undefined,
            undefined,
            { cause },
          );
        }
      }
    }

    if (!response.ok) {
      const error = errorPayload(data);
      if (response.status === 401 && error.code === "unauthenticated") {
        this.onUnauthenticated?.();
      }
      throw new ApiError(
        response.status,
        error.code,
        error.params,
        error.blockers,
        error.field,
      );
    }
    return data as T;
  }
}

export function normalizeBaseUrl(baseUrl: string | undefined): string {
  // An explicit empty string means "same origin" (browser-relative URLs).
  if (baseUrl === undefined) return DEFAULT_BASE_URL;
  return baseUrl.replace(/\/+$/, "");
}

/** Serializes the defined (non-null) query parameters. */
export function query(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded === "" ? "" : `?${encoded}`;
}
