"use client"

// orderchain — the Loop tab of a department that a repository brings: choose an output, run it, watch the part at work, read the
// draft and say yes or no. The rules and the words come from the clone; the worker is in Rust and goes on when this is closed.
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowUp, BabyIcon, GemIcon, ListIcon, MilestoneIcon, SquareIcon, TargetIcon, WorkflowIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { MenuSelect } from "../chat/department-select"
import { Fold } from "../gear/fold"
import { Muted, Pill, type T } from "../support/parts"
import { again, decide, goOn, inApp, loadMenu, loadNow, loadRun, loadRuns, mend, start, stop } from "./actions"
import { copy } from "./config"
import { LoopDrawing } from "./loop"
import { litOf } from "./loop-pure"
import { type Choice, choiceIn, clock, FIRST, type Item, type Menu, type Row, type Run, runFor, wantOf } from "./pure"
import { RunView } from "./run"
import { TroubleLine } from "./trouble"
import type { Now } from "./types"

const KEPT = "kun.orderchain"
/** While something is worked on, the worker is asked this often; the answer comes from memory. */
const WATCH_MS = 1_500
/** While it rests: a run can begin by another door. */
const REST_MS = 5_000

function kept(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "null")
  } catch {
    return null
  }
}

export function LoopPanel({ lang }: { lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [run, setRun] = useState<Run | null>(null)
  const [now, setNow] = useState<Now | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The last thing asked for wins: a slow answer for an older choice is dropped.
  const asked = useRef(0)
  const turn = useRef(-1)

  /** Reads the selects and the runs for a choice, and shows `open` or the newest run made with it. */
  const read = useCallback(async (from: Choice | null, open?: string) => {
    const mine = ++asked.current
    try {
      const first = from ?? choiceIn(kept(), await loadMenu(FIRST))
      const m = await loadMenu({ ...first, ask: null })
      const next = choiceIn(first, m)
      const mineRows = await loadRuns(next.line)
      const id = open ?? runFor(mineRows, wantOf(next, m))?.id
      const shown = id ? await loadRun(id) : null
      if (asked.current !== mine) return
      setMenu(m)
      setChoice(next)
      setRows(mineRows)
      setRun(shown)
      setError(null)
      localStorage.setItem(KEPT, JSON.stringify(next))
    } catch (e) {
      if (asked.current === mine) setError(String(e))
    }
  }, [])

  // On opening: the run that is being worked on, else the last choice.
  useEffect(() => {
    if (!inApp()) return
    void (async () => {
      const n = await loadNow().catch(() => null)
      if (n) turn.current = n.turn
      setNow(n)
      const working = n?.doing && n.run ? await loadRun(n.run).catch(() => null) : null
      await read(working ? { line: working.line, issue: working.issue, band: working.band, hero: working.hero, ask: working.ask, level: working.level } : null, working?.id)
    })()
  }, [read])

  const working = Boolean(now?.doing)
  const shownId = run?.id
  useEffect(() => {
    if (!inApp()) return
    let live = true
    const timer = setInterval(() => {
      void loadNow().then(async (n) => {
        if (!live) return
        setNow(n)
        if (n.turn === turn.current) return
        turn.current = n.turn
        if (!n.doing && n.error) setError(n.error)
        if (n.run && n.run === shownId) {
          const r = await loadRun(n.run).catch(() => null)
          if (live && r) setRun(r)
        }
      }, () => {})
    }, working ? WATCH_MS : REST_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [working, shownId])

  /** Something the person asked for: the answer is the run as it is now, and the worker may have begun. */
  const act = (f: () => Promise<Run | null | void>) => {
    setBusy(true)
    setError(null)
    void (async () => {
      try {
        const r = await f()
        if (r) setRun(r)
        const n = await loadNow()
        setNow(n)
        // A choice that needs something first starts nothing: the menu says what.
        if (!n.doing && choice) await read(choice, r ? r.id : run?.id)
        else if (r) setRows((all) => (all.some((x) => x.id === r.id) ? all : [r, ...all]))
      } catch (e) {
        setError(String(e))
      } finally {
        setBusy(false)
      }
    })()
  }

  if (!menu || !choice)
    return error ? (
      <div className="flex flex-col items-start gap-2 font-sans">
        <TroubleLine error={error} isAr={isAr} t={t} />
        <Pill onClick={() => void read(choice)}>{t(copy.retry)}</Pill>
      </div>
    ) : (
      <Muted>{t(copy.loading)}</Muted>
    )

  const line = menu.lines.find((l) => l.id === choice.line)
  const pick = (part: Partial<Choice>) => {
    const next = { ...choice, ...part }
    setChoice(next)
    void read(next)
  }
  const mine = working && now?.run === run?.id ? now : null
  // A run that was cut off goes on; anything else begins anew.
  const halted = run?.state === "open" && !working ? run : null
  const why = error ?? (halted && now?.run === halted.id ? now.error : null)
  const lit = litOf(run && run.state !== "done" ? run.at?.part : null)
  return (
    <div className="flex flex-col gap-4 font-sans">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <Pick isAr={isAr} label={t(copy.output)} icon={WorkflowIcon} items={menu.lines} value={choice.line} onPick={(v) => pick({ line: v, ask: null })} t={t} className="-ms-2" />
        {line?.uses.includes("issue") ? <Pick isAr={isAr} label={t(copy.issue)} icon={TargetIcon} items={menu.issues} value={choice.issue} onPick={(v) => pick({ issue: v })} t={t} /> : null}
        {line?.uses.includes("band") ? <Pick isAr={isAr} label={t(copy.age)} icon={MilestoneIcon} items={menu.bands} value={choice.band} onPick={(v) => pick({ band: v })} t={t} /> : null}
        {line?.uses.includes("hero") ? <Pick isAr={isAr} label={t(copy.hero)} icon={BabyIcon} items={menu.heroes} value={choice.hero} onPick={(v) => pick({ hero: v })} t={t} /> : null}
        {line?.asks ? <Pick isAr={isAr} label={t(line.asks.title)} icon={ListIcon} items={line.asks.options} value={choice.ask} onPick={(v) => pick({ ask: v })} t={t} /> : null}
        {menu.levels.length ? <Pick isAr={isAr} label={t(copy.level)} icon={GemIcon} items={menu.levels} value={choice.level} onPick={(v) => pick({ level: v })} t={t} /> : null}
        <span className="ms-auto flex items-center gap-2">
          {halted ? (
            <Pill disabled={busy} onClick={() => act(() => goOn(halted.id))}>
              {t(copy.goOn)}
            </Pill>
          ) : null}
          {working ? (
            <Button type="button" size="icon" className="size-8 rounded-full" disabled={busy} aria-label={t(copy.stop)} title={t(copy.stop)} onClick={() => act(stop)}>
              <SquareIcon className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button type="button" size="icon" className="size-8 rounded-full" disabled={busy || menu.missing.length > 0} aria-label={t(copy.run)} title={t(copy.run)} onClick={() => act(() => start(wantOf(choice, menu)))}>
              <ArrowUp className="size-4" />
            </Button>
          )}
        </span>
      </div>

      {menu.missing.map((m) => (
        <div key={m.text.en} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t(m.line ? copy.needs : m.text)}</span>
          {m.line && m.title ? (
            <Pill onClick={() => pick({ line: m.line!, ask: null })}>
              {t(m.title)}
            </Pill>
          ) : null}
        </div>
      ))}
      {now?.waiting ? <Muted className="text-xs">{t(copy.queued)} {new Intl.NumberFormat(isAr ? "ar-EG" : "en").format(now.waiting)}</Muted> : null}
      {why ? <TroubleLine error={why} isAr={isAr} t={t} /> : null}
      <LoopDrawing parts={menu.parts} lit={lit} moving={mine !== null} isAr={isAr} t={t} />
      {run ? <RunView run={run} now={mine} isAr={isAr} t={t} busy={busy || working} onAnswer={(yes, reasons, pages) => act(() => decide(run.id, yes, reasons, pages))} onMend={(fields) => act(() => mend(run.id, fields))} onAgain={() => act(() => again(run.id))} onError={setError} /> : null}
      <Earlier rows={rows.filter((r) => r.id !== run?.id)} menu={menu} isAr={isAr} t={t} onOpen={(r) => void read({ line: r.line, issue: r.issue ?? choice.issue, band: r.band ?? choice.band, hero: r.hero ?? choice.hero, ask: r.ask, level: choice.level }, r.id)} />
    </div>
  )
}

function Pick({ isAr, label, icon: Icon, items, value, onPick, t, className }: { isAr: boolean; label: string; icon: React.ComponentType<{ className?: string }>; items: Item[]; value: string | null; onPick: (id: string) => void; t: T; className?: string }) {
  const icon = <Icon className="size-4 shrink-0" />
  return <MenuSelect isAr={isAr} label={label} icon={icon} allIcon={icon} options={items.map((i) => ({ key: i.id, label: t(i.title), icon }))} value={value} onChange={(k) => k && onPick(k)} allLabel={label} noAll className={className} />
}

/** The other runs of this output, by what was chosen for them. */
function Earlier({ rows, menu, isAr, t, onOpen }: { rows: Row[]; menu: Menu; isAr: boolean; t: T; onOpen: (r: Row) => void }) {
  if (!rows.length) return null
  const day = new Intl.DateTimeFormat(isAr ? "ar-EG" : "en", { day: "numeric", month: "short" })
  const all = [...menu.issues, ...menu.bands, ...menu.heroes, ...menu.lines.flatMap((l) => l.asks?.options ?? [])]
  const name = (id: string | null) => {
    const found = id ? all.find((x) => x.id === id) : undefined
    return found ? [t(found.title)] : []
  }
  return (
    <Fold label={t(copy.earlier)}>
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r)} className="hover:bg-foreground/[0.04] flex w-full items-center gap-3 py-1.5 text-start text-sm transition-colors duration-150">
              <span className="min-w-0 flex-1 truncate">{[r.issue, r.band, r.hero, r.ask].flatMap(name).join(" · ")}</span>
              <span className="text-muted-foreground shrink-0 text-xs">{t(r.state === "done" ? copy.accepted : r.state === "person" ? copy.waiting : r.state === "stopped" ? copy.stopped : copy.paused)}</span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {r.made ? day.format(new Date(r.made)) : ""} {clock(r.made)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Fold>
  )
}
