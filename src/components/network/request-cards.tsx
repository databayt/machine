"use client"

// network — "For you" for a lead: a teammate's errand request, with Approve and Decline. Shown only when the inbox
// holds request messages for this login (kun sends them to engine logins) and hidden at once on a 403.
import { useCallback, useEffect, useReducer, useState } from "react"

import type { Locale } from "@/components/local/config"

import { button, quiet } from "../readiness/parts"
import { getMessages, messagesWatch, requestDecide } from "./actions"
import type { MessagesResponse } from "./types"
import { decideFailure, decideOpen, openIds, reduceDecide, requestCards, type RequestCard } from "./requests-pure"
import { useLive } from "@/lib/use-live"

const KEY = "kun.requests.open"
const EVERY_MS = 60_000

const read = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-50) : []
  } catch {
    return []
  }
}
const write = (ids: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(-50)))
  } catch {
    // private mode: the cards still work for this session
  }
}

const words = {
  asks: { en: "asks for", ar: "يطلب" },
  approve: { en: "Approve", ar: "وافق" },
  decline: { en: "Decline", ar: "ارفض" },
  approved: { en: "Approved. The engine Mac will do it.", ar: "تمت الموافقة. سينفّذه جهاز المحرك." },
  declined: { en: "Declined.", ar: "تم الرفض." },
  gone: { en: "Already decided.", ar: "سبق البتّ فيه." },
  working: { en: "...", ar: "..." },
}

/** The errands waiting for this login's yes or no; nothing at all when there are none. */
export default function RequestCards({ lang }: { lang: Locale }) {
  const [cards, setCards] = useState<RequestCard[]>([])
  const [open, setOpen] = useState<string[]>([])
  const [decided, setDecided] = useState<string[]>([])
  const [hidden, setHidden] = useState(false)
  const hide = useCallback(() => setHidden(true), [])

  // The inbox loads once; Rust reads it every minute while this window holds the lease and sends it when it changed.
  const { value: inbox } = useLive<MessagesResponse>({
    event: "messages://live",
    load: () => getMessages().catch(() => null),
    watch: messagesWatch,
    renewMs: EVERY_MS,
    enabled: true,
  })
  useEffect(() => {
    if (!inbox) return
    setCards(requestCards(inbox.messages))
    setOpen((kept) => {
      const next = openIds(kept.length ? kept : read(), inbox.messages, decided)
      write(next)
      return next
    })
  }, [inbox, decided])

  const shown = cards.filter((c) => open.includes(c.requestId) || decided.includes(c.requestId))
  if (hidden || shown.length === 0) return null
  return (
    <ul className="flex w-full flex-col gap-2">
      {shown.map((c) => (
        <Card
          key={c.requestId}
          lang={lang}
          card={c}
          onDecided={() => {
            setDecided((d) => [...d, c.requestId])
            setOpen((o) => {
              const next = o.filter((id) => id !== c.requestId)
              write(next)
              return next
            })
          }}
          onForbidden={hide}
        />
      ))}
    </ul>
  )
}

function Card({ lang, card, onDecided, onForbidden }: { lang: Locale; card: RequestCard; onDecided: () => void; onForbidden: () => void }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const [state, dispatch] = useReducer(reduceDecide, decideOpen)
  useEffect(() => {
    if (state.phase === "hidden") onForbidden()
  }, [state.phase, onForbidden])

  const decide = async (decision: "approve" | "decline") => {
    dispatch({ t: "decide", decision })
    try {
      await requestDecide(card.requestId, decision)
      dispatch({ t: "ok", decision })
      onDecided()
    } catch (e) {
      const ev = decideFailure(String(e))
      dispatch(ev)
      if (ev.t === "error" && ev.message === "gone") onDecided()
    }
  }

  const what = card.type ? `${card.type}${card.workspace ? ` (${card.workspace})` : ""}` : card.text
  const done = state.phase === "approved" || state.phase === "declined" || state.phase === "gone"
  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-background p-4 text-start" dir={isAr ? "rtl" : "ltr"}>
      <p className="text-sm" dir="auto">
        <span className="font-medium">@{card.who}</span> {card.type ? t(words.asks) : ""}{" "}
        <code dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
          {what}
        </code>
      </p>
      {done ? (
        <p className="text-sm text-muted-foreground">
          {state.phase === "approved" ? t(words.approved) : state.phase === "declined" ? t(words.declined) : t(words.gone)}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button className={button} disabled={state.phase === "deciding"} onClick={() => void decide("approve")}>
            {t(words.approve)}
          </button>
          <button className={quiet} disabled={state.phase === "deciding"} onClick={() => void decide("decline")}>
            {t(words.decline)}
          </button>
          {state.phase === "error" && <span className="text-sm text-destructive">{state.note}</span>}
        </div>
      )}
    </li>
  )
}
