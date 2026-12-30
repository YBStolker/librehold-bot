/** A blocker explains why an order is refused; `kind` names it and the rest carries its values. */
export type Blocker = { kind: string } & Record<string, unknown>;

/**
 * A refused request: a code with the values its message needs. The server sends codes and values only; the
 * client words them in the player's language.
 */
export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the request never got a response. */
    readonly status: number,
    readonly code: string,
    readonly params?: Record<string, unknown>,
    readonly blockers?: Blocker[],
    /** The request field the server rejected, when the refusal names one. */
    readonly field?: string,
    options?: { cause?: unknown },
  ) {
    super(
      code,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ApiError";
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
