// The report block's constants and their types: no zod, so the always-mounted dialog and the console buffer
// do not pull the validation library into the home route. `schema.ts` re-exports all of this.

export const REPORT_CATEGORIES = [
  "visual",
  "broken",
  "data",
  "slow",
  "confusing",
  "auth",
  "i18n",
  "other",
] as const
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]

export const REPORT_SEVERITIES = ["low", "medium", "high", "critical"] as const
export type ReportSeverity = (typeof REPORT_SEVERITIES)[number]

export const REPORT_STATUSES = [
  "open",
  "triaged",
  "in-progress",
  "resolved",
  "closed-not-planned",
] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

export const REPORT_LIMITS = {
  anonymous: { minChars: 30, minTokens: 5 },
  authenticated: { minChars: 10, minTokens: 3 },
  /** People who cannot sign in are anonymous by definition (login pages). */
  support: { minChars: 10, minTokens: 3 },
  maxChars: 2000,
  steps: 1000,
  expected: 500,
  actual: 500,
  consoleErrors: { max: 10, maxChars: 300 },
  /** The ring buffer keeps more than is sent; the newest `consoleErrors.max` go out. */
  bufferSize: 20,
  image: { maxBytes: 2 * 1024 * 1024 },
  audio: { maxBytes: 3 * 1024 * 1024, maxSeconds: 60 },
} as const
