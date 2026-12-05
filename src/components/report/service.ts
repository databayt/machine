// Server side of the report block: validates what a browser sent against the zod schema. Kept apart from
// `payload.ts` so the client never loads zod for it.
import { reportSubmissionSchema, type ReportReporter } from "./schema"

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
