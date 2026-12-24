"use client"

// mathematics/verify — the ledger as lines, each locked to the one before, and the button that checks the chain.
import { useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import { Button } from "@/components/ui/button"

import { copy, fill } from "./config"
import { chain, entriesOf, verify, type Line } from "./ledger"

export function Verify({ isAr, raw }: { isAr: boolean; raw: unknown }) {
  const t = tr(isAr)
  const [lines, setLines] = useState<Line[]>([])
  const [state, setState] = useState<"idle" | "busy" | { ok: true; head: string } | { ok: false; n: number }>("idle")

  useEffect(() => {
    let live = true
    setState("idle")
    chain(entriesOf(raw)).then((l) => live && setLines(l))
    return () => {
      live = false
    }
  }, [raw])

  async function check() {
    setState("busy")
    setState(await verify(lines))
  }
  const done = typeof state === "object" ? state : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" disabled={state === "busy"} onClick={check}>
          {state === "busy" ? t(copy.verifying) : t(copy.verify)}
        </Button>
        {done && (
          <p role="status" className={done.ok ? "text-sm text-emerald-600 dark:text-emerald-400" : "text-sm text-destructive"}>
            {done.ok ? (
              <>
                ✓ {fill(t(copy.okLine), { n: lines.length })} <code dir="ltr" className="break-all text-xs">{done.head.slice(0, 16)}…</code>
              </>
            ) : (
              <>✗ {fill(t(copy.badLine), { n: done.n })}</>
            )}
          </p>
        )}
      </div>
      {done?.ok && <p className="text-xs text-muted-foreground">{t(copy.headNote)}</p>}
      {raw !== undefined && lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t(copy.noLedger)}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                {[copy.colN, copy.colIssue, copy.colWho, copy.colPoints, copy.colHash].map((c) => (
                  <th key={c.en} scope="col" className="pb-2 pe-4 text-start font-normal">
                    {t(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.n} className="border-t border-foreground/10">
                  <td dir="ltr" className="py-1.5 pe-4 text-start tabular-nums text-muted-foreground">
                    {l.n}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start">
                    {l.issue}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start">
                    {l.login}
                  </td>
                  <td dir="ltr" className="py-1.5 pe-4 text-start tabular-nums">
                    {l.share}
                  </td>
                  <td dir="ltr" className="py-1.5 text-start font-mono text-xs text-muted-foreground" title={l.hash}>
                    {l.hash.slice(0, 12)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
