"use client"

// support — the knowledge the loop added today, each with Retire (asks first).
import { useState } from "react"

import { retireEntry } from "./actions"
import { copy } from "./config"
import { Card, ErrorLine, Muted, Pill, useAction, type T } from "./parts"
import { canRetire } from "./pure"
import type { KbEntry } from "./types"

function Entry({ e, t, onChange }: { e: KbEntry; t: T; onChange: () => void }) {
  const [asking, setAsking] = useState(false)
  const act = useAction()
  return (
    <li>
      <Card>
        <span dir="auto" className="text-sm leading-relaxed">
          {e.symptom || e.id}
        </span>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span dir="ltr" className="text-muted-foreground truncate text-xs">
            {e.guideSlug || e.id} · {e.status}
          </span>
          {!canRetire(e) ? (
            <span className="text-muted-foreground text-xs">{t(copy.retired)}</span>
          ) : asking ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm">{t(copy.retireAsk)}</span>
              <Pill
                variant="default"
                disabled={act.busy}
                onClick={() =>
                  void act.run(async () => {
                    await retireEntry(e.id)
                    setAsking(false)
                    onChange()
                  })
                }
              >
                {t(copy.retireYes)}
              </Pill>
              <Pill variant="ghost" disabled={act.busy} onClick={() => setAsking(false)}>
                {t(copy.cancel)}
              </Pill>
            </span>
          ) : (
            <Pill onClick={() => setAsking(true)}>{t(copy.retire)}</Pill>
          )}
        </div>
        <ErrorLine error={act.error} />
      </Card>
    </li>
  )
}

export function Knowledge({ entries, t, onChange }: { entries: KbEntry[]; t: T; onChange: () => void }) {
  if (entries.length === 0) return <Muted>{t(copy.noKb)}</Muted>
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {entries.map((e) => (
        <Entry key={e.id} e={e} t={t} onChange={onChange} />
      ))}
    </ul>
  )
}
