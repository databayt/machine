"use client"

import { useEffect, useState } from "react"

import { Dot, type T } from "../support/parts"
import { loadPaidTools, loadReadiness } from "./actions"
import { copy } from "./config"
import { CopyButton } from "./copy-button"
import { levelWord, paidWord } from "./queue-pure"
import type { ReadyRow, ToolReady } from "./types"

const tone = (level: string) => (level === "ok" ? "ok" : level === "warn" ? "run" : "fail")

/**
 * The Tools tab: the checks of the machine and the line (what is wrong first, each with the command that fixes it),
 * then the paid tools. A paid tool only says whether it is set up: nothing here spends money.
 */
export function ToolsTab({ t, stamp }: { t: T; stamp: string }) {
  const [state, setState] = useState<{ rows: ReadyRow[]; paid: ToolReady[] } | null>(null)
  useEffect(() => {
    let live = true
    void Promise.all([loadReadiness(), loadPaidTools()]).then(([rows, paid]) => live && setState({ rows, paid }))
    return () => {
      live = false
    }
  }, [stamp])

  if (!state) return <p className="font-sans text-xs text-muted-foreground">{t(copy.loading)}</p>
  if (state.rows.length === 0 && state.paid.length === 0) return <p className="font-sans text-sm text-muted-foreground">{t(copy.noToolChecks)}</p>
  return (
    <div className="flex flex-col gap-3 font-sans">
      {state.rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-foreground/10">
          {state.rows.map((r) => (
            <li key={r.name} className="flex items-center gap-2 py-1.5">
              <Dot tone={tone(r.level)} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
                <span className="truncate text-sm">
                  <bdi dir="ltr">{r.name}</bdi> <span className="text-xs text-muted-foreground">{t(levelWord(r.level))}</span>
                </span>
                {r.detail && (
                  <span className="truncate text-xs text-muted-foreground" title={r.detail}>
                    <bdi dir="ltr">{r.detail}</bdi>
                  </span>
                )}
              </span>
              {r.fix && <CopyButton text={r.fix} label={t(copy.copyFix)} done={t(copy.copied)} />}
            </li>
          ))}
        </ul>
      )}
      {state.paid.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t(copy.paidTools)}</span>
          <ul className="flex flex-col divide-y divide-foreground/10">
            {state.paid.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5">
                <Dot tone={p.ready ? "ok" : "none"} />
                <span className="min-w-0 flex-1 truncate text-sm text-start">
                  <bdi dir="ltr">{p.id}</bdi> <span className="text-xs text-muted-foreground">{t(paidWord(p.ready))}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
