"use client"

// voice — the entry of live voice mode: a waveform button in the composer that opens the overlay. Nothing outside the app.
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { isTauri } from "@tauri-apps/api/core"
import { AudioLinesIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { Converse } from "./converse"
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
  onHandoff: (dept: string, text: string) => void
  className?: string
}

export function ConverseButton({ lang, context, onHandoff, className }: Props) {
  const [available, setAvailable] = useState(false)
  const [open, setOpen] = useState(false)
  /**
   * Kun's own voice (native Rust loop) by default: it is measured and tuned, and the free ChatGPT seat failed most starts
   * (login, call, voice limit) after waiting up to 12 s. `kun.voice.engine = "chatgpt"` asks for ChatGPT's voice first
   * (machine#192); it still hands over to the Kun voice when it cannot run.
   */
  const [engine, setEngine] = useState<"chatgpt" | "kun">("kun")
  const [notice, setNotice] = useState<string | undefined>()
  useEffect(() => {
    dropOldArchive()
    setAvailable(isTauri())
  }, [])
  if (!available) return null
  const label = lang === "ar" ? "محادثة صوتية" : "Voice conversation"
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setEngine(localStorage.getItem("kun.voice.engine") === "chatgpt" ? "chatgpt" : "kun")
          setNotice(undefined)
          setOpen(true)
        }}
        aria-label={label}
        title={label}
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
          className,
        )}
      >
        <AudioLinesIcon className="size-[22px]" aria-hidden />
      </button>
      {open &&
        createPortal(
          engine === "chatgpt" ? (
            <SeatConverse
              lang={lang}
              dept={context?.dept}
              repo={context?.repo}
              privateChat={context?.private === true}
              onFallback={(why) => {
                setNotice(`${lang === "ar" ? "صوت كن بدل ChatGPT" : "Kun voice instead of ChatGPT"}: ${why}`)
                setEngine("kun")
              }}
              onClose={() => setOpen(false)}
            />
          ) : (
            <Converse
              lang={lang}
              notice={notice}
              dept={context?.dept}
              repo={context?.repo}
              sub={context?.sub}
              block={context?.block}
              chat={context?.chat}
              onHandoff={onHandoff}
              onClose={() => setOpen(false)}
            />
          ),
          document.body,
        )}
    </>
  )
}
