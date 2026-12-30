export const REPORT_KINDS = ["bug", "player", "question", "other"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const PROBLEM_REPORT_STATUSES = ["new", "read", "done"] as const;
export type ProblemReportStatus = (typeof PROBLEM_REPORT_STATUSES)[number];

/** A message to the admin: a bug, a player to look at, a question. */
export interface ReportInput {
  kind: ReportKind;
  text: string;
  email?: string;
  worldId?: number;
  screen?: string;
  build?: string;
  userAgent?: string;
}

export interface ProblemReport {
  id: number;
  /** RFC 3339 timestamp. */
  createdAt: string;
  kind: ReportKind;
  text: string;
  email: string;
  accountId?: number;
  /** Empty for a visitor or a deleted account. */
  username: string;
  worldId?: number;
  worldName: string;
  screen: string;
  build: string;
  userAgent: string;
  status: ProblemReportStatus;
  closedAt?: string;
}
