"use client"

// sales — the message as the school sees it, on the channel it goes by. A WhatsApp message is plain text with the film as a
// link (no film is attached); an email is a subject over the same plain text, from sales@. Every line break is the sender's.
import { MailIcon } from "lucide-react"

import type { T } from "../support/parts"
import { copy } from "./config"
import { WhatsappIcon } from "./parts"
import { emailFrom, fillMessage, messageParts } from "./reach"
import type { Preview } from "./types"

export function Body({ text, t }: { text: string; t: T }) {
  return messageParts(text).map((p, i) => {
    if (p.kind === "link")
      return (
        <span key={i} dir="ltr" className="break-all text-[#027eb5] underline dark:text-[#53bdeb]">
          {p.text}
        </span>
      )
    if (p.kind === "blank") {
      const blank = copy.blanks[p.text.slice(1, -1) as keyof typeof copy.blanks]
      return (
        <span key={i} className="bg-foreground/10 rounded px-1 text-xs">
          {blank ? t(blank) : p.text}
        </span>
      )
    }
    return p.text
  })
}

/** `school` is the CRM's name (none while it has not loaded: the blank then shows as one). */
export function ChannelPreview({ preview, school, t }: { preview: Preview; school?: string; t: T }) {
  const lane = preview.lane.toLowerCase()
  const values = { school, video: preview.video?.url }
  const text = fillMessage(preview.body, values)
  const label = copy.lanes[lane as keyof typeof copy.lanes]
  const email = lane === "email"
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        {email ? <MailIcon className="size-3.5" aria-hidden /> : lane === "whatsapp" ? <WhatsappIcon className="size-3.5" /> : null}
        {label ? t(label) : preview.lane}
      </span>
      {email ? (
        <div className="border-border/60 overflow-hidden rounded-xl border">
          <div className="border-border/60 flex flex-col gap-1 border-b px-3 py-2">
            {preview.subject ? (
              <p dir="auto" className="text-sm font-semibold select-text">
                {fillMessage(preview.subject, values)}
              </p>
            ) : null}
            <p className="text-muted-foreground text-xs">
              <bdi>{emailFrom(preview.lang)}</bdi>
            </p>
          </div>
          <p dir="auto" className="px-3 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap select-text">
            <Body text={text} t={t} />
          </p>
        </div>
      ) : (
        // The school's side of the chat: our message is the white bubble on its wallpaper.
        <div className="rounded-xl bg-[#efeae2] p-2.5 dark:bg-[#0b141a]">
          <p dir="auto" className="w-fit max-w-[92%] rounded-lg rounded-ss-none bg-white px-2.5 py-1.5 text-[14.2px] leading-[19px] break-words whitespace-pre-wrap text-[#111b21] shadow-sm select-text dark:bg-[#202c33] dark:text-[#e9edef]" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" }}>
            <Body text={text} t={t} />
          </p>
        </div>
      )}
    </div>
  )
}
