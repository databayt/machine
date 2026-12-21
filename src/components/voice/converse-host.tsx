"use client"

// voice — the live voice screen of the home chat, drawn above the composer so the chat can change under it.
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

import type { Locale } from "@/components/local/config"
import { useHoldUpdate } from "../health/place"
import { Converse } from "./converse"
import { closeConverse, useTalk } from "./converse-open"
import type { ConverseLine } from "./converse-pure"
import { SeatConverse } from "./seat-converse"

/**
 * Every opening starts fresh (machine#230): no words of an earlier conversation go to kun. Older builds kept them under this
 * prefix; what they left is deleted.
 */
const OLD_ARCHIVE = "kun.converse."
function dropOldArchive(): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith(OLD_ARCHIVE)) localStorage.removeItem(key)
}

type Turn = { role: "user" | "assistant"; text: string }

interface Props {
  lang: Locale
  /** `private`: the chat holds client data. The ChatGPT seat refuses it; Kun's voice still talks. */
  context?: { dept?: string; repo?: string; sub?: string; block?: string; private?: boolean; chat?: () => Turn[] | null }
  /** The brain asked for real work: the text goes to the chat as a normal message. */
  onHandoff: (text: string) => void
  /** The words of conversation `talk` so far, each time they change (machine#232). The ChatGPT seat sends none. */
  onLines: (talk: string, lines: ConverseLine[]) => void
}

export function ConverseHost({ lang, context, onHandoff, onLines }: Props) {
  const talk = useTalk()
  useHoldUpdate(!!talk)
  /**
   * Kun's own voice (native Rust loop) by default: it is measured and tuned, and the free ChatGPT seat failed most starts
   * (login, call, voice limit) after waiting up to 12 s. `kun.voice.engine = "chatgpt"` asks for ChatGPT's voice first
   * (machine#192); it still hands over to the Kun voice when it cannot run.
   */
  const [fallback, setFallback] = useState<{ talk: string; why: string } | null>(null)
  useEffect(() => {
    dropOldArchive()
    return closeConverse // the chat is gone: it must not reopen by itself
  }, [])
  if (!talk) return null
  const fell = fallback?.talk === talk ? fallback.why : null
  return createPortal(
    !fell && localStorage.getItem("kun.voice.engine") === "chatgpt" ? (
      <SeatConverse
        lang={lang}
        dept={context?.dept}
        repo={context?.repo}
        privateChat={context?.private === true}
        onFallback={(why) => setFallback({ talk, why })}
        onClose={closeConverse}
      />
    ) : (
      <Converse
        key={talk}
        lang={lang}
        notice={fell ? `${lang === "ar" ? "صوت كن بدل ChatGPT" : "Kun voice instead of ChatGPT"}: ${fell}` : undefined}
        dept={context?.dept}
        repo={context?.repo}
        sub={context?.sub}
        block={context?.block}
        chat={context?.chat}
        onHandoff={(_dept, text) => onHandoff(text)}
        onLines={(lines) => onLines(talk, lines)}
        onClose={closeConverse}
      />
    ),
    document.body,
  )
}
