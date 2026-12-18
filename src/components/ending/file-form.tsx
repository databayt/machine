"use client"

// ending — one open item on its way to an issue: the whole text is shown first, with what may already say the same.
// Nothing is sent before the person presses File it.
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

import { endingDraft, endingFile } from "./actions"
import { Address } from "./card"
import { copy, shortLink } from "./config"
import type { Draft, Filed } from "./types"

const why = (e: unknown) => String(e instanceof Error ? e.message : e)

export function FileForm({ job, index, isAr, onClose }: { job: string; index: number; isAr: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [filed, setFiled] = useState<Filed | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)

  useEffect(() => {
    let live = true
    endingDraft(job, index).then(
      (d) => live && setDraft(d),
      (e) => live && setError(why(e))
    )
    return () => {
      live = false
    }
  }, [job, index])

  if (filed)
    return (
      <p role="status">
        {t(filed.existed ? copy.existed : copy.filed)}: <Address url={filed.url}>{shortLink(filed.url)}</Address>
      </p>
    )
  const failed = error && (
    <p role="alert" dir="auto" className="text-xs text-destructive">
      {error}
    </p>
  )
  if (!draft) return failed || <p role="status" className="text-muted-foreground">{t(copy.reading)}</p>

  const set = (change: Partial<Draft>) => setDraft({ ...draft, ...change })
  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      setFiled(await endingFile(job, index, draft.title, draft.repo, draft.owner))
    } catch (e) {
      setError(why(e))
    }
    setBusy(false)
  }

  return (
    <form
      className="flex flex-col gap-2 rounded-xl bg-background p-3"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {draft.same.length > 0 && (
        <div className="flex flex-col gap-1">
          <p>{t(copy.same)}</p>
          {draft.same.map((s) => (
            <Address key={s.url} url={s.url}>
              {shortLink(s.url)} {s.title}
            </Address>
          ))}
        </div>
      )}
      <Input aria-label={t(copy.title)} dir="auto" value={draft.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} />
      <div className="flex flex-wrap gap-2">
        <NativeSelect size="sm" aria-label={t(copy.repo)} value={draft.repo} onChange={(e) => set({ repo: e.target.value })}>
          {draft.repos.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {r}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect size="sm" aria-label={t(copy.owner)} value={draft.owner} onChange={(e) => set({ owner: e.target.value })}>
          {draft.owners.map((o) => (
            <NativeSelectOption key={o.login} value={o.login}>
              {o.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <p className="text-xs text-muted-foreground">{t(copy.text)}</p>
      <pre dir="auto" className="text-xs whitespace-pre-wrap text-muted-foreground">
        {draft.body}
      </pre>
      <p className="text-xs text-muted-foreground">{t(copy.public)}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="rounded-full" disabled={busy || !draft.title.trim()}>
          {t(busy ? copy.sending : copy.send)}
        </Button>
        <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={onClose}>
          {t(copy.cancel)}
        </Button>
      </div>
      {failed}
    </form>
  )
}
