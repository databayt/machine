// report — the block's fixed numbers and the map from a server error to its dictionary key.
import type { ReportDictKey } from "./dictionary"
import type { ReportError } from "./schema"

export const COOLDOWN_MS = 60_000
export const DESKTOP_QUERY = "(min-width: 768px)"

export const ERROR_KEY: Record<ReportError, ReportDictKey> = {
  invalid: "errorInvalid",
  unavailable: "errorUnavailable",
  config: "errorConfig",
  unauthorized: "errorGeneric",
}
