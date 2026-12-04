import {
  REPORT_LIMITS,
  reportSubmissionSchema,
  type ReportReporter,
  type ReportSubmission,
  type ReportSubmissionInput,
} from "./schema"

/** Pure helpers: the payload builder (browser) and the service-body builder (server). No DOM, no network. */

/** Origin + path only: a reset or magic-link token in `?token=` must never leave the browser. */
export function sanitizePageUrl(url: string): string {
  if (!url) return ""
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch {
    return url.split(/[?#]/)[0] ?? ""
  }
}

/** Mirror of the service's token count: "asdf asdf asdf" must not enable Send. */
export function countMeaningfulTokens(text: string): number {
  return new Set(
    text
      .toLowerCase()
      .replace(/[ً-ٰ]/g, "")
      .split(/[\s\p{P}]+/u)
      .filter((token) => token.length >= 2)
  ).size
}

export type Floor = { minChars: number; minTokens: number }

export function floorFor(opts: { signedIn?: boolean; lowFloor?: boolean }): Floor {
  if (opts.lowFloor) return REPORT_LIMITS.support
  return opts.signedIn ? REPORT_LIMITS.authenticated : REPORT_LIMITS.anonymous
}

export function meetsFloor(text: string, floor: Floor): boolean {
  const trimmed = text.trim()
  return (
    trimmed.length >= floor.minChars &&
    countMeaningfulTokens(trimmed) >= floor.minTokens
  )
}

/** The slice of `window` the context needs: structural, so tests pass a plain object. */
export interface ContextSource {
  location: { href: string; pathname: string }
  innerWidth: number
  innerHeight: number
  navigator: { userAgent: string; language?: string }
  document: { documentElement: { dir?: string; lang?: string } }
}

export interface ReportContext {
  pageUrl: string
  route: string
  viewport: string
  dir: "ltr" | "rtl"
  locale: string
  userAgent: string
}

/** Auto-captured context. `lang` (the dialog's active language) wins over the document's. */
export function collectContext(
  win: ContextSource,
  lang?: string
): ReportContext {
  const root = win.document.documentElement
  const locale = lang || root.lang || win.navigator.language || ""
  const dir =
    root.dir === "rtl" || root.dir === "ltr"
      ? root.dir
      : locale.toLowerCase().startsWith("ar")
        ? "rtl"
        : "ltr"
  return {
    pageUrl: sanitizePageUrl(win.location.href),
    route: win.location.pathname,
    viewport: `${Math.round(win.innerWidth)}x${Math.round(win.innerHeight)}`,
    dir,
    locale,
    userAgent: win.navigator.userAgent,
  }
}

export interface BuildPayloadInput {
  description: string
  category?: ReportSubmission["category"]
  steps?: string
  expected?: string
  actual?: string
  severityHint?: ReportSubmission["severityHint"]
  context: ReportContext
  consoleErrors?: string[]
  appVersion?: string
  lockVersion?: string
  screenshotKey?: string
  voiceKey?: string
  turnstileToken?: string
}

function blank(v: string | undefined): string | undefined {
  const t = v?.trim()
  return t ? t : undefined
}

/** Browser side: fields + context -> the submission the server action receives. Empty optionals are omitted. */
export function buildReportPayload(input: BuildPayloadInput): ReportSubmissionInput {
  const { context } = input
  return {
    description: input.description.trim(),
    category: input.category ?? "other",
    pageUrl: context.pageUrl,
    route: context.route,
    steps: blank(input.steps),
    expected: blank(input.expected),
    actual: blank(input.actual),
    severityHint: input.severityHint,
    locale: blank(context.locale),
    dir: context.dir,
    viewport: context.viewport,
    userAgent: context.userAgent,
    appVersion: blank(input.appVersion),
    lockVersion: blank(input.lockVersion),
    consoleErrors: input.consoleErrors?.length ? input.consoleErrors : undefined,
    screenshotKey: input.screenshotKey,
    voiceKey: input.voiceKey,
    turnstileToken: input.turnstileToken,
  }
}

/** Remove undefined values so the JSON body stays minimal. */
function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined && v !== "")
  ) as T
}

/**
 * Server side: validate/truncate whatever the browser (or Android) sent, then
 * attach the identity the server resolved. Anything identity-shaped in `raw`
 * is dropped by the schema: the reporter is never the browser's claim.
 * Returns null when the body violates the contract (the service would 422).
 */
export function buildServiceBody(
  raw: unknown,
  reporter: ReportReporter | null
): Record<string, unknown> | null {
  const parsed = reportSubmissionSchema.safeParse(raw)
  if (!parsed.success) return null
  const { tenantId, ...who } = reporter ?? {}
  const body: Record<string, unknown> = compact({ ...parsed.data })
  const reporterObj = compact(who)
  if (Object.keys(reporterObj).length) body.reporter = reporterObj
  if (tenantId) body.tenantId = tenantId
  return body
}
