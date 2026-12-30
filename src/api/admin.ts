import type { HttpClient, RequestOptions } from "../http.js";
import type {
  AdminAccount,
  AdminWorld,
  CreateWorldInput,
  UpdateWorldInput,
} from "../types/admin.js";
import type { HostSettings } from "../types/lobby.js";
import type {
  ProblemReport,
  ProblemReportStatus,
} from "../types/reports.js";

/** Admin endpoints under `/api/v1/admin`; all need an admin session. */
export class AdminApi {
  constructor(private readonly http: HttpClient) {}

  /** Every account on the server. */
  accounts(options?: RequestOptions): Promise<AdminAccount[]> {
    return this.http.request<AdminAccount[]>(
      "GET",
      "/api/v1/admin/accounts",
      undefined,
      options,
    );
  }

  /** Sets a new password and logs that account out everywhere. */
  resetPassword(
    accountId: number,
    password: string,
    options?: RequestOptions,
  ): Promise<void> {
    return this.http.request<void>(
      "POST",
      `/api/v1/admin/accounts/${accountId}/password`,
      { password },
      options,
    );
  }

  /** Every world with its status, counts, settings and (once over) how its game ended. */
  worlds(options?: RequestOptions): Promise<AdminWorld[]> {
    return this.http.request<AdminWorld[]>(
      "GET",
      "/api/v1/admin/worlds",
      undefined,
      options,
    );
  }

  /** Creates a long world; settings left out keep the server defaults. */
  createWorld(
    input: CreateWorldInput,
    options?: RequestOptions,
  ): Promise<{ id: number }> {
    return this.http.request<{ id: number }>(
      "POST",
      "/api/v1/admin/worlds",
      input,
      options,
    );
  }

  /** Changes the changeable settings of a running world and/or its open/closed status. */
  updateWorld(
    worldId: number,
    patch: UpdateWorldInput,
    options?: RequestOptions,
  ): Promise<void> {
    return this.http.request<void>(
      "PATCH",
      `/api/v1/admin/worlds/${worldId}`,
      patch,
      options,
    );
  }

  /** Pauses a world's clock. */
  pauseWorld(worldId: number, options?: RequestOptions): Promise<void> {
    return this.http.request<void>(
      "POST",
      `/api/v1/admin/worlds/${worldId}/pause`,
      undefined,
      options,
    );
  }

  /** Resumes a paused world from where it stopped. */
  resumeWorld(worldId: number, options?: RequestOptions): Promise<void> {
    return this.http.request<void>(
      "POST",
      `/api/v1/admin/worlds/${worldId}/resume`,
      undefined,
      options,
    );
  }

  /** The latest problem reports, newest first. */
  reports(options?: RequestOptions): Promise<ProblemReport[]> {
    return this.http.request<ProblemReport[]>(
      "GET",
      "/api/v1/admin/reports",
      undefined,
      options,
    );
  }

  /** Marks a problem report as new, read or done. */
  setReportStatus(
    reportId: number,
    status: ProblemReportStatus,
    options?: RequestOptions,
  ): Promise<void> {
    return this.http.request<void>(
      "PATCH",
      `/api/v1/admin/reports/${reportId}`,
      { status },
      options,
    );
  }

  /** The admin's limits for player-hosted worlds. */
  hostSettings(options?: RequestOptions): Promise<HostSettings> {
    return this.http.request<HostSettings>(
      "GET",
      "/api/v1/admin/host-settings",
      undefined,
      options,
    );
  }

  /** Changes the limits for player worlds created from now on. */
  setHostSettings(
    settings: HostSettings,
    options?: RequestOptions,
  ): Promise<HostSettings> {
    return this.http.request<HostSettings>(
      "PUT",
      "/api/v1/admin/host-settings",
      settings,
      options,
    );
  }
}
