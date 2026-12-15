"use client"

import { useCallback, useEffect, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { voiceIdForget, voiceIdSet, voiceIdStatus } from "../voice/who-actions"
import type { VoiceIdStatus } from "../voice/types"
import { WORDS, hasSomething, learnedLine } from "../voice/who-pure"

/** The switch for learning the owner's voice (machine#242): what is learned stays on this computer. */
export function VoiceIdSection({ isAr }: { isAr: boolean }) {
  const [status, setStatus] = useState<VoiceIdStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (job: () => Promise<VoiceIdStatus | null>) => {
    setBusy(true)
    setError(null)
    try {
      const next = await job()
      if (next) setStatus(next)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (isTauri()) void run(voiceIdStatus)
  }, [run])

  if (!status) return null
  const word = (w: { en: string; ar: string }) => (isAr ? w.ar : w.en)
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium">{word(WORDS.title)}</h2>
        <Switch checked={status.on} busy={busy} onCheckedChange={(on) => void run(() => voiceIdSet(on))} aria-label={word(WORDS.title)} />
      </div>
      <p className="text-muted-foreground text-sm">{word(WORDS.about)}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground text-sm">{learnedLine(status, isAr)}</span>
        <Button type="button" variant="outline" size="sm" disabled={busy || !hasSomething(status)} onClick={() => void run(voiceIdForget)}>
          {word(WORDS.forget)}
        </Button>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </section>
  )
}
