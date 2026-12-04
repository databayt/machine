"use client"

// One worker's workspace on the Terminal page: its mark and name, the quiet actions (open a terminal, chat
// with it, back to the cards), the terminals open on its lane and the chats it ran. Bare: no title, no
// toolbar. Pressing a launcher card swaps the page to this; Back swaps it back.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { AGENTS, writeTarget } from "../chat/target-pure"
import { tr } from "../chat/config"
import { Logo } from "../plugins/card"
import { listSessions } from "../sessions/actions"
import type { Session } from "../sessions/types"
import { copy } from "./config"
import { laneDriver, workerChats, workerSessions } from "./pure"
import type { SessionInfo, TerminalLane } from "./types"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

export function Worker({
  lang,
  lane,
  logo,
  sessions,
  onOpen,
  onReopen,
  onBack,
}: {
  lang: Locale
  lane: TerminalLane
  logo?: string
  sessions: SessionInfo[]
  onOpen: () => void
  onReopen: (id: string) => void
  onBack: () => void
}) {
  const t = tr(lang === "ar")
  const router = useRouter()
  const [chats, setChats] = useState<Session[]>([])
  useEffect(() => {
    let live = true
    listSessions()
      .then((l) => live && setChats(l))
      .catch(() => live && setChats([]))
    return () => {
      live = false
    }
  }, [lane.id])

  const driver = laneDriver(lane.id)
  const canChat = lane.installed && !!driver && AGENTS.some((a) => a.driver === driver)
  const terminals = workerSessions(sessions, lane.id)
  const recent = workerChats(chats, lane.id)
  const chatHref = (id: string) => `/${lang}/?s=${encodeURIComponent(id)}`

  return (
    <div className="flex w-full max-w-md flex-col gap-6">
      <div className="flex items-center gap-3">
        <Logo c={{ id: lane.id, name: lane.name, logo, blurb: { en: "", ar: "" } }} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          <bdi>{lane.name}</bdi>
        </span>
        {lane.installed ? (
          <span className="text-muted-foreground font-mono text-sm">{lane.id}</span>
        ) : (
          <span className="text-muted-foreground text-sm">{t(copy.notInstalled)}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" className={quiet} disabled={!lane.installed} onClick={onOpen}>
          {t(copy.openTerminal)}
        </button>
        {canChat && (
          <button
            type="button"
            className={quiet}
            onClick={() => {
              writeTarget(`agent:${driver}`)
              router.push(`/${lang}/`)
            }}
          >
            {t(copy.chatWith)}
          </button>
        )}
        <button type="button" className={quiet} onClick={onBack}>
          {t(copy.back)}
        </button>
      </div>

      {terminals.length > 0 && (
        <div className="flex flex-col gap-1">
          <h2 className="text-muted-foreground px-1 text-sm">{t(copy.openTerminals)}</h2>
          {terminals.map((s) => (
            <div key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
              <button type="button" onClick={() => onReopen(s.id)} className="hover:text-foreground flex min-w-0 flex-1 flex-col items-start text-start">
                <span className="max-w-full truncate">
                  <bdi>{s.name}</bdi>
                </span>
                {s.task && (
                  <span className="text-muted-foreground max-w-full truncate text-xs">
                    <bdi>{s.task}</bdi>
                  </span>
                )}
              </button>
              {!s.alive && <span className="text-muted-foreground text-xs">{t(copy.ended)}</span>}
              {s.origin && (
                <Link href={chatHref(s.origin)} className="text-muted-foreground hover:text-foreground shrink-0 text-xs transition-colors">
                  {t(copy.fromChat)}
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {recent.length > 0 && (
        <div className="flex flex-col gap-1">
          <h2 className="text-muted-foreground px-1 text-sm">{t(copy.recentChats)}</h2>
          {recent.map((c) => (
            <Link key={c.id} href={chatHref(c.id)} className="hover:bg-background/60 flex min-w-0 flex-col rounded-xl px-2 py-1.5 text-start transition-colors">
              <span className="truncate">
                <bdi>{c.title}</bdi>
              </span>
              {c.task && (
                <span className="text-muted-foreground truncate text-xs">
                  <bdi>{c.task}</bdi>
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
