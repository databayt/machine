"use client"

// The Needs list and its dialog — every open thing that waits on this person. J/K move, 1-9 or Enter open (only
// while the dialog is open). Refreshes every 60 s while the window shows, and when it gets focus. The entry is a
// quiet text link on the Issues page (menu/home.tsx); there is no page and no sidebar entry.
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { openExternal } from "../brainstorm/actions"
import { tr } from "../chat/config"
import { useInMachine } from "../shell/content"
import { loadNeeds, type Loaded } from "./actions"
import { COPY, KIND, REFRESH_MS } from "./config"
import { NeedsSkeleton } from "./loading"
import { moveFocus, targetOf, waited, type Row } from "./pure"
import { redTitle } from "./red"
import { ReportRow } from "./report-row"

/** The dialog: a shadcn Dialog around the list; the keys listen only while it is open. */
export function NeedsDialog({ lang, open, onOpenChange }: { lang: Locale; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = tr(lang === "ar")
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl" dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle>{t(COPY.title)}</DialogTitle>
          <DialogDescription className="sr-only">{t(COPY.title)}</DialogDescription>
        </DialogHeader>
        {open && <NeedsList lang={lang} active onNavigate={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

export function NeedsList({ lang, active, onNavigate }: { lang: Locale; /** Keys and refresh run only while true. */ active: boolean; /** A row left for a route (the dialog closes). */ onNavigate?: () => void }) {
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
      }
      else void openExternal(target.url)
    },
    [lang, router, onNavigate],
  )

  useEffect(() => {
    setFocus((f) => Math.min(f, Math.max(rows.length - 1, 0)))
  }, [rows.length])

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select, [contenteditable], [data-row-actions]")) return
      if (e.key === "Enter") return void open(rows[focus])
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
                  <li key={r.id}>
                    <ReportRow row={r} index={i} focused={i === focus} isAr={isAr} t={t} now={now} onOpen={() => (setFocus(i), open(r))} onDone={() => void refresh()} />
                  </li>
                ) : (
                <li key={r.id}>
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
