"use client"

// sales — a message's words as they are sent: plain text with the film as a link (no film is attached), every line break the
// sender's. And the email that carries them.
import { MailIcon } from "lucide-react"
import { Fragment } from "react"

import type { T } from "../support/parts"
import { copy } from "./config"
import { emailFrom, fillMessage, messageParts, type Blanks } from "./reach"
import type { Preview } from "./types"

export function Body({ text, t }: { text: string; t: T }) {
  return messageParts(text).map((p, i) => {
    if (p.kind === "link")
      return (
        <span key={i} dir="ltr" className="[overflow-wrap:anywhere] text-[#027eb5] underline dark:text-[#53bdeb]">
          {/* A phone wraps an address after its slashes and hyphens, not inside a word. */}
          {p.text.split(/(?<=[/-])/).map((piece, j) => (
            <Fragment key={j}>
              {piece}
              <wbr />
            </Fragment>
          ))}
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

/** An email as it reaches the school: the subject over the plain text, from sales@. `school` is the CRM's name (none while it
 * has not loaded: the blank then shows as one). A WhatsApp message is drawn on the phone instead (wa-screen.tsx). */
export function EmailPreview({ preview, school, personal, t }: { preview: Preview; school?: string; personal?: Pick<Blanks, "price" | "line">; t: T }) {
  const values = { school, video: preview.video?.url, ...personal }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <MailIcon className="size-3.5" aria-hidden />
        {t(copy.lanes.email)}
      </span>
      <div className="border-border/60 overflow-hidden rounded-xl border">
        <div className="border-border/60 flex flex-col gap-1 border-b px-3 py-2">
          {preview.subject ? (
            <p dir="auto" className="text-sm font-semibold select-text">
              <Body text={fillMessage(preview.subject, values)} t={t} />
            </p>
          ) : null}
          <p className="text-muted-foreground text-xs">
            <bdi>{emailFrom(preview.lang)}</bdi>
          </p>
        </div>
        <p dir="auto" className="px-3 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap select-text">
          <Body text={fillMessage(preview.body, values)} t={t} />
        </p>
      </div>
    </div>
  )
}
