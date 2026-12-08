"use client"

// social — Calendar: the plan's slots, a week at a time, each with its state; "Draft" opens the Draft tab filled for that slot.
import { Muted, ErrorLine, Pill, useAction } from "../support/parts"
import { tr } from "@/components/chat/config"

import { socialCalendar, socialDraftRead, socialDrafts } from "./actions"
import { copy } from "./config"
import { Chip, Num } from "./parts"
import { canDraft, composerFromSlotDraft, dayText, formFromSlot, groupByWeek, labelOf } from "./pure"
import type { Slot } from "./types"
import { useLoad, type Social } from "./use-social"
import type { SocialView } from "./pure"

const tone = { planned: "muted", drafted: "run", queued: "run", published: "ok" } as const

export function CalendarView({ s, isAr, onView }: { s: Social; isAr: boolean; onView: (v: SocialView) => void }) {
  const t = tr(isAr)
  const slots = useLoad<Slot[]>(socialCalendar, [], true)
  const act = useAction()
  // A drafted slot's Publish: the draft is read first, and only an answered one fills the composer.
  const publishSlot = (x: Slot) =>
    void act.run(async () => {
      const d = x.draftId ? await socialDraftRead(x.draftId).catch(() => null) : null
      if (!x.draftId || !d || d.status !== "answered" || !(d.ar?.trim() || d.en?.trim())) {
        await slots.reload()
        throw new Error(t(copy.draftNotReady))
      }
      // The planned time is on the drafts list only; without it the box stays empty.
      const plannedFor = (await socialDrafts().catch(() => [])).find((y) => y.id === x.draftId)?.plannedFor
      s.replaceComposer(composerFromSlotDraft(s.composer, x.key, { id: x.draftId, ar: d.ar, en: d.en, mediaUrls: d.mediaUrls, plannedFor }, (s.config?.products ?? []).map((p) => p.id)))
      onView("publish")
    })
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
                  <Num>{dayText(x.date, isAr)}</Num>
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
                  <Pill
                    onClick={() => {
                      s.fillForm(formFromSlot(x))
                      onView("draft")
                    }}
                  >
                    {t(copy.draftIt)}
                  </Pill>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
