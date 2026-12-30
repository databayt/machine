"use client"

// The sign-in table (Settings → Agents, under the launchers) and the ladder strip (Settings → Model).
// Both are VIEWS over what the app already knows: the readiness state, the web seats, the brain and providers
// status. The table itself fixes nothing: a row that is not ready links to Setup at its step, and the card above it
// ("Sign in everything", all.tsx) does the signing in.
// A web seat's sign-in is asked one row at a time, when its Check is tapped, and never opens a page by itself.
import Link from "next/link"
import { ChevronRightIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import type { BrainView, ProvidersView } from "../model/types"
import { providersStatus } from "../model/actions"
import { tr } from "../chat/config"
import { Dot } from "../menu/ui"
import { useReadiness } from "../setup/use-readiness"
import { webSeats, webStatus } from "../brainstorm/actions"
import type { SeatInfo, SeatList } from "../brainstorm/types"
import { SigninAll } from "./all"
import { agentNames, copy, ladder } from "./config"
import {
  agentRows,
  checkedAt,
  FACTS,
  LADDER,
  ladderReady,
  seatCell,
  seatInstalled,
  setupHref,
  type CellKind,
  type SeatCell,
} from "./pure"

const link = "inline-flex min-h-8 items-center rounded-full px-3 text-sm font-medium text-primary transition-colors hover:bg-muted"
const th = "px-4 py-3 text-start text-xs font-normal text-muted-foreground"
const td = "px-4 py-3 text-start align-middle"

function Mark({ kind, t }: { kind: CellKind; t: (c: { en: string; ar: string }) => string }) {
  if (kind === "none") return <span className="text-muted-foreground">—</span>
  if (kind === "unknown") return <span className="text-muted-foreground">{t(copy.notChecked)}</span>
  return (
    <span className="inline-flex items-center gap-1.5">
      <Dot kind={kind === "ready" ? "green" : "red"} />
      {kind === "ready" ? t(copy.yes) : t(copy.no)}
    </span>
  )
}

function When({ date, isAr }: { date: Date | null; isAr: boolean }) {
  if (!date) return <span className="text-muted-foreground">—</span>
  const text = new Intl.DateTimeFormat(isAr ? "ar-u-nu-latn" : "en", { dateStyle: "medium", timeStyle: "short" }).format(date)
  return (
    <span dir="ltr" className="text-muted-foreground">
      {text}
    </span>
  )
}

/** Settings → Agents: the sign-in card, then one row per code agent and per web seat. */
export default function SigninContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, view, steps, removed, load } = useReadiness(isAr)
  const [seats, setSeats] = useState<SeatList | null>(null)
  const [checks, setChecks] = useState<Record<string, { cell: SeatCell; at: Date } | "busy">>({})

  useEffect(() => {
    if (!inApp) return
    let live = true
    webSeats()
      .then((s) => live && setSeats(s))
      .catch(() => live && setSeats(null))
    return () => {
      live = false
    }
  }, [inApp])

  const check = useCallback(async (id: string) => {
    setChecks((c) => ({ ...c, [id]: "busy" }))
    let cell: SeatCell
    try {
      cell = seatCell({ status: await webStatus(id) })
    } catch (e) {
      cell = seatCell({ error: String(e) })
    }
    setChecks((c) => ({ ...c, [id]: { cell, at: new Date() } }))
  }, [])

  if (!inApp || !view) return null
  const rows = agentRows(steps, removed)
  const stamp = checkedAt(view.at)
  const heads = [copy.agent, copy.installed, copy.signedIn, copy.compiled, copy.checked]

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <SigninAll lang={lang} onDone={load} />
      <p className="text-xs text-muted-foreground">{t(copy.label)}</p>
      <div className="min-w-0 overflow-x-auto rounded-2xl bg-background">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h.en} scope="col" className={th}>
                  {t(h)}
                </th>
              ))}
              <td className={td} />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" dir="auto" className={cn(td, "font-medium")}>
                  {t(agentNames[r.id])}
                </th>
                {FACTS.map((f) => (
                  <td key={f} className={td}>
                    <Mark kind={r.cells[f].kind} t={t} />
                  </td>
                ))}
                <td className={td}>{view.hasState ? <When date={stamp} isAr={isAr} /> : <span className="text-muted-foreground">{t(copy.noState)}</span>}</td>
                <td className={cn(td, "text-end")}>
                  {r.fix && (
                    <Link href={setupHref(lang, r.fix)} className={link}>
                      {t(copy.fix)}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {seats && !seats.missing && seats.seats.length > 0 && (
            <tbody className="divide-y divide-border border-t border-border">
              <tr>
                <th scope="colgroup" colSpan={6} className={th}>
                  {t(copy.seats)}
                </th>
              </tr>
              {seats.seats.map((s) => (
                <SeatRow key={s.id} seat={s} state={checks[s.id]} onCheck={() => void check(s.id)} isAr={isAr} />
              ))}
            </tbody>
          )}
        </table>
      </div>
      {seats?.missing && <p className="text-xs text-muted-foreground">{t(copy.seatsMissing)}</p>}

    </section>
  )
}

function SeatRow({
  seat,
  state,
  onCheck,
  isAr,
}: {
  seat: SeatInfo
  state: { cell: SeatCell; at: Date } | "busy" | undefined
  onCheck: () => void
  isAr: boolean
}) {
  const t = tr(isAr)
  const busy = state === "busy"
  const done = state && state !== "busy" ? state : null
  return (
    <tr>
      <th scope="row" dir="auto" className={cn(td, "font-medium")}>
        {seat.name}
      </th>
      <td className={td}>
        <Mark kind={seatInstalled(seat)} t={t} />
      </td>
      <td className={td}>
        {done ? (
          done.cell.kind === "closed" ? (
            <span className="text-muted-foreground">{t(copy.notOpen)}</span>
          ) : done.cell.kind === "notReady" ? (
            <span className="inline-flex items-center gap-1.5">
              <Dot kind="red" />
              {t(copy.needsLogin)}
            </span>
          ) : done.cell.kind === "ready" ? (
            <span className="inline-flex items-center gap-1.5">
              <Dot kind="green" />
              {done.cell.limit ? t(copy.limit) : t(copy.yes)}
            </span>
          ) : (
            <span className="text-muted-foreground">{t(copy.notChecked)}</span>
          )
        ) : (
          <span className="text-muted-foreground">{t(copy.notChecked)}</span>
        )}
      </td>
      <td className={td}>
        <span className="text-muted-foreground">—</span>
      </td>
      <td className={td}>
        <When date={done?.at ?? null} isAr={isAr} />
      </td>
      <td className={cn(td, "text-end")}>
        {seat.adapter && (
          <button type="button" className={cn(link, "disabled:opacity-50")} disabled={busy} onClick={onCheck}>
            {busy ? t(copy.checking) : t(copy.check)}
          </button>
        )}
      </td>
    </tr>
  )
}

/**
 * Settings → Model: the order a run moves through when Claude is not available. One read-only strip, each step
 * ready or not from the brain status the page already loads, plus the providers and seats lists (read only).
 */
export function Ladder({ lang, brain }: { lang: Locale; brain: BrainView | null }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [providers, setProviders] = useState<ProvidersView | null>(null)
  const [seats, setSeats] = useState<SeatList | null>(null)

  useEffect(() => {
    let live = true
    providersStatus()
      .then((p) => live && setProviders(p))
      .catch(() => live && setProviders(null))
    webSeats()
      .then((s) => live && setSeats(s))
      .catch(() => live && setSeats(null))
    return () => {
      live = false
    }
  }, [])

  const ready = ladderReady({ brain, providers, seats: seats?.seats })
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">{t(ladder.label)}</p>
      <ol className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {LADDER.map((id, i) => (
          <li key={id} className="inline-flex items-center gap-2">
            {i > 0 && <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />}
            <span className="inline-flex items-center gap-1.5">
              <Dot kind={ready[id] ? "green" : "ring"} />
              <span dir="auto">{t(ladder[id])}</span>
              <span className="text-xs text-muted-foreground">{ready[id] ? t(ladder.ready) : t(ladder.notReady)}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t(ladder.private)}</p>
    </div>
  )
}
