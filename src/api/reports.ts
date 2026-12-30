import type { HttpClient, RequestOptions } from "../http.js";
import type { ReportInput } from "../types/reports.js";

/** Problem reports under `/api/v1/reports`; works signed in or anonymously. */
export class ReportsApi {
  constructor(private readonly http: HttpClient) {}

  /** Submits a report to the admin and returns its id. */
  submit(
    input: ReportInput,
    options?: RequestOptions,
  ): Promise<{ id: number }> {
    return this.http.request<{ id: number }>(
      "POST",
      "/api/v1/reports",
      input,
      options,
    );
  }
}
