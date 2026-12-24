"use client"

// orderchain — the Tools tab: the accounts this computer works through with their true state, then the clone's own list of tools
// with what each does and, for one that is not ready, why.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { Dot, Muted, Pill, type T, word } from "../support/parts"
import { inApp, loadTools } from "./actions"
import { accounts, copy, states } from "./config"
import { type Account, modelName, type Tools, whenOf } from "./pure"
import { TroubleLine } from "./trouble"

const ORDER = ["ready", "planned", "blocked"]

export function ToolsPanel({ lang }: { lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [tools, setTools] = useState<Tools | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    if (!inApp()) return
    setError(null)
    loadTools().then(setTools, (e) => setError(String(e)))
  }, [])
  useEffect(load, [load])

  if (!tools)
    return error ? (
      <div className="flex flex-col items-start gap-2 font-sans">
        <TroubleLine error={error} isAr={isAr} t={t} />
        <Pill onClick={load}>{t(copy.retry)}</Pill>
      </div>
    ) : (
      <Muted>{t(copy.loading)}</Muted>
    )

  const items = [...tools.items].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
  return (
    <div className="flex flex-col gap-5 font-sans">
      <section className="flex flex-col gap-1">
        <h3 className="text-muted-foreground text-xs">{t(copy.accounts)}</h3>
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {tools.accounts.map((a) => (
            <AccountRow key={a.target} account={a} used={!a.target.startsWith("image:") || tools.seats.includes(a.target.slice(6))} isAr={isAr} t={t} />
          ))}
          {tools.computer.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-1.5 text-sm">
              <Dot tone={c.ready ? "ok" : "fail"} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="text-muted-foreground shrink-0 text-xs">{t(c.ready ? states.ready : states.missing)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-1">
        <h3 className="text-muted-foreground text-xs">{t(copy.tools)}</h3>
        <ul className="divide-foreground/10 flex flex-col divide-y">
          {items.map((i) => (
            <li key={i.id} className="flex items-baseline gap-3 py-1.5">
              <Dot tone={i.state === "ready" ? "ok" : i.state === "blocked" ? "fail" : "none"} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm">
                  {i.name}
                  {i.model ? <span className="text-muted-foreground text-xs" dir="ltr"> {modelName(i.model)}</span> : null}
                </p>
                {i.does ? <p className="text-muted-foreground text-xs leading-relaxed">{t(i.does)}</p> : null}
                {i.state !== "ready" && i.why ? <p className="text-xs leading-relaxed">{t(i.why)}</p> : null}
              </div>
              <span className="text-muted-foreground shrink-0 text-xs">{word(states, i.state, t)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function AccountRow({ account: a, used, isAr, t }: { account: Account; used: boolean; isAr: boolean; t: T }) {
  // A seat the loop never asks is not vouched for: nothing here has tried it.
  const state = [
    a.ready ? (used ? t(states.ready) : "") : word(states, a.reason ?? "unknown", t),
    a.reason === "limit" && a.until ? `${t(copy.until)} ${whenOf(a.until, new Date(), isAr ? "ar" : "en")}` : "",
  ]
  return (
    <li className="flex items-center gap-3 py-1.5 text-sm">
      <Dot tone={a.ready ? (used ? "ok" : "none") : a.reason === "limit" ? "run" : "fail"} />
      <span className="min-w-0 flex-1 truncate">{word(accounts, a.target, t)}</span>
      <span className="text-muted-foreground shrink-0 text-xs">
        {[state.filter(Boolean).join(" "), used ? "" : t(copy.notUsed)].filter(Boolean).join(" · ")}
      </span>
    </li>
  )
}
