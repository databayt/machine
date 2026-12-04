import { z } from "zod"

/**
 * The client-side contract of the report block. Mirrors the numbers of
 * services/report (README "API v1") so the Send button enables exactly when the
 * service will accept the text. The service is additive-only: if it grows a
 * field, add it here; nothing here ever needs to shrink.
 */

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

/** Optional fields never lose a report: a malformed optional value is dropped. */
const opt = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined)
const str = (max: number) => z.string().trim().max(max)

/** What the browser (or the Android app) sends to the app's server. No identity: the server adds it. */
export const reportSubmissionSchema = z.object({
  description: z.string().trim().min(10).max(REPORT_LIMITS.maxChars + 500),
  category: z.enum(REPORT_CATEGORIES).catch("other").default("other"),
  pageUrl: z.string().trim().max(2048).catch("").default(""),
  route: opt(str(300)),
  steps: opt(str(REPORT_LIMITS.steps)),
  expected: opt(str(REPORT_LIMITS.expected)),
  actual: opt(str(REPORT_LIMITS.actual)),
  severityHint: opt(z.enum(REPORT_SEVERITIES)),
  locale: opt(str(20)),
  dir: opt(z.enum(["ltr", "rtl"])),
  viewport: opt(z.string().regex(/^\d{2,5}x\d{2,5}$/)),
  userAgent: opt(str(500)),
  appVersion: opt(str(60)),
  lockVersion: opt(str(60)),
  consoleErrors: z
    .array(z.string())
    .catch([])
    .default([])
    .transform((list) =>
      list
        .slice(-REPORT_LIMITS.consoleErrors.max)
        .map((s) => s.slice(0, REPORT_LIMITS.consoleErrors.maxChars))
    ),
  screenshotKey: opt(str(300)),
  voiceKey: opt(str(300)),
  turnstileToken: opt(str(2048)),
})

export type ReportSubmission = z.infer<typeof reportSubmissionSchema>
/** The shape a caller builds, before defaults and truncation. */
export type ReportSubmissionInput = z.input<typeof reportSubmissionSchema>

/** Who is reporting. Resolved on the server by the app's `getReporter()`; never trusted from the browser. */
export interface ReportReporter {
  /** Present = authenticated. */
  id?: string
  /** Used by the service only for team detection; never stored or printed. */
  email?: string
  role?: string
  name?: string
  /** Hogwarts sends its schoolId. */
  tenantId?: string
}

export type ReportError =
  /** The service refused the body (description missing / too short). */
  | "invalid"
  /** The service or the network is down; nothing was filed. */
  | "unavailable"
  /** REPORT_* env missing or the service rejected the app credentials/origin: an integration error. */
  | "config"
  /** The mobile route had no bearer identity. */
  | "unauthorized"

export type SubmitResult =
  | {
      ok: true
      ref: string
      /** `received` = stored, a human will see it; `filed` = a GitHub issue exists. Never fake a number. */
      status: "received" | "filed"
      issue?: { number: number; url: string }
    }
  | { ok: false; error: ReportError }

export interface MyReport {
  ref: string
  title: string
  status: ReportStatus
  kind: string
  updatedAt: string
  issueUrl?: string
}

export type MineResult =
  | { ok: true; reports: MyReport[] }
  | { ok: false; error: ReportError | "signed-out" }

export type UploadResult =
  | { ok: true; key: string }
  | { ok: false; error: ReportError | "too-large" | "unsupported" }
