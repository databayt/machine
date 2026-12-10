"use client"

// sales — a change of the line, asked first: `request(change)` opens the yes, and on yes `act` runs it. One hook for the Line tab and
// for the Stop/Start beside each wave, so every control of the line asks the same way and says the same thing.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { useAction, type T } from "../support/parts"
import { Ask } from "./ask"
import { lineCopy } from "./config"
import { sendsMore, type LineChange } from "./line-pure"
import type { LineState } from "./types"

const sentence = (c: LineChange, t: T): string => {
  const base = c.action === "pause" ? lineCopy.askPause : c.action === "resume" ? lineCopy.askResume : c.action === "stopWave" ? lineCopy.askStop : c.action === "startWave" ? lineCopy.askStart : lineCopy.askCap
  return sendsMore(c) && c.action !== "resume" && c.action !== "startWave" ? `${t(base)} ${t(lineCopy.sendsMore)}` : t(base)
}

export function useLineAsk(act: (c: LineChange) => Promise<LineState>, lang: Locale) {
  const t = tr(lang === "ar")
  const [asking, setAsking] = useState<LineChange | null>(null)
  const run = useAction()
  const node = (
    <Ask
      open={asking !== null}
      title={asking && "wave" in asking ? asking.wave : t(asking?.action === "setCap" ? lineCopy.dailyCap : lineCopy.line)}
      text={asking ? sentence(asking, t) : ""}
      yes={t(lineCopy.yes)}
      no={t(lineCopy.cancel)}
      onNo={() => setAsking(null)}
      onYes={() => {
        const c = asking
        setAsking(null)
        if (c) void run.run(() => act(c))
      }}
    />
  )
  return { request: setAsking, node, busy: run.busy, error: run.error }
}
