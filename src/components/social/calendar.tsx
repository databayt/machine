"use client"

// social — Calendar: the plan's slots, a week at a time, each with its state; "Draft" files the request for that slot, "Publish" opens its draft.
import { useState } from "react"

import { Muted, ErrorLine, Pill, useAction } from "../support/parts"
import { tr } from "@/components/chat/config"

import { socialCalendar, socialDraftRequest } from "./actions"
import { copy } from "./config"
import { Chip, Num, Stamp } from "./parts"
import { PostDialog } from "./post-dialog"
import { briefOk, canDraft, dayText, draftBodyFromSlot, groupByWeek, labelOf } from "./pure"
import type { Slot } from "./types"
import { useQueue } from "./use-queue"
import { useLoad, type Social } from "./use-social"

const tone = { planned: "muted", drafted: "run", queued: "run", published: "ok" } as const

export function CalendarView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const slots = useLoad<Slot[]>(socialCalendar, [], true)
  const q = useQueue(true)
  const act = useAction()
  const [open, setOpen] = useState<string | null>(null)
  // A slot's Draft files the request at once: no form, nothing to confirm; the pending line shows until it is answered.
  const draftSlot = (x: Slot) =>
    void act.run(async () => {
      const body = draftBodyFromSlot(x)
      if (!briefOk(body.brief)) throw new Error(t(copy.briefShort))
      const r = await socialDraftRequest(body)
      if (!r.id) throw new Error(t(copy.failedDraft))
      s.addPending({ id: r.id, product: body.product, brief: body.brief, turn: 1, slot: x.key })
    })
  // A drafted slot's Publish opens that draft in the post dialog; a draft that is not there (or not answered) says so.
  const publishSlot = (x: Slot) => {
    const item = q.items.find((i) => i.source === "draft" && i.id === x.draftId)
    if (!item) {
      void slots.reload()
      void q.reload()
      return act.run(async () => Promise.reject(new Error(t(copy.draftNotReady))))
    }
    setOpen(item.key)
  }
  const opened = open ? q.items.find((i) => i.key === open) : null
  if (slots.error) return <ErrorLine error={slots.error} />
  if (!slots.loaded) return <Muted>{t(copy.loading)}</Muted>
  const weeks = groupByWeek(slots.data)
  if (weeks.length === 0) return <Muted>{t(copy.noSlots)}</Muted>

  return (
    <div className="flex flex-col gap-4">
      <ErrorLine error={act.error} />
      {weeks.map((w) => (
        <section key={w.week} className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">
            {t(copy.week)} <Num>{w.week}</Num>
          </p>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {w.slots.map((x) => (
              <li key={x.key} className="flex items-start gap-3 py-2">
                <span className="text-muted-foreground w-24 shrink-0 text-xs">
                  <Stamp>{dayText(x.date, isAr)}</Stamp>
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p dir="auto" className="truncate text-sm font-medium">
                    {x.theme}
                  </p>
                  <p dir="auto" className="text-muted-foreground line-clamp-2 text-xs">
                    {x.angle}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {labelOf(s.config?.products ?? [], x.key.split("#")[0] ?? "", isAr)} <Num>{x.key.split("#")[1]}</Num>
                  </p>
                </div>
                <Chip tone={tone[x.state] ?? "muted"}>{t(copy.states[x.state] ?? copy.states.planned)}</Chip>
                {x.state === "drafted" && x.draftId ? (
                  <Pill disabled={act.busy} onClick={() => publishSlot(x)}>
                    {t(copy.publishIt)}
                  </Pill>
                ) : canDraft(x) ? (
                  s.pending.some((p) => p.slot === x.key) ? (
                    <Chip tone="run">{t(copy.pendingLine)}</Chip>
                  ) : (
                    <Pill disabled={act.busy} onClick={() => draftSlot(x)}>
                      {t(copy.draftIt)}
                    </Pill>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {opened && s.config ? <PostDialog item={opened} s={s} q={q} isAr={isAr} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}
