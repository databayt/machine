"use client"

// The private secret card: mounted once in the shell, opens on `secret://ask`, closes on `secret://done`. The value
// lives only in this input's state until Save; it is cleared on every exit and never logged or put in a URL.
import { listen } from "@tauri-apps/api/event"
import { isTauri } from "@tauri-apps/api/core"
import { KeyRoundIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { answer, openAsks } from "./actions"
import { COPY, EVENT_ASK, EVENT_DONE } from "./config"
import type { Ask } from "./types"

export function SecretCard({ lang }: { lang: "en" | "ar" }) {
  const t = COPY[lang]
  const [queue, setQueue] = React.useState<Ask[]>([])
  const [value, setValue] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const ask = queue[0]

  React.useEffect(() => {
    if (!isTauri()) return
    let gone = false
    const offs: Array<() => void> = []
    const add = (a: Ask) => setQueue((q) => (q.some((x) => x.id === a.id) ? q : [...q, a]))
    const keep = (p: Promise<() => void>) => void p.then((fn) => (gone ? fn() : offs.push(fn))).catch(() => {})
    keep(listen<Ask>(EVENT_ASK, (e) => add(e.payload)))
    keep(listen<string>(EVENT_DONE, (e) => setQueue((q) => q.filter((x) => x.id !== e.payload))))
    void openAsks().then((all) => all.forEach(add))
    return () => {
      gone = true
      offs.forEach((fn) => fn())
    }
  }, [])

  // A new card never inherits what was typed in the last one.
  React.useEffect(() => {
    setValue("")
    setFailed(false)
  }, [ask?.id])

  if (!ask) return null

  const send = async (v: string | null) => {
    setBusy(true)
    setFailed(false)
    try {
      await answer(ask.id, v)
      setValue("")
      setQueue((q) => q.filter((x) => x.id !== ask.id))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && void send(null)}>
      <DialogContent className="gap-4" dir={lang === "ar" ? "rtl" : "ltr"} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="sr-only">{t.title}</DialogTitle>
          <DialogDescription className="flex items-start gap-2 text-start text-foreground">
            <KeyRoundIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="text-muted-foreground">{t.from(ask.from)} </span>
              <bdi className="font-mono text-sm font-medium">{ask.name}</bdi>
              <span className="mt-1 block">{ask.reason}</span>
              {ask.env ? <span className="mt-1 block text-xs text-muted-foreground"><bdi className="font-mono">{t.env(ask.env)}</bdi></span> : null}
            </span>
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (value && !busy) void send(value)
          }}
        >
          <Input
            type="password"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            dir="ltr"
            value={value}
            placeholder={t.value}
            aria-label={t.value}
            aria-invalid={failed}
            disabled={busy}
            onChange={(e) => setValue(e.target.value)}
          />
          <p className={failed ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{failed ? t.failed : t.note}</p>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !value} className="flex-1">
              {busy ? t.saving : t.save}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void send(null)}>
              {t.decline}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
