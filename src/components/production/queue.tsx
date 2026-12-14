"use client"

import { useEffect, useState } from "react"
import { ExternalLinkIcon } from "lucide-react"

import type { T } from "../support/parts"
import { openUrl } from "../sales/actions"
import { loadQueue } from "./actions"
import { copy } from "./config"
import { CopyButton } from "./copy-button"
import { queueLine } from "./queue-pure"
import { ListButton } from "./row-button"
import type { QueueRow } from "./types"

/**
 * The Queue tab: the films waiting on a person at a gate (oldest first), then the films whose next stage is open.
 * One line per row, as in the Films list; a tap opens the film. A gate row carries the approve command to copy:
 * the app never approves anything.
 */
export function QueueTab({ repo, isAr, t, id, stamp, onPick }: { repo: string; isAr: boolean; t: T; id: string | null; stamp: string; onPick: (id: string) => void }) {
  const [rows, setRows] = useState<QueueRow[] | null | undefined>(undefined)
  const [now, setNow] = useState(0)
  useEffect(() => {
    let live = true
    void loadQueue(repo || null).then((r) => {
      if (!live) return
      setNow(Date.now())
      setRows(r)
    })
    return () => {
      live = false
    }
  }, [repo, stamp])

  if (rows === undefined) return <p className="font-sans text-xs text-muted-foreground">{t(copy.loading)}</p>
  if (rows === null) return <p className="font-sans text-xs text-muted-foreground">{t(copy.queueFailed)}</p>
  if (rows.length === 0) return <p className="font-sans text-sm text-muted-foreground">{t(copy.nothingWaiting)}</p>
  return (
    <ul className="flex flex-col divide-y divide-foreground/10 font-sans">
      {rows.map((r) => (
        <li key={`${r.kind}:${r.film}`} className="flex items-center gap-1">
          <ListButton active={r.kind !== "series" && r.film === id} onClick={() => r.kind !== "series" && onPick(r.film)} className="items-center gap-2.5 py-1.5">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
              <span className="truncate text-sm">
                <bdi dir="ltr">{r.title}</bdi>
              </span>
              <span className="truncate text-xs text-muted-foreground">
                <bdi>{queueLine(r, isAr, now)}</bdi>
              </span>
            </span>
          </ListButton>
          {r.issue_url && (
            <button
              type="button"
              aria-label={t(copy.openIssue)}
              title={r.issue ?? t(copy.openIssue)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void openUrl(r.issue_url ?? "").catch(() => {})}
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground"
            >
              <ExternalLinkIcon aria-hidden className="size-3.5" />
            </button>
          )}
          {r.command && <CopyButton text={r.command} label={t(copy.copyCommand)} done={t(copy.copied)} />}
        </li>
      ))}
    </ul>
  )
}
