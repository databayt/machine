import { REPORT_LIMITS } from "./schema"

/**
 * A tiny ring buffer of the page's recent errors, installed once per page.
 * It keeps the last `bufferSize` console.error / window error /
 * unhandledrejection messages, each truncated; a report sends the newest 10.
 * Messages can hold personal data: the service scrubs emails, phone numbers
 * and tokens before anything reaches a (possibly public) issue.
 */

const MAX_CHARS = REPORT_LIMITS.consoleErrors.maxChars
const INSTALLED = Symbol.for("databayt.report.console-buffer")

type Target = {
  console: Pick<Console, "error">
  addEventListener?: (type: string, fn: (e: never) => void) => void
}

const buffer: string[] = []

export function describeError(value: unknown): string {
  if (value instanceof Error) {
    const frame = value.stack?.split("\n")[1]?.trim()
    return frame ? `${value.name}: ${value.message} ${frame}` : `${value.name}: ${value.message}`
  }
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

export function pushConsoleError(message: string): void {
  const text = message.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS)
  if (!text) return
  buffer.push(text)
  if (buffer.length > REPORT_LIMITS.bufferSize) buffer.shift()
}

/** Newest-last, at most `max`. */
export function getConsoleErrors(max: number = REPORT_LIMITS.consoleErrors.max): string[] {
  return buffer.slice(-max)
}

export function clearConsoleErrors(): void {
  buffer.length = 0
}

/** Idempotent: installing twice (two triggers on a page, HMR) wraps console.error once. */
export function installConsoleBuffer(target?: Target): boolean {
  const t = target ?? (typeof window !== "undefined" ? (window as unknown as Target) : undefined)
  if (!t) return false
  const flagged = t as unknown as Record<symbol, boolean>
  if (flagged[INSTALLED]) return false
  flagged[INSTALLED] = true

  const original = t.console.error.bind(t.console)
  t.console.error = (...args: unknown[]) => {
    try {
      pushConsoleError(args.map(describeError).join(" "))
    } catch {
      /* never break the page's own logging */
    }
    original(...args)
  }

  t.addEventListener?.("error", ((e: { message?: string; error?: unknown }) => {
    pushConsoleError(e.error ? describeError(e.error) : (e.message ?? "error"))
  }) as (e: never) => void)
  t.addEventListener?.("unhandledrejection", ((e: { reason?: unknown }) => {
    pushConsoleError(`Unhandled rejection: ${describeError(e.reason)}`)
  }) as (e: never) => void)
  return true
}
