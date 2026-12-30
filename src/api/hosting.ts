import type { HttpClient, RequestOptions } from "../http.js";
import type { PlayerId } from "../types/common.js";
import type {
  HostAction,
  HostedCard,
  HostForm,
  InviteInfo,
  JoinResult,
} from "../types/lobby.js";

export interface InviteCodeResult {
  inviteCode: string;
}

/** Player-world hosting endpoints: `/api/v1/hosted`, `/api/v1/worlds/{wid}/host*` and invites. */
export class HostingApi {
  constructor(private readonly http: HttpClient) {}

  /** Opens the account's player world; it waits for the host to start it. */
  create(form: HostForm, options?: RequestOptions): Promise<HostedCard> {
    return this.http.request<HostedCard>(
      "POST",
      "/api/v1/hosted",
      form,
      options,
    );
  }

  /** Runs one host control and returns the host card, or null once a waiting world was closed. */
  action(
    worldId: number,
    action: "invite",
    body?: undefined,
    options?: RequestOptions,
  ): Promise<InviteCodeResult>;
  action(
    worldId: number,
    action: "kick",
    body: { playerId: PlayerId },
    options?: RequestOptions,
  ): Promise<HostedCard | null>;
  action(
    worldId: number,
    action: Exclude<HostAction, "invite" | "kick">,
    body?: undefined,
    options?: RequestOptions,
  ): Promise<HostedCard | null>;
  /** Runs one host control by its raw action name. */
  action(
    worldId: number,
    action: HostAction,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<HostedCard | InviteCodeResult | null>;
  async action(
    worldId: number,
    action: HostAction,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<HostedCard | InviteCodeResult | null> {
    const result = await this.http.request<
      HostedCard | InviteCodeResult | undefined
    >("POST", `/api/v1/worlds/${worldId}/host/${action}`, body, options);
    return result ?? null;
  }

  /** Starts the world's clock from world time 0. */
  start(worldId: number, options?: RequestOptions): Promise<HostedCard | null> {
    return this.action(worldId, "start", undefined, options);
  }

  /** Pauses a running world (10 minutes at a time, 30 minutes in total). */
  pause(worldId: number, options?: RequestOptions): Promise<HostedCard | null> {
    return this.action(worldId, "pause", undefined, options);
  }

  /** Resumes a host-paused world. */
  resume(worldId: number, options?: RequestOptions): Promise<HostedCard | null> {
    return this.action(worldId, "resume", undefined, options);
  }

  /** Ends the game now; a world still waiting is deleted and the reply is null. */
  end(worldId: number, options?: RequestOptions): Promise<HostedCard | null> {
    return this.action(worldId, "end", undefined, options);
  }

  /** Removes a player from the world for good. */
  kick(
    worldId: number,
    playerId: PlayerId,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return this.action(worldId, "kick", { playerId }, options);
  }

  /** Replaces the invite code; the old invite link stops working. */
  replaceInvite(
    worldId: number,
    options?: RequestOptions,
  ): Promise<InviteCodeResult> {
    return this.action(worldId, "invite", undefined, options);
  }

  /** Sets whether only registered (non-guest) accounts may join. */
  setJoinRule(
    worldId: number,
    registeredOnly: boolean,
    options?: RequestOptions,
  ): Promise<HostedCard | null> {
    return this.http
      .request<HostedCard | undefined>(
        "PATCH",
        `/api/v1/worlds/${worldId}/host`,
        { registeredOnly },
        options,
      )
      .then((card) => card ?? null);
  }

  /** What an invite link shows anyone who has it. */
  inviteInfo(code: string, options?: RequestOptions): Promise<InviteInfo> {
    return this.http.request<InviteInfo>(
      "GET",
      `/api/v1/public/invites/${encodeURIComponent(code)}`,
      undefined,
      options,
    );
  }

  /** Joins the world an invite opens (or, for the host, opens the watch view). */
  joinInvite(code: string, options?: RequestOptions): Promise<JoinResult> {
    return this.http.request<JoinResult>(
      "POST",
      `/api/v1/invites/${encodeURIComponent(code)}/join`,
      undefined,
      options,
    );
  }
}
