import type { FetchLike } from "../src/index.js";

export interface RecordedCall {
  method: string;
  url: string;
  headers: Headers;
  /** Parsed JSON body, or undefined for a bodyless request. */
  body: unknown;
  rawBody: string | undefined;
  credentials: RequestCredentials | undefined;
  signal: AbortSignal | null | undefined;
}

export interface MockResponse {
  status?: number;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
}

export type Responder = (
  call: RecordedCall,
  index: number,
) => Response | MockResponse | Promise<Response | MockResponse>;

export interface MockFetch {
  fetch: FetchLike;
  calls: RecordedCall[];
}

function toResponse(response: Response | MockResponse): Response {
  if (response instanceof Response) return response;
  const status = response.status ?? 200;
  const headers = new Headers(response.headers);
  if (response.raw !== undefined) {
    return new Response(response.raw, { status, headers });
  }
  if (response.body === undefined || status === 204) {
    return new Response(null, { status, headers });
  }
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }
  return new Response(JSON.stringify(response.body), { status, headers });
}

/** A fetch double that records every request and answers from `responder`. */
export function mockFetch(
  responder: Responder = () => ({ status: 200, body: {} }),
): MockFetch {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (input, init = {}) => {
    const rawBody = typeof init.body === "string" ? init.body : undefined;
    let body: unknown;
    if (rawBody !== undefined) {
      try {
        body = JSON.parse(rawBody) as unknown;
      } catch {
        body = rawBody;
      }
    }
    const call: RecordedCall = {
      method: init.method ?? "GET",
      url: input,
      headers: new Headers(init.headers),
      body,
      rawBody,
      credentials: init.credentials,
      signal: init.signal,
    };
    calls.push(call);
    return toResponse(await responder(call, calls.length - 1));
  };
  return { fetch, calls };
}

export function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
