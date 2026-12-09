"use client"

import { ChevronRight, Loader2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { providersSetup, providersStatus } from "./actions"
import { providersCopy as c } from "./config"
import { Detail } from "./provider-detail"
import { BackButton, dot, pill, Tier, word, type T } from "./provider-parts"
import { dollars, figures, fillNode } from "./providers-format"
import type { ProvidersView } from "./types"

/**
 * Settings → Model → Providers: one row per source in kun's catalog, merged with its harvest ledger.
 * A list that swaps for the row's own screen: nothing scrolls past one list, nothing is a link.
 */
export function Providers({ lang, t, onBack }: { lang: Locale; t: T; onBack: () => void }) {
  const [view, setView] = useState<ProvidersView | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const v = await providersStatus()
    if (v) setView(v)
  }, [])

  useEffect(() => {
    reload().catch((e) => setError(String(e)))
  }, [reload])

  async function setup() {
    setBusy(true)
    setError(null)
    try {
      setView(await providersSetup())
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const row = view?.rows.find((r) => r.id === open)
  if (view && row) {
    return (
      <Detail
        key={row.id}
        row={row}
        lang={lang}
        t={t}
        onBack={() => setOpen(null)}
        onView={setView}
      />
    )
  }

  const anyReady = view?.combos.some((x) => x.ready) ?? false
  const needsSetup = !!view && (view.gateway !== "ok" || !anyReady)
  const headline = !view
    ? t(c.loading)
    : view.gateway === "missing"
      ? t(c.gatewayMissing)
      : view.gateway === "down"
        ? t(c.gatewayDown)
        : view.pool_ready
          ? t(c.poolReady)
          : t(c.poolNotReady)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BackButton t={t} onClick={onBack} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className={cn("size-2 rounded-full", view?.gateway === "ok" && view.pool_ready ? "bg-emerald-500" : "bg-amber-500")} aria-hidden />
          {headline}
        </span>
        {dollars(view?.cost_usd_today, lang) && (
          <span className="text-muted-foreground text-xs">{fillNode(t(c.poolCostToday), { n: dollars(view?.cost_usd_today, lang) ?? "" })}</span>
        )}
        {view?.stale && <span className="text-muted-foreground text-xs">{t(c.stale)}</span>}
        {needsSetup && view?.scripts_ready && view.gateway !== "missing" && (
          <button type="button" onClick={() => void setup()} disabled={busy} className={cn(pill, "bg-foreground text-background hover:bg-foreground/90")}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : t(c.setUp)}
          </button>
        )}
      </div>
      {view && !view.scripts_ready && <p className="text-muted-foreground text-sm">{t(c.noScripts)}</p>}
      {view?.error && <p className="text-destructive text-sm">{view.error}</p>}
      {error && <p className="text-destructive text-sm">{error}</p>}
      {view && view.combos.length > 0 && (
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {view.combos.map((x) => (
            <span key={x.name} className="bg-muted text-muted-foreground flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs">
              <span className={cn("size-1.5 rounded-full", x.ready ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
              {x.name}
            </span>
          ))}
        </div>
      )}
      {view && view.rows.length === 0 && !view.error && <p className="text-muted-foreground text-sm">{t(c.empty)}</p>}
      <ul className="flex flex-col gap-2">
        {view?.rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => setOpen(r.id)}
              className="bg-background hover:bg-muted/50 flex w-full min-w-0 items-center gap-3 rounded-2xl p-4 text-start transition-colors"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold">
                    <bdi>{r.name}</bdi>
                  </span>
                  <Tier row={r} t={t} />
                </span>
                <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <span className={cn("size-1.5 shrink-0 rounded-full", dot(r.status))} aria-hidden />
                  {word(c.status, r.status, t)}
                  {figures(r, t, lang).slice(0, 2).map((f) => (
                    <span key={f} className="truncate">
                      · {f}
                    </span>
                  ))}
                </span>
              </span>
              <ChevronRight className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
