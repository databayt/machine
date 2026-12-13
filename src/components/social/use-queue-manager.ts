"use client"

// social — the queue manager's state and hands: the filters, the selection, and the changes made to the queue (spread, move to a date,
// a single time, archive, delete, a drag's drop). Every change is one of the ops use-queue.ts already has (move, unschedule, remove),
// moves in batches of 50; kun's refusal comes back in words. While the manager is open it holds the queue still.
import { useCallback, useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { archivable, chunk, filterItems, NO_FILTER, planDrop, planSpread, planToDate, type Filter, type Plan } from "./queue-manager-pure"
import { MIN_AHEAD } from "./queue-pure"
import { errorText, scheduleIso } from "./pure"
import type { QueueItem } from "./types"
import type { useQueue } from "./use-queue"

export function useQueueManager(q: ReturnType<typeof useQueue>, isAr: boolean) {
  const t = tr(isAr)
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  const [arrange, setArrange] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** A tile's ✕ was pressed: the bar opens its delete question for that one post. */
  const [ask, setAsk] = useState(false)

  // The tiles do not reshuffle under the finger: a read that arrives waits until the manager closes.
  const { hold } = q
  useEffect(() => hold(), [hold])

  const all = q.items
  const shown = useMemo(() => filterItems(all, filter), [all, filter])
  // A post that left the queue (deleted, sent) is no longer selected.
  const live = useMemo(() => new Set([...selected].filter((k) => all.some((x) => x.key === k))), [selected, all])
  const chosen: QueueItem[] = useMemo(() => all.filter((x) => live.has(x.key)), [all, live])

  const toggle = useCallback((key: string) => (setAsk(false), setSelected((s) => (s.has(key) ? new Set([...s].filter((k) => k !== key)) : new Set(s).add(key)))), [])
  const askRemove = (key: string) => (setSelected(new Set([key])), setAsk(true))
  const selectShown = () => (setAsk(false), setSelected(new Set(shown.map((x) => x.key))))
  const clear = () => (setAsk(false), setSelected(new Set()))

  /** Runs one change; a refusal is said in words, the queue is read again by the op itself. */
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setMessage(null)
    try {
      await f()
    } catch (e) {
      setMessage(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  /** Sends a plan's moves, fifty at a time; the skipped are said. */
  const send = (plan: Plan) =>
    guard(async () => {
      if (plan.refused) return setMessage(t(copy.badSpread))
      for (const batch of chunk(plan.moves)) if (!(await q.move(batch))) return
      if (plan.skipped.length) setMessage(t(copy.skippedN).replace("{n}", String(plan.skipped.length)))
    })

  const spread = (startLocal: string, every: number, unit: "hours" | "days") => {
    const start = new Date(startLocal).getTime()
    return send(planSpread(all, live, start, every * (unit === "days" ? 86_400_000 : 3_600_000), Date.now()))
  }
  const toDate = (day: string) => send(planToDate(all, live, day, Date.now()))
  /** One post, one time (a `datetime-local` value). */
  const setTime = (item: QueueItem, local: string) =>
    guard(async () => {
      const at = scheduleIso(local, Date.now() + MIN_AHEAD)
      if (!at) return setMessage(t(copy.needTime))
      await q.run({ op: "move", items: [{ kind: item.source === "draft" ? "draft" : "scheduled", id: item.id, from: item.when, at }] })
    })
  const pause = (item: QueueItem) => void guard(async () => void (await q.run({ op: "pause", id: item.id })))
  const resume = (item: QueueItem) => void guard(async () => void (await q.run({ op: "resume", id: item.id })))
  const drop = (key: string, onto: string) => {
    const moves = planDrop(all, key, onto, Date.now())
    if (moves.length) void guard(async () => void (await q.move(moves)))
  }
  const archive = () =>
    guard(async () => {
      const go = chosen.filter(archivable)
      for (const x of go) await q.run({ op: "unschedule", id: x.id })
      if (go.length < chosen.length) setMessage(t(copy.skippedN).replace("{n}", String(chosen.length - go.length)))
      setSelected(new Set())
    })
  const remove = (keys: string[]) =>
    guard(async () => {
      for (const k of keys) {
        const x = all.find((y) => y.key === k)
        if (x) await q.run({ op: "remove", id: x.id })
      }
      setSelected(new Set())
      setAsk(false)
    })

  return { filter, setFilter, arrange, setArrange, shown, all, chosen, selected: live, toggle, askRemove, ask, selectShown, clear, message: message ?? q.notice, busy, spread, toDate, setTime, pause, resume, drop, archive, remove, say: setMessage }
}
export type Manager = ReturnType<typeof useQueueManager>
