"use client"

// front — the one Settings row for the chat's front layer, beside "Send to": who reads a new chat's first message before it
// goes to Claude. Four choices; and, unless it is Off, the state of the optional download (about 1.6 GB):
// size, progress, Pause, Resume, Remove. Nothing is downloaded until the person presses Download. The words are in row-pure.ts.
import { useCallback, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { useVisibleInterval } from "@/lib/use-visible-interval"
import { localInstall, localPause, localRemove, localStatus } from "../ondevice/actions"
import type { LocalStatus } from "../ondevice/types"
import { loadSettings, saveSettings } from "../settings/actions"
import type { Settings } from "../settings/types"
import { CHOICES, buttonLabel, doorLabel, doorNote, doorShown, labelOf, noteOf, shownFor, title, type Action } from "./row-pure"

export function FrontRow({ isAr }: { isAr: boolean }) {
  const [mode, setMode] = useState<Settings["front"] | null>(null)
  const [status, setStatus] = useState<LocalStatus | null>(null)
  const [door, setDoor] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadSettings()
      .then((s) => {
        if (!s) return
        setMode(s.front ?? "haiku")
        setDoor(s.door === true)
      })
      .catch(() => setMode(null))
  }, [])

  const local = mode !== null && mode !== "off"
  const refresh = useCallback(() => {
    void localStatus().then(setStatus)
  }, [])
  useEffect(() => {
    if (local) refresh()
  }, [local, refresh])
  // While something is happening the row follows it; at rest it does not poll.
  const moving = local && (status?.state === "downloading" || status?.state === "preparing")
  useVisibleInterval(refresh, moving ? 1000 : null)

  if (mode === null) return null

  async function choose(next: Settings["front"]) {
    if (next === mode) return
    setBusy(true)
    try {
      // The department and the rest are saved elsewhere on this page: read what is stored now, change one field.
      const fresh = await loadSettings()
      if (fresh) setMode((await saveSettings({ ...fresh, front: next })).front)
    } catch {
      // the choice keeps its value: nothing was saved
    } finally {
      setBusy(false)
    }
  }

  async function toggleDoor(on: boolean) {
    setBusy(true)
    try {
      const fresh = await loadSettings()
      if (fresh) setDoor((await saveSettings({ ...fresh, door: on })).door)
    } catch {
      // the switch keeps its value: nothing was saved
    } finally {
      setBusy(false)
    }
  }

  async function act(a: Action) {
    if (a === "pause") await localPause()
    else if (a === "remove") setStatus((await localRemove()) ?? status)
    else setStatus((await localInstall()) ?? status)
    refresh()
  }

  const shown = shownFor(mode, status, isAr)
  return (
    <section className="space-y-2">
      <div className="min-w-0">
        <h2 className="text-sm font-medium">{isAr ? title.ar : title.en}</h2>
        <p className="text-xs text-muted-foreground">{noteOf(mode, isAr)}</p>
      </div>
      <div role="radiogroup" aria-label={isAr ? title.ar : title.en} className="flex gap-1 rounded-full bg-muted p-1">
        {CHOICES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={mode === c}
            disabled={busy}
            onClick={() => void choose(c)}
            className={cn("h-9 flex-1 rounded-full px-2 text-sm font-medium transition-colors", mode === c ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <bdi>{labelOf(c, isAr)}</bdi>
          </button>
        ))}
      </div>
      {doorShown(mode) && (
        <label className="flex items-center justify-between gap-4 pt-1">
          <span className="min-w-0">
            <span className="block text-sm font-medium">{isAr ? doorLabel.ar : doorLabel.en}</span>
            <span className="block text-xs text-muted-foreground">{isAr ? doorNote.ar : doorNote.en}</span>
          </span>
          <Switch checked={door} disabled={busy} onCheckedChange={(on) => void toggleDoor(on)} />
        </label>
      )}
      {shown.line && (
        <div className="space-y-1.5">
          <p dir="auto" className="text-xs text-muted-foreground">
            {shown.line}
          </p>
          {shown.percent !== null && (
            <div className="flex h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown.percent}>
              <div className="h-full bg-foreground/60 transition-[width]" style={{ width: `${shown.percent}%` }} />
            </div>
          )}
          {shown.actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {shown.actions.map((a) => (
                <Button key={a} type="button" size="sm" variant={a === "remove" ? "ghost" : "outline"} onClick={() => void act(a)}>
                  {isAr ? buttonLabel[a].ar : buttonLabel[a].en}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
