"use client"

// issues — the opened-issue queue above the issues: what waits, what runs and on which computer, what needs a person (databayt/kun#630).
// Shown only while the queue is on and holds something.
import { useCallback, useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import type { Waiting } from "../reports/types"
import { openUrl } from "../sales/actions"
import { useInMachine } from "../shell/content"
import { POLL_MS, issueUrl, stateText, waitingCopy } from "./waiting-pure"

export function WaitingList({ lang }: { lang: Locale }): React.JSX.Element | null {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const [queue, setQueue] = useState<Waiting | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    if (document.visibilityState !== "visible") return
    invoke<Waiting>("plugin:reports|waiting_issues")
      .then((q) => {
        setQueue(q)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    if (!inApp) return
    load()
    const id = window.setInterval(load, POLL_MS)
    document.addEventListener("visibilitychange", load)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", load)
    }
  }, [inApp, load])

  if (failed && !queue) return <p className="text-muted-foreground pb-6 text-sm">{t(waitingCopy.failed)}</p>
  if (!queue?.on || queue.issues.length === 0) return null
  return (
    <section aria-label={t(waitingCopy.title)} className="flex min-w-0 flex-col gap-2 pb-8">
      <h2 className="text-sm font-medium">{t(waitingCopy.title)}</h2>
      <p className="text-muted-foreground text-xs">{t(waitingCopy.hint)}</p>
      <ul className="flex min-w-0 flex-col">
        {queue.issues.map((i) => (
          <li key={`${i.repo}#${i.number}`}>
            <button type="button" onClick={() => void openUrl(issueUrl(i)).catch(() => {})} className="hover:bg-muted/50 flex w-full min-w-0 items-baseline gap-3 rounded-md px-2 py-1.5 text-start text-sm transition-colors">
              <span className="min-w-0 flex-1">
                <bdi dir="auto" className="block truncate">{i.title}</bdi>
                {i.why ? <bdi dir="auto" className="text-muted-foreground block text-xs">{i.why}</bdi> : null}
              </span>
              <span dir="ltr" className="text-muted-foreground shrink-0 text-xs tabular-nums">{i.repo}#{i.number}</span>
              <span className={i.state === "asks" ? "shrink-0 text-xs font-medium" : "text-muted-foreground shrink-0 text-xs"}>{t(stateText(i))}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
