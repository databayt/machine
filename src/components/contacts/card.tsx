"use client"

// contacts — the content pane: a toolbar (back, refresh, delete) and the open contact's card.
import { ChevronLeft, RefreshCwIcon, Trash2Icon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { BAR, glass } from "../messages/styles"
import { copy } from "./config"
import { contactLabel } from "./pure"
import { Avatar } from "./list"
import type { Contact } from "./types"

function Field({ label, children, ltr }: { label: string; children: React.ReactNode; ltr?: boolean }) {
  return (
    <div className="border-border/50 flex flex-col gap-0.5 border-b py-2.5 last:border-0">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-sm break-words" dir={ltr ? "ltr" : "auto"}>
        {children}
      </span>
    </div>
  )
}

export function ContactCard({
  lang,
  contact,
  busy,
  hidden,
  onBack,
  onRefresh,
  onRemove,
}: {
  lang: Locale
  contact: Contact | null
  busy: boolean
  /** Below `lg` the list has the screen. */
  hidden: boolean
  onBack: () => void
  onRefresh: () => void
  onRemove: () => void
}) {
  const t = tr(lang === "ar")
  return (
    <section className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", hidden ? "hidden" : "flex")}>
      <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.back)} title={t(copy.back)} onClick={onBack} className="lg:hidden">
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        <span className="flex-1" />
        <Button type="button" size="icon-sm" variant="ghost" disabled={busy} aria-label={t(copy.refresh)} title={t(copy.refresh)} onClick={onRefresh}>
          <RefreshCwIcon className={cn(busy && "animate-spin")} />
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" disabled={!contact} aria-label={t(copy.remove)} title={t(copy.remove)} onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </div>
      {contact ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-md flex-col px-6 py-8">
            <div className="flex flex-col items-center gap-3 pb-4">
              <Avatar label={contactLabel(contact)} className="size-24 text-4xl" />
              <h2 className="text-center text-2xl font-bold break-words" dir="auto">
                {contactLabel(contact)}
              </h2>
            </div>
            {contact.emails.map((e) => (
              <Field key={e} label={t(copy.email)} ltr>
                {e}
              </Field>
            ))}
            {contact.org && <Field label={t(copy.company)}>{contact.org}</Field>}
            <Field label={t(copy.mailbox)} ltr>
              {contact.mailbox}
            </Field>
          </div>
        </div>
      ) : (
        <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">{t(copy.none)}</div>
      )}
    </section>
  )
}
