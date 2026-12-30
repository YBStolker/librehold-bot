import type { HttpClient, RequestOptions } from "../http.js";
import type {
  Account,
  ClaimInput,
  GuestInput,
  LoginInput,
  RegisterInput,
  Session,
  UpdateMeInput,
} from "../types/account.js";

/** Account and session endpoints under `/api/v1/auth` and `/api/v1/me`. */
export class AuthApi {
  constructor(private readonly http: HttpClient) {}

  /** Creates an account and signs it in. Stores the session token unless `autoToken` is off. */
  async register(input: RegisterInput, options?: RequestOptions): Promise<Session> {
    const session = await this.http.request<Session>(
      "POST",
      "/api/v1/auth/register",
      input,
      options,
    );
    if (this.http.autoToken) this.http.setToken(session.token);
    return session;
  }

  /** Signs in with a username and password. Stores the session token unless `autoToken` is off. */
  async login(input: LoginInput, options?: RequestOptions): Promise<Session> {
    const session = await this.http.request<Session>(
      "POST",
      "/api/v1/auth/login",
      input,
      options,
    );
    if (this.http.autoToken) this.http.setToken(session.token);
    return session;
  }

  /** Creates a password-less guest account. Stores the session token unless `autoToken` is off. */
  async guest(input: GuestInput = {}, options?: RequestOptions): Promise<Session> {
    const session = await this.http.request<Session>(
      "POST",
      "/api/v1/auth/guest",
      input,
      options,
    );
    if (this.http.autoToken) this.http.setToken(session.token);
    return session;
  }

  /** Turns the signed-in guest into a full account; the session stays valid. */
  claim(input: ClaimInput, options?: RequestOptions): Promise<Account> {
    return this.http.request<Account>(
      "POST",
      "/api/v1/auth/claim",
      input,
      options,
    );
  }

  /** The signed-in account. */
  me(options?: RequestOptions): Promise<Account> {
    return this.http.request<Account>("GET", "/api/v1/me", undefined, options);
  }

  /** Changes the account's locale, tutorial state, or (for a guest) username. */
  updateMe(input: UpdateMeInput, options?: RequestOptions): Promise<Account> {
    return this.http.request<Account>("PATCH", "/api/v1/me", input, options);
  }

  /** Ends the session; clears the stored token unless `autoToken` is off. */
  async logout(options?: RequestOptions): Promise<void> {
    await this.http.request<void>(
      "POST",
      "/api/v1/auth/logout",
      undefined,
      options,
    );
    if (this.http.autoToken) this.http.setToken(null);
  }
}
