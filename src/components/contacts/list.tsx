"use client"

// contacts — column 2: the header (panel button, title and count, add), the quiet filter, then the A–Z list.
import { PanelLeft, PlusIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { COL, glass, LIST_HEAD, LIST_TOP } from "../messages/styles"
import { copy } from "./config"
import { contactId, contactLabel, countText, groupContacts, initialOf } from "./pure"
import type { Contact } from "./types"

export function Avatar({ label, className }: { label: string; className?: string }) {
  return (
    <span aria-hidden className={cn("bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-full font-medium", className)}>
      {initialOf(label)}
    </span>
  )
}

export function ContactList({
  lang,
  shown,
  total,
  ready,
  selectedId,
  q,
  onQ,
  error,
  hidden,
  onToggleBoxes,
  onAdd,
  onOpen,
}: {
  lang: Locale
  shown: Contact[]
  total: number
  ready: boolean
  selectedId: string | null
  q: string
  onQ: (q: string) => void
  error: string | null
  /** Below `lg` the card has the screen. */
  hidden: boolean
  onToggleBoxes: () => void
  onAdd: () => void
  onOpen: (c: Contact) => void
}) {
  const t = tr(lang === "ar")
  const groups = groupContacts(shown)
  return (
    <section aria-label={t(copy.title)} className={cn("border-border/60 min-h-0 w-full shrink-0 flex-col border-e lg:flex", COL.list, hidden ? "hidden" : "flex")}>
      <header className={cn(LIST_HEAD, glass)}>
        <div className={LIST_TOP}>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.mailbox)} title={t(copy.mailbox)} onClick={onToggleBoxes}>
            <PanelLeft className="rtl:-scale-x-100" />
          </Button>
          <div className="min-w-0 flex-1 px-1 pt-1.5">
            <h1 className="truncate text-base leading-tight font-bold">{t(copy.title)}</h1>
            {ready && <p className="text-muted-foreground truncate text-xs">{countText(total, lang)}</p>}
          </div>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.newContact)} title={t(copy.newContact)} onClick={onAdd}>
            <PlusIcon />
          </Button>
        </div>
        <Input value={q} onChange={(e) => onQ(e.target.value)} aria-label={t(copy.filter)} placeholder={t(copy.filter)} autoComplete="off" className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && (
          <p role="alert" className="text-muted-foreground px-4 py-3 text-sm" dir="auto">
            {error}
          </p>
        )}
        {ready && shown.length === 0 && !error && <p className="text-muted-foreground px-4 py-3 text-sm">{t(total === 0 ? copy.empty : copy.noMatch)}</p>}
        {groups.map((g) => (
          <section key={g.letter} aria-label={g.letter}>
            <h2 className="bg-background/95 text-muted-foreground sticky top-0 z-[1] px-4 py-1 text-xs font-semibold">{g.letter}</h2>
            <ul className="px-2">
              {g.items.map((c) => {
                const on = contactId(c) === selectedId
                return (
                  <li key={`${c.book}/${c.uid}`}>
                    <button type="button" aria-current={on || undefined} onClick={() => onOpen(c)} className={cn("flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-start", on ? "bg-muted" : "hover:bg-muted/50")}>
                      <Avatar label={contactLabel(c)} className="size-8 text-sm" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium" dir="auto">
                          {contactLabel(c)}
                        </span>
                        {c.name.trim() && c.emails[0] && (
                          <span dir="ltr" className="text-muted-foreground truncate text-start text-xs">
                            {c.emails[0]}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
