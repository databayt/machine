"use client"

// sales — Chat > Chats: the live chats with schools (who answers, the stage, the last time), and one opened to read, with Take over / Give back.
// Drill-down swaps the list for the chat (no scroll over both). The names come from the CRM at render and are held in memory only;
// the line sends the phone already masked. Taking a chat over or giving it back asks a yes first.
import { ArrowLeftIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { useInMachine } from "../shell/content"
import { Dot, ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { chatAct, chatMessages, chatsList, chatsWatch, salesNames } from "./actions"
import { Ask } from "./ask"
import type { Copy } from "../chat/config"
import { copy, lineCopy } from "./config"
import { agoText } from "./jobs"
import { canGiveBack, canTakeOver, fromSchool, sortChats, waitsForPerson } from "./line-pure"
import { Num } from "./parts"
import { errorText, nameMap } from "./show"
import type { ChatMessage, ChatRow } from "./types"
import { useKept } from "./use-kept"

const OPEN_MS = 15_000

/** Who answers: a person or the agent, as a small dot and word. */
function ModeBadge({ chat, t }: { chat: ChatRow; t: T }) {
  const human = chat.mode === "human"
  return (
    <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-xs">
      <Dot tone={waitsForPerson(chat) ? "run" : human ? "ok" : "none"} />
      {t(human ? lineCopy.human : lineCopy.agent)}
    </span>
  )
}

export function ChatsView({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const { value: chats, error, reload } = useKept<ChatRow[]>({ event: "sales-chats://live", read: chatsList, watch: chatsWatch, enabled: inApp === true })
  const [names, setNames] = useState<Record<string, string>>({})
  const [openId, setOpenId] = useState<string | null>(null)
  const ids = useMemo(() => (chats ?? []).map((c) => c.companyId).sort().join(","), [chats])
  useEffect(() => {
    if (!ids) return
    let live = true
    salesNames(ids.split(","))
      .then((list) => live && setNames(nameMap(list)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [ids])
  if (!inApp) return null
  if (!chats) return <Muted>{t(error ? lineCopy.failed : lineCopy.loading)}</Muted>
  const open = chats.find((c) => c.companyId === openId)
  if (open) return <ChatDetail chat={open} name={names[open.companyId] ?? ""} lang={lang} onBack={() => setOpenId(null)} onChanged={() => void reload()} />
  if (chats.length === 0) return <Muted>{t(lineCopy.noChats)}</Muted>
  const now = Date.now()
  return (
    <div className="flex flex-col gap-1 font-sans text-sm">
      <ErrorLine error={error} />
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {sortChats(chats).map((c) => {
          const stage = (copy.stageWords as Record<string, Copy>)[c.stage.toLowerCase()]
          return (
            <li key={c.companyId}>
              <button type="button" onClick={() => setOpenId(c.companyId)} className="hover:bg-foreground/5 flex w-full min-w-0 items-center gap-3 rounded-lg px-1 py-2 text-start">
                <span className={cn("min-w-0 flex-1 truncate", !names[c.companyId] && "text-muted-foreground")}>{names[c.companyId] || t(lineCopy.unnamed)}</span>
                <span className="text-muted-foreground hidden shrink-0 text-xs sm:inline">{stage ? t(stage) : c.stage}</span>
                {c.optedOut ? <span className="text-muted-foreground shrink-0 text-xs">{t(lineCopy.optedOut)}</span> : <ModeBadge chat={c} t={t} />}
                <span className="text-muted-foreground w-16 shrink-0 text-end text-xs">{agoText(c.lastAt, now, lang === "ar")}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** One chat opened: the messages, oldest first, and the one button that changes who answers. */
function ChatDetail({ chat, name, lang, onBack, onChanged }: { chat: ChatRow; name: string; lang: Locale; onBack: () => void; onChanged: () => void }) {
  const t = tr(lang === "ar")
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [asking, setAsking] = useState<"takeover" | "giveback" | null>(null)
  const act = useAction()
  const read = () =>
    chatMessages(chat.companyId)
      .then((m) => {
        setMessages(m)
        setReadError(null)
      })
      .catch((e: unknown) => setReadError(errorText(e)))
  useVisibleInterval(() => void read(), OPEN_MS, { immediate: true })
  const action = canTakeOver(chat) ? "takeover" : canGiveBack(chat) ? "giveback" : null
  const now = Date.now()
  return (
    <div className="flex min-w-0 flex-col gap-3 font-sans text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onBack} aria-label={t(lineCopy.back)} title={t(lineCopy.back)} className="hover:bg-foreground/5 text-muted-foreground rounded-full p-1.5">
          <ArrowLeftIcon className="size-4 rtl:rotate-180" />
        </button>
        <span className="min-w-0 flex-1 truncate font-medium">{name || t(lineCopy.unnamed)}</span>
        <Num className="text-muted-foreground shrink-0 text-xs">{chat.phoneMasked}</Num>
        <ModeBadge chat={chat} t={t} />
        {action ? (
          <Pill disabled={act.busy} onClick={() => setAsking(action)}>
            {t(action === "takeover" ? lineCopy.takeOver : lineCopy.giveBack)}
          </Pill>
        ) : null}
      </div>
      <ErrorLine error={act.error ?? readError} />
      {messages === null ? <Muted>{t(lineCopy.loading)}</Muted> : messages.length === 0 ? <Muted>{t(lineCopy.noMessages)}</Muted> : <Thread messages={messages} now={now} isAr={lang === "ar"} t={t} />}
      <Ask
        open={asking !== null}
        title={name || t(lineCopy.unnamed)}
        text={t(asking === "takeover" ? lineCopy.askTakeOver : lineCopy.askGiveBack)}
        yes={t(lineCopy.yes)}
        no={t(lineCopy.cancel)}
        onNo={() => setAsking(null)}
        onYes={() => {
          const a = asking
          setAsking(null)
          if (a)
            void act.run(async () => {
              await chatAct(chat.companyId, a)
              onChanged()
            })
        }}
      />
    </div>
  )
}

/** The messages as bubbles: the school's at the start, ours at the end, each with who sent it and when. */
function Thread({ messages, now, isAr, t }: { messages: ChatMessage[]; now: number; isAr: boolean; t: T }) {
  return (
    <ul className="flex max-h-[22rem] flex-col gap-2 overflow-y-auto pe-1">
      {messages.map((m, i) => {
        const school = fromSchool(m.direction)
        return (
          <li key={`${m.createdAt}-${i}`} className={cn("flex max-w-[85%] flex-col gap-0.5", school ? "self-start" : "self-end items-end")}>
            <div dir="auto" className={cn("rounded-xl px-3 py-2 text-start leading-5 whitespace-pre-wrap", school ? "bg-muted/60" : "bg-foreground/10")}>
              {m.text}
            </div>
            <span className="text-muted-foreground text-xs">
              {[school ? t(lineCopy.fromSchool) : m.by, agoText(m.createdAt, now, isAr)].filter(Boolean).join(" · ")}
              {m.status && !school ? ` · ${m.status}` : ""}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
