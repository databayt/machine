"use client"

// sales — adding a record to the CRM board: name, phone, city; and Enter inside the menu's own inputs.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { ErrorLine, Pill, useAction, type T } from "../support/parts"
import { crmAdd } from "./actions"
import { internationalPhone } from "./board"
import { copy } from "./config"
import type { CrmMatch } from "./types"

/** Enter in one of the menu's own inputs must not submit the chat box around it. True when it was that Enter (not an IME's). */
export function stayOnEnter(e: React.KeyboardEvent): boolean {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return false
  e.preventDefault()
  return !e.nativeEvent.isComposing
}

/** Name, phone, city. The same phone is refused with its record; a similar name is listed, and the person may add anyway. */
export function AddForm({ repo, sub, t, word, onClose, onAdded }: { repo: string; sub: string; t: T; word: (s: string) => string; onClose: () => void; onAdded: () => void }) {
  const act = useAction()
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [city, setCity] = useState("")
  const [bad, setBad] = useState(false)
  const [matches, setMatches] = useState<CrmMatch[]>([])
  // The name the similar records were listed for: a changed name is checked again.
  const [similarTo, setSimilarTo] = useState("")
  const anyway = matches.length > 0 && similarTo !== "" && similarTo === name.trim()
  const submit = () => {
    const typed = phone.trim()
    const sendable = typed ? internationalPhone(typed) : ""
    if (sendable === null) return setBad(true)
    if (!name.trim()) return
    setMatches([])
    void act.run(async () => {
      const r = await crmAdd(repo, sub, name.trim(), sendable, city.trim(), anyway)
      if (r.ok) return onAdded()
      setSimilarTo(r.reason === "similar" ? name.trim() : "")
      if (r.reason === "duplicate" || r.reason === "similar") setMatches(r.matches)
      else throw new Error(t(copy.refused))
    })
  }
  return (
    // Not a <form>: the menu is already inside the chat box's form, and a nested one submits the box.
    <div role="group" aria-label={t(copy.add)} className="bg-muted/50 flex flex-col gap-2 rounded-xl p-2" onKeyDown={(e) => { if (stayOnEnter(e) && !act.busy) submit() }}>
      <Input autoFocus dir="auto" value={name} maxLength={120} placeholder={t(copy.addName)} aria-label={t(copy.addName)} className="h-8 text-sm" onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <Input dir="ltr" type="tel" autoComplete="off" value={phone} maxLength={32} placeholder="+249…" aria-label={t(copy.addPhone)} className="h-8 text-sm" onChange={(e) => { setPhone(e.target.value); setBad(false) }} />
        <Input dir="auto" value={city} maxLength={60} placeholder={t(copy.addCity)} aria-label={t(copy.addCity)} className="h-8 text-sm" onChange={(e) => setCity(e.target.value)} />
      </div>
      {bad ? <p className="text-destructive text-xs">{t(copy.phoneBad)}</p> : null}
      {matches.length > 0 ? (
        <div className="text-xs">
          <p className="text-muted-foreground">{t(similarTo ? copy.addSimilar : copy.addDuplicate)}</p>
          <ul>
            {matches.map((m) => (
              <li key={m.id} dir="auto" className="truncate">
                {m.name} · <span className="text-muted-foreground">{word(m.stage)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ErrorLine error={act.error} />
      <div className="flex justify-end gap-2">
        <Pill disabled={act.busy} onClick={onClose}>
          {t(copy.cancel)}
        </Pill>
        <Button type="button" size="sm" className="rounded-full" disabled={act.busy || !name.trim()} onClick={submit}>
          {act.busy ? t(copy.adding) : t(anyway ? copy.addAnyway : copy.add)}
        </Button>
      </div>
    </div>
  )
}
