"use client"

// accounts — the first run: five fields, one button. Rust checks every field again and merges them into entity.json.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import { ErrorLine, Muted } from "@/components/atom/state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { useAction, type T } from "../support/parts"
import { entitySet } from "./actions"
import { copy } from "./config"
import type { EntityInput, EntityView } from "./types"

const FIELDS = [
  { key: "orgName", label: copy.orgName, ltr: false, type: "text" },
  { key: "domain", label: copy.domain, ltr: true, type: "text" },
  { key: "name", label: copy.name, ltr: false, type: "text" },
  { key: "handle", label: copy.handle, ltr: true, type: "text" },
  { key: "email", label: copy.email, ltr: true, type: "email" },
] as const

export function EntityForm({ initial, isAr, onSaved }: { initial: EntityView; isAr: boolean; onSaved: (e: EntityView) => void }) {
  const t: T = tr(isAr)
  const [v, setV] = useState<EntityInput>({ orgName: initial.orgName, domain: initial.domain, name: initial.name, handle: initial.handle, email: initial.email })
  const save = useAction()
  const full = FIELDS.every((f) => v[f.key].trim() !== "")
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const out = await save.run(() => entitySet({ ...v, orgName: v.orgName.trim(), domain: v.domain.trim().toLowerCase(), name: v.name.trim(), handle: v.handle.trim(), email: v.email.trim() }))
    if (out) onSaved(out)
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex max-w-md flex-col gap-4">
      <Muted>{t(copy.formHint)}</Muted>
      {FIELDS.map((f) => (
        <label key={f.key} className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t(f.label)}</span>
          <Input
            value={v[f.key]}
            type={f.type}
            dir={f.ltr ? "ltr" : "auto"}
            autoComplete="off"
            spellCheck={false}
            className={f.ltr ? "text-start" : undefined}
            onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
          />
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" className="rounded-full" disabled={!full || save.busy}>
          {save.busy ? t(copy.saving) : t(copy.save)}
        </Button>
      </div>
      <ErrorLine error={save.error} />
    </form>
  )
}
