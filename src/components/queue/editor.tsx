"use client"

// queue — the same pane while its words are rewritten: the composer's borderless subject row and a body that fills.
import type { Locale } from "@/components/local/config"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { READER } from "../messages/styles"
import { copy } from "./config"
import { type Draft, isDirty, problemOf } from "./pure"

const bare = "rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"

export function Editor({ lang, draft, onChange }: { lang: Locale; draft: Draft; onChange: (d: Draft) => void }) {
  const t = tr(lang === "ar")
  const problem = isDirty(draft) ? problemOf(draft) : null
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-2", READER.pad)}>
      <label className="border-border/60 flex items-center gap-2 border-b py-0.5 text-sm">
        <span className="text-muted-foreground w-[4.5rem] shrink-0">{t(copy.subject)}</span>
        <Input className={cn(bare, "h-8")} dir="auto" value={draft.subject} onChange={(e) => onChange({ ...draft, subject: e.target.value })} />
      </label>
      <textarea
        aria-label={t(copy.body)}
        dir="auto"
        autoFocus
        value={draft.body}
        onChange={(e) => onChange({ ...draft, body: e.target.value })}
        className="min-h-0 w-full flex-1 resize-none bg-transparent text-base leading-relaxed outline-none md:text-sm"
      />
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {t(copy[problem])}
        </p>
      )}
    </div>
  )
}
