"use client"

// The top of an open message: round avatar, sender (with the add-to-contacts button for a stranger), subject, To and Cc, and the
// folder and time at the end.
import { UserPlus } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { copy as contactsCopy } from "../contacts/config"
import { initialOf } from "../meeting/pure"
import { copy } from "./config"
import { READER } from "./styles"
import type { MailMessage } from "./types"
import { who } from "./words"

const names = (l: MailMessage["to"]) => l.map((p) => (p.name ? `${p.name} <${p.addr}>` : p.addr)).join(", ")

export function MessageHeader({
  msg,
  lang,
  meta,
  addable,
  busy,
  onAdd,
}: {
  msg: MailMessage
  lang: Locale
  /** The folder and time, already joined. */
  meta: string
  /** The sender is in no address book: show the add button. */
  addable: boolean
  busy: boolean
  onAdd: () => void
}) {
  const t = tr(lang === "ar")
  return (
    <header className={cn("flex shrink-0 items-start", READER.gap)}>
      <span aria-hidden className={cn("bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-full text-base font-semibold", READER.avatar)}>
        {initialOf(who(msg.from, "?"))}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate font-bold" dir="auto" title={names([msg.from])}>
            <bdi>{who(msg.from, t(copy.unknownSender))}</bdi>
          </span>
          {addable && (
            <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={t(contactsCopy.add)} title={t(contactsCopy.add)} onClick={onAdd} className="size-6">
              <UserPlus />
            </Button>
          )}
        </div>
        <h2 className="text-sm font-medium" dir="auto">
          {msg.subject || t(copy.noSubject)}
        </h2>
        <p className="text-muted-foreground text-xs break-words" dir="auto">
          <span className="font-medium">{t(copy.to)}:</span> {names(msg.to)}
        </p>
        {msg.cc.length > 0 && (
          <p className="text-muted-foreground text-xs break-words" dir="auto">
            <span className="font-medium">{t(copy.cc)}:</span> {names(msg.cc)}
          </p>
        )}
      </div>
      <span className="text-muted-foreground shrink-0 text-end text-xs">{meta}</span>
    </header>
  )
}
