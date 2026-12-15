"use client"

// support — the one switch at the top of the Reports board: pause or resume the judge, and who paused it and why.
import { useState } from "react"

import { Switch } from "@/components/ui/switch"

import type { Board } from "../reports/types"
import { pauseReports } from "./board-actions"
import { pausedBy } from "./board-pure"
import { boardCopy } from "./config-board"
import { ErrorLine, useAction, type T } from "./parts"

export function PauseBar({ board, t, onDone }: { board: Board; t: T; onDone: () => void }) {
  const act = useAction()
  const [why, setWhy] = useState("")
  const paused = pausedBy(board)
  const flip = (on: boolean) =>
    void act.run(async () => {
      await pauseReports(on, why)
      setWhy("")
      onDone()
    })
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="flex min-w-0 items-center gap-3 text-sm">
        <Switch checked={paused === null} disabled={act.busy} onCheckedChange={(runs) => flip(!runs)} aria-label={t(boardCopy.running)} />
        <span className="min-w-0">
          {paused ? (
            <>
              {t(boardCopy.pausedBy).replace("{who}", paused.who === "auto" ? t(boardCopy.auto) : paused.who)}
              {paused.why ? <bdi dir="auto" className="text-muted-foreground"> · {paused.why}</bdi> : null}
            </>
          ) : (
            t(boardCopy.running)
          )}
        </span>
        {paused ? <span className="text-muted-foreground text-xs">{t(boardCopy.resume)}</span> : null}
      </label>
      {paused ? null : (
        <input
          value={why}
          maxLength={200}
          placeholder={t(boardCopy.pauseNote)}
          onChange={(e) => setWhy(e.target.value)}
          className="border-border/70 bg-background max-w-sm rounded-md border px-2 py-1 text-xs outline-none"
        />
      )}
      <ErrorLine error={act.error} />
    </div>
  )
}
