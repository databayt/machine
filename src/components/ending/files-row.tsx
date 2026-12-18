"use client"

// ending — the files a run changed: the counts, what changed in each on a press, and putting them all back.
import { useState } from "react"

import { Button } from "@/components/ui/button"

import { endingDiff, endingUndo } from "./actions"
import { copy, countsLabel, filesLine, lineTone } from "./config"
import type { Ending, FileChange, Proof } from "./types"

const why = (e: unknown) => String(e instanceof Error ? e.message : e)

function Counts({ added, removed }: Pick<FileChange, "added" | "removed">) {
  return (
    <span dir="ltr" className="tabular-nums text-muted-foreground">
      {countsLabel(added, removed)}
    </span>
  )
}

export function FilesRow({ job, proof, ending, isAr }: { job: string; proof: Proof; ending: Ending; isAr: boolean }) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<{ index: number; diff: string } | null>(null)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [undone, setUndone] = useState(ending.undone)
  const [error, setError] = useState<string | null>(null)
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  const sum = (k: "added" | "removed") => ending.files.reduce((n, f) => n + f[k], 0)

  const show = (index: number) => {
    if (shown?.index === index) return setShown(null)
    endingDiff(job, index).then((diff) => setShown({ index, diff }), (e) => setError(why(e)))
  }
  const undo = async () => {
    setBusy(true)
    setError(null)
    try {
      await endingUndo(job)
      setUndone(true)
    } catch (e) {
      setError(why(e))
    }
    setAsk(false)
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" aria-expanded={open} className="text-start underline-offset-4 hover:underline" onClick={() => setOpen(!open)}>
          <bdi>{filesLine(proof.count, proof.text, isAr)}</bdi>
        </button>
        <Counts added={sum("added")} removed={sum("removed")} />
        {ending.can_undo && !undone && !ask && (
          <button type="button" className="text-muted-foreground transition-colors hover:text-foreground" onClick={() => setAsk(true)}>
            {t(copy.undo)}
          </button>
        )}
        {undone && <span className="text-muted-foreground">{t(copy.undone)}</span>}
      </span>
      {ask && (
        <div className="flex flex-col gap-2">
          <p dir="auto">{t(copy.undoAsk)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" className="rounded-full" disabled={busy} onClick={() => void undo()}>
              {t(copy.undoYes)}
            </Button>
            <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={() => setAsk(false)}>
              {t(copy.cancel)}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" dir="auto" className="text-destructive">
          {error}
        </p>
      )}
      {open && (
        <ul className="flex flex-col gap-1">
          {ending.files.map((f, i) => (
            <li key={f.path} className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-3">
                <button type="button" title={f.path} aria-expanded={shown?.index === i} className="text-start underline-offset-4 hover:underline" onClick={() => show(i)}>
                  <bdi>{f.name}</bdi>
                </button>
                <Counts added={f.added} removed={f.removed} />
                {f.made && <span className="text-muted-foreground">{t(copy.made)}</span>}
              </span>
              {shown?.index === i && (
                <pre dir="ltr" className="max-h-80 text-left overflow-auto rounded-xl bg-background p-3 font-mono text-xs">
                  {shown.diff ? shown.diff.split("\n").map((l, n) => (
                    <div key={n} className={lineTone(l)}>
                      {l || " "}
                    </div>
                  )) : t(copy.noDiff)}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
