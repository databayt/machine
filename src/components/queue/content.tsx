"use client"

// `/queue/` — every sales email that is going to leave, inside the office shell: column two is the queue, the content
// is the open email (`?item=<id>`). Below `lg` one pane shows at a time. Unsaved words are kept in memory, so leaving
// by the sidebar does not lose them; moving on inside the screen asks first.
import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { COL } from "../messages/styles"
import { useOffice } from "../office/state"
import { DiscardDialog } from "./discard"
import { QueueList } from "./list"
import QueueLoading from "./loading"
import { QueuePane } from "./pane"
import { type BrandFilter, type Draft, draftOf, isDirty, queueHref } from "./pure"
import { useQueue } from "./use-queue"

let keptDraft: Draft | null = null

export default function Queue({ lang }: { lang: Locale }): React.JSX.Element {
  const { inApp, toggleBoxes } = useOffice()
  const id = useSearchParams().get("item")
  const router = useRouter()
  const { queue, error, busy, reload, patch } = useQueue(inApp === true)
  const [filter, setFilter] = useState<BrandFilter>("all")
  const [draft, setDraftState] = useState<Draft | null>(() => keptDraft)
  /** What waits for the person's answer about unsaved words. */
  const [pending, setPending] = useState<(() => void) | null>(null)
  const setDraft = (d: Draft | null) => setDraftState((keptDraft = d))

  if (!inApp) return <QueueLoading />

  const row = queue?.rows.find((r) => r.id === id) ?? null
  const mine = draft && draft.id === id ? draft : null
  /** Runs `then`, asking first when unsaved words would be dropped. */
  const leaving = (then: () => void) => {
    const go = () => {
      setDraft(null)
      then()
    }
    if (isDirty(draft)) setPending(() => go)
    else go()
  }

  return (
    <>
      <section className={cn("border-border/60 min-h-0 w-full shrink-0 flex-col border-e", COL.list, id ? "hidden lg:flex" : "flex")}>
        <QueueList
          lang={lang}
          queue={queue}
          error={error}
          busy={busy}
          filter={filter}
          selected={id}
          onFilter={setFilter}
          onOpen={(next) => {
            const open = () => router.push(queueHref(lang, next))
            // Going back to the email whose words are waiting drops nothing.
            if (next === draft?.id) open()
            else if (next !== id) leaving(open)
          }}
          onReload={reload}
          onToggleBoxes={toggleBoxes}
        />
      </section>
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col", id ? "flex" : "hidden lg:flex")}>
        <QueuePane
          lang={lang}
          id={id}
          row={row}
          draft={mine}
          onDraft={setDraft}
          onEdit={(r) => leaving(() => setDraft(draftOf(r)))}
          onCancel={() => leaving(() => {})}
          onBack={() => leaving(() => router.push(queueHref(lang)))}
          onRow={patch}
          onSaved={(r) => {
            // Only the draft that was saved closes; one begun elsewhere meanwhile stays.
            if (keptDraft?.id === r.id) setDraft(null)
            patch(r)
          }}
        />
      </section>
      {pending && (
        <DiscardDialog
          lang={lang}
          onKeep={() => setPending(null)}
          onDiscard={() => {
            setPending(null)
            pending()
          }}
        />
      )}
    </>
  )
}
