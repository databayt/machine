"use client"

// sales — one school's line and price, read from kun when it is opened, and the words being typed for it.
import { useEffect, useState } from "react"

import { openingNote, saveOpening } from "./actions"
import { lineProblem } from "./opening-pure"
import type { Blanks } from "./reach"
import { errorText } from "./show"
import type { OpeningNote } from "./types"

/** `id` says whose answer this is: another school's is never drawn. */
type Held = { id: string; note: OpeningNote | null; draft: string; busy: boolean; error: string }

export function useOpening(companyId: string, wanted: boolean) {
  const [held, setHeld] = useState<Held | null>(null)
  const now = held?.id === companyId ? held : null
  const note = now?.note ?? null

  useEffect(() => {
    if (!wanted) return
    let gone = false
    const put = (n: OpeningNote | null, error: string) => {
      if (!gone) setHeld({ id: companyId, note: n, draft: n?.line ?? "", busy: false, error })
    }
    openingNote(companyId).then(
      (n) => put(n, ""),
      (e: unknown) => put(null, errorText(e))
    )
    return () => {
      gone = true
    }
  }, [companyId, wanted])

  const change = (next: (h: Held) => Held) => setHeld((h) => (h?.id === companyId ? next(h) : h))
  const draft = now?.draft ?? ""

  const save = (line: string) => {
    if (!note || now?.busy || lineProblem(line)) return
    change((h) => ({ ...h, busy: true, error: "" }))
    saveOpening(companyId, line).then(
      (done) =>
        change((h) => {
          const kept = done.locked ? note : { ...note, line: done.line, by: done.by }
          return { ...h, note: { ...kept, locked: done.locked }, draft: kept.line, busy: false }
        }),
      (e: unknown) => change((h) => ({ ...h, busy: false, error: errorText(e) }))
    )
  }

  /** What stands in `{price}` and `{line}`; nothing until kun answered. A line that breaks the rules is left out, as the sender does. */
  const values = (lang: string | undefined): Pick<Blanks, "price" | "line"> => {
    if (!note?.available) return {}
    const typed = note.locked ? note.line : draft
    return { price: lang === "en" ? note.priceEn : note.priceAr, line: lineProblem(typed) ? "" : typed }
  }

  return { note, draft, busy: now?.busy ?? false, error: now?.error ?? "", type: (text: string) => change((h) => ({ ...h, draft: text })), save, values }
}

export type Opening = ReturnType<typeof useOpening>
