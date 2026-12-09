"use client"

// Continue in… — carries a Kun chat into a code agent. Closed it is one quiet text button; open it lists
// the installed agents that can take an opening prompt. A choice saves the conversation to a file (Rust
// writes it; the text never goes on a command line) and opens a new Terminal tab whose agent reads it
// first. The chat itself is not touched. A private chat is offered Claude Code (the person's own sign-in)
// only: private work never goes to a free model.
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { terminalLanes, terminalSaveContext } from "../terminal/actions"
import { carryHref, MAX_CONTEXT_CHARS, seedTargets, transcriptText, type Target } from "../brainstorm/handoff"
import { copy } from "../brainstorm/config"
import { tr } from "./config"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

export function ContinueIn({
  lang,
  turns,
  privateChat,
  session,
  task,
}: {
  lang: Locale
  turns: { role: "user" | "assistant"; text: string }[]
  privateChat: boolean
  /** The chat's session id: the terminal opened from here links back to it. */
  session?: string | null
  /** The issue the chat is about: the terminal keeps it. */
  task?: string | null
}) {
  const t = tr(lang === "ar")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [targets, setTargets] = useState<Target[] | null>(null)

  // Asked for once, whenever the chat has something to carry; outside the app there are no lanes.
  const has = turns.some((x) => x.text.trim())
  useEffect(() => {
    if (!has || targets) return
    terminalLanes()
      .then((l) => setTargets(seedTargets(l, privateChat)))
      .catch(() => setTargets([]))
  }, [has, targets, privateChat])
  // The privacy of a chat can change under an open list: the offer follows it.
  useEffect(() => setTargets(null), [privateChat])

  if (!has || !targets || targets.length === 0) return null

  const carry = async (target: Target) => {
    setBusy(true)
    setFailed(false)
    try {
      const text = transcriptText(turns, "Kun", MAX_CONTEXT_CHARS)
      if (!text) return
      const path = await terminalSaveContext("Kun", text)
      router.push(carryHref(lang, target.lane, path, session, task))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <button type="button" className={quiet} onClick={() => setOpen(true)}>
        {t(copy.continueIn)}
      </button>
    )
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      {failed && <span className="text-sm text-muted-foreground">{t(copy.carryFailed)}</span>}
      {targets.map((a) => (
        <button key={a.lane} type="button" className={quiet} disabled={busy} onClick={() => void carry(a)}>
          <bdi>{a.name}</bdi>
        </button>
      ))}
      <button type="button" className={quiet} onClick={() => setOpen(false)}>
        {t(copy.cancel)}
      </button>
      <p className="basis-full text-xs text-muted-foreground">{t(copy.carryNote)}</p>
    </div>
  )
}
