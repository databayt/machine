"use client"

import * as React from "react"
import { ExternalLink, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type {
  MineResult,
  MyReport,
  ReportStatus,
} from "./schema"
import type { ReportDict, ReportDictKey } from "./dictionary"

const STATUS_KEY: Record<ReportStatus, ReportDictKey> = {
  open: "statusOpen",
  triaged: "statusTriaged",
  "in-progress": "statusInProgress",
  resolved: "statusResolved",
  "closed-not-planned": "statusClosedNotPlanned",
}

const STATUS_TONE: Record<ReportStatus, string> = {
  open: "bg-muted text-muted-foreground",
  triaged: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  "in-progress": "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  resolved: "bg-green-500/15 text-green-700 dark:text-green-300",
  "closed-not-planned": "bg-muted text-muted-foreground",
}

export function StatusChip({
  status,
  t,
}: {
  status: ReportStatus
  t: ReportDict
}) {
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_TONE[status]
      )}
    >
      {t[STATUS_KEY[status]]}
    </span>
  )
}

export interface MyReportsProps {
  t: ReportDict
  locale: string
  load: () => Promise<MineResult>
  signInHref?: string
}

/** The caller's own reports with status chips; loads when mounted (the tab opens) and on refresh. */
export function MyReports({ t, locale, load, signInHref }: MyReportsProps) {
  const [state, setState] = React.useState<
    | { phase: "loading" }
    | { phase: "ready"; reports: MyReport[] }
    | { phase: "error"; message: string }
  >({ phase: "loading" })

  const refresh = React.useCallback(async () => {
    setState({ phase: "loading" })
    try {
      const res = await load()
      if (res.ok) setState({ phase: "ready", reports: res.reports })
      else
        setState({
          phase: "error",
          message: res.error === "signed-out" ? t.mineSignedOut : t.mineError,
        })
    } catch {
      setState({ phase: "error", message: t.mineError })
    }
  }, [load, t.mineError, t.mineSignedOut])

  React.useEffect(() => {
    void refresh()
  }, [refresh])

  const date = React.useMemo(
    () => new Intl.DateTimeFormat(locale || undefined, { dateStyle: "medium" }),
    [locale]
  )

  return (
    <div className="flex min-h-0 flex-col gap-3" aria-live="polite">
      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void refresh()}
          disabled={state.phase === "loading"}
        >
          <RefreshCw
            className={cn("size-3.5", state.phase === "loading" && "animate-spin")}
            aria-hidden
          />
          {t.mineRefresh}
        </Button>
      </div>

      {state.phase === "loading" && (
        <p className="text-muted-foreground py-6 text-center text-sm">
          {t.mineLoading}
        </p>
      )}

      {state.phase === "error" && (
        <p className="text-muted-foreground py-6 text-center text-sm" role="status">
          {state.message}{" "}
          {state.message === t.mineSignedOut && signInHref && (
            <a className="underline underline-offset-4" href={signInHref}>
              {t.captchaLink}
            </a>
          )}
        </p>
      )}

      {state.phase === "ready" && state.reports.length === 0 && (
        <p className="text-muted-foreground py-6 text-center text-sm">
          {t.mineEmpty}
        </p>
      )}

      {state.phase === "ready" && state.reports.length > 0 && (
        <ul className="divide-y">
          {state.reports.map((r) => (
            <li key={r.ref} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.title || r.ref}</p>
                <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                  <bdi className="font-mono">{r.ref}</bdi>
                  {r.updatedAt && !Number.isNaN(Date.parse(r.updatedAt)) && (
                    <span>{date.format(new Date(r.updatedAt))}</span>
                  )}
                  {r.issueUrl && (
                    <a
                      className="inline-flex items-center gap-1 underline underline-offset-4"
                      href={r.issueUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.mineOpenIssue}
                      <ExternalLink className="size-3 rtl:-scale-x-100" aria-hidden />
                    </a>
                  )}
                </p>
              </div>
              <StatusChip status={r.status} t={t} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
