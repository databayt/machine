"use client"

// Queue issues: the list of every open thing that waits on this person, in a dialog. An issue opens inside the
// dialog as GitHub's own page (tasks/issue-page.tsx); a chat or a draft goes to its screen. J/K move, 1-9 or Enter open (only
// while the dialog is open). Refreshes every 60 s while the window shows, and when it gets focus. The entry is a
// quiet text link on the Issues page (menu/home.tsx); there is no page and no sidebar entry.
import { ChevronLeftIcon, ExternalLinkIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { openExternal } from "../brainstorm/actions"
import { tr } from "../chat/config"
import { useInMachine } from "../shell/content"
import { IssuePage } from "../tasks/issue-page"
import type { IssueAt } from "../tasks/issue-page-pure"
import { loadNeeds, type Loaded } from "./actions"
import { COPY, KIND, REFRESH_MS } from "./config"
import { NeedsSkeleton } from "./loading"
import { moveFocus, targetOf, waited, type Row } from "./pure"
import { redTitle } from "./red"
import { ReportRow } from "./report-row"

const bar = "inline-flex items-center gap-1 rounded text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"

/**
 * The dialog: the list, or the issue opened from it. The list stays mounted under the issue, so Back finds it where it
 * was; its keys listen only while it shows. The issue page is as wide as the dialog, 672 px.
 */
export function NeedsDialog({ lang, open, onOpenChange }: { lang: Locale; open: boolean; onOpenChange: (open: boolean) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  // The issues opened one from another; Back leaves the last.
  const [trail, setTrail] = useState<IssueAt[]>([])
  const at = trail.at(-1)
  const back = () => setTrail((l) => l.slice(0, -1))
  const change = (o: boolean) => {
    if (!o) setTrail([])
    onOpenChange(o)
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        className={cn("flex flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl", at ? "h-[88vh]" : "max-h-[80vh]")}
        dir={isAr ? "rtl" : "ltr"}
        onEscapeKeyDown={(e) => {
          if (!at) return
          e.preventDefault()
          back()
        }}
      >
        {at && (
          <>
            <div className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5">
              <button key={trail.length} type="button" autoFocus onClick={back} className={bar}>
                <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" /> {t(COPY.back)}
              </button>
              <button type="button" onClick={() => void openExternal(`https://github.com/databayt/${at.repo}/issues/${at.number}`)} className={bar}>
                {t(COPY.onGithub)} <ExternalLinkIcon aria-hidden className="size-3.5" />
              </button>
            </div>
            <div key={`${trail.length}:${at.repo}#${at.number}`} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
              <IssuePage at={at} onOpen={(to) => setTrail((l) => [...l, to])} />
            </div>
          </>
        )}
        <div className={cn("flex min-h-0 flex-col gap-4 overflow-y-auto p-5", at && "hidden")}>
          <DialogHeader>
            <DialogTitle>{t(COPY.title)}</DialogTitle>
            <DialogDescription className="sr-only">{t(COPY.title)}</DialogDescription>
          </DialogHeader>
          {open && <NeedsList lang={lang} active={!at} onNavigate={() => change(false)} onIssue={(to) => setTrail([to])} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function NeedsList({ lang, active, onNavigate, onIssue }: { lang: Locale; /** Keys and refresh run only while true. */ active: boolean; /** A row left for a route (the dialog closes). */ onNavigate?: () => void; /** An issue was chosen. */ onIssue: (at: IssueAt) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const router = useRouter()
  const inApp = useInMachine()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [focus, setFocus] = useState(0)
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    if (!inApp || busy.current) return
    busy.current = true
    try {
      setData(await loadNeeds())
      setError(null)
    } catch (e) {
      setError(String(e))
    } finally {
      busy.current = false
    }
  }, [inApp])

  useEffect(() => {
    if (!active) return
    void refresh()
    const on = () => void refresh()
    window.addEventListener("focus", on)
    return () => window.removeEventListener("focus", on)
  }, [refresh, active])
  useVisibleInterval(() => void refresh(), inApp && active ? REFRESH_MS : null)

  const rows = data?.rows ?? []
  const open = useCallback(
    (r: Row | undefined) => {
      const target = r && targetOf(r, lang)
      if (!target) return
      if (target.kind === "route") {
        onNavigate?.()
        router.push(target.path)
      } else if (target.kind === "issue") onIssue(target.at)
      else void openExternal(target.url)
    },
    [lang, router, onNavigate, onIssue],
  )

  useEffect(() => {
    setFocus((f) => Math.min(f, Math.max(rows.length - 1, 0)))
  }, [rows.length])

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select, [contenteditable], [data-row-actions]")) return
      if (e.key === "Enter") {
        // Ours alone: the same press must not also land on Back, which takes the focus when an issue opens.
        e.preventDefault()
        return open(rows[focus])
      }
      const next = moveFocus(e.key, focus, rows.length)
      if (next === null) return
      e.preventDefault()
      setFocus(next)
      if (/^[1-9]$/.test(e.key)) open(rows[next])
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, focus, rows, open])

  const now = Date.now()
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {error && !data ? (
        <p className="text-muted-foreground text-sm">{error}</p>
      ) : !data ? (
        <NeedsSkeleton />
      ) : (
        <>
          {data.rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t(COPY.empty)}</p>
          ) : (
            <ul className="bg-muted/30 divide-border/60 divide-y overflow-hidden rounded-2xl">
              {data.rows.map((r, i) =>
                r.kind === "report-hold" ? (
                  <li key={r.id} onFocus={() => setFocus(i)}>
                    <ReportRow row={r} index={i} focused={i === focus} isAr={isAr} t={t} now={now} onOpen={() => (setFocus(i), open(r))} onDone={() => void refresh()} />
                  </li>
                ) : (
                <li key={r.id} onFocus={() => setFocus(i)}>
                  <button
                    type="button"
                    onClick={() => (setFocus(i), open(r))}
                    aria-current={i === focus}
                    className={cn("flex w-full min-w-0 items-start gap-3 px-4 py-3.5 text-start transition-colors", i === focus ? "bg-muted/60" : "hover:bg-muted/50")}
                  >
                    <kbd className="text-muted-foreground bg-muted mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[11px]">{i < 9 ? i + 1 : ""}</kbd>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-medium">
                        <bdi>{r.kind === "chat-limit" ? r.source.replace("agent:", "") : r.kind === "main-red" ? redTitle(r, now, isAr) : r.title}</bdi>
                      </span>
                      <span className="text-muted-foreground truncate text-sm">
                        {t(KIND[r.kind])} · <bdi>{r.source}</bdi>
                      </span>
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">{waited(r.at, now, isAr)}</span>
                  </button>
                </li>
                ),
              )}
            </ul>
          )}
          {data.failed.length > 0 && (
            <p className="text-muted-foreground text-xs">
              {t(COPY.partial)} {data.failed.map((f) => t(COPY.sources[f as keyof typeof COPY.sources])).join("، ")}
            </p>
          )}
        </>
      )}
    </div>
  )
}
