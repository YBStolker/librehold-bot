import type { Locale } from "./common.js";

/** The signed-in account as `GET /api/v1/me` returns it. */
export interface Account {
  id: number;
  username: string;
  isAdmin: boolean;
  isGuest: boolean;
  locale: Locale;
  tutorialDone: boolean;
}

/** The reply of register, login and guest: the account plus its session token. */
export interface Session {
  account: Account;
  token: string;
}

export interface RegisterInput {
  username: string;
  password: string;
  passwordConfirm: string;
  locale?: Locale;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface GuestInput {
  locale?: Locale;
}

export interface ClaimInput {
  username: string;
  password: string;
  passwordConfirm: string;
}

/** What a player may change about their own account. */
export interface UpdateMeInput {
  locale?: Locale;
  tutorialDone?: boolean;
  /** Renames a guest account. */
  username?: string;
}
