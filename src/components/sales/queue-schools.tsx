"use client"

// sales — the Queue's Hogwarts schools lane, in the Social Queue's pattern. The schools that send next, one per slide; "config queue" opens the whole list (queue-manager.tsx), a slide opens its school
// (school-dialog.tsx).
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { Origin } from "../social/morph-content"
import { Muted } from "../support/parts"
import { queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import type { Owner } from "./owners"
import { QueueManager } from "./queue-manager"
import { nextSends, previewOf, type NextSend } from "./queue-pure"
import { QueueSlide } from "./queue-slide"
import { schoolLabel } from "./school"
import { SchoolDialog } from "./school-dialog"
import { SlideRow } from "./slide-row"
import type { SalesState } from "./types"

/** How many schools the tab slides through; the dialog lists all. */
const SLIDES = 12

export function QueueSchools({ state, names, owners, lang, onChange }: { state: SalesState; names: Record<string, string>; owners: Record<string, Owner>; lang: Locale; onChange: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  // "config queue" grows out of the card it was pressed in: the chat box, which holds the settings.
  const [manage, setManage] = useState<{ from?: Origin } | null>(null)
  const [opened, setOpened] = useState<NextSend | null>(null)
  const waves = state.waves
  const sends = nextSends(waves, Number.MAX_SAFE_INTEGER)
  const data = { waves, names, owners, isAr, onChange }

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      {sends.length === 0 ? <Muted>{t(queueCopy.empty)}</Muted> : null}
      <SlideRow
        items={sends.slice(0, SLIDES)}
        keyOf={(x) => x.companyId}
        isAr={isAr}
        label={t(slideCopy.queue)}
        link={t(slideCopy.configQueue)}
        onLink={(from) => setManage({ from })}
        render={(x, active) => {
          const preview = previewOf(waves, x)
          const { name, named } = schoolLabel(x, names, owners, t, preview?.lang)
          return <QueueSlide name={name} named={named} preview={preview} isAr={isAr} active={active} onOpen={() => setOpened(x)} />
        }}
      />
      {manage ? <QueueManager {...data} sends={sends} from={manage.from} onClose={() => setManage(null)} /> : null}
      {opened ? <SchoolDialog {...data} send={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  )
}
