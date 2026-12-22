"use client"

// sales — "Add a line": one sentence for one school, under its message, until the first message leaves.
import { useId } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"

import { lineProblems, openingCopy } from "./config-queue"
import { lineProblem, MAX_LINE } from "./opening-pure"
import type { Opening } from "./use-opening"

export function OpeningBox({ opening, isAr }: { opening: Opening; isAr: boolean }) {
  const t = tr(isAr)
  const id = useId()
  const { note, draft, busy, error } = opening
  const muted = "text-muted-foreground text-xs"
  const failure = error ? (
    <p role="alert" className="text-destructive text-xs">
      {t(openingCopy.failed)} <bdi>{error}</bdi>
    </p>
  ) : null
  if (!note) return failure ?? <p className={muted}>{t(openingCopy.loading)}</p>
  if (!note.available) return <p className={muted}>{t(openingCopy.unavailable)}</p>
  const problem = lineProblem(draft)
  const author = note.line && note.by ? (
    <span>
      {t(openingCopy.by)} <bdi>{note.by}</bdi>
    </span>
  ) : null
  return (
    <div className="flex flex-col gap-1.5" dir={isAr ? "rtl" : "ltr"}>
      <label htmlFor={id} className="text-xs font-medium">
        {t(openingCopy.label)}
      </label>
      <Input
        id={id}
        dir="auto"
        value={note.locked ? note.line : draft}
        maxLength={MAX_LINE}
        placeholder={t(openingCopy.hint)}
        disabled={note.locked || busy}
        aria-invalid={!!problem}
        className="h-8 text-sm"
        onChange={(e) => opening.type(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === "Enter" && !e.nativeEvent.isComposing) opening.save(draft)
        }}
      />
      <div className={`${muted} flex flex-wrap items-center gap-x-3 gap-y-1`}>
        {note.locked ? <span>{t(openingCopy.locked)}</span> : null}
        {problem && !note.locked ? <span className="text-destructive">{t(lineProblems[problem])}</span> : null}
        {author}
        {note.locked ? null : (
          <div className="ms-auto flex items-center gap-2">
            <span dir="ltr" className="tabular-nums">
              {draft.length}/{MAX_LINE}
            </span>
            <Button type="button" size="sm" variant="ghost" disabled={busy || (!note.line && !draft)} onClick={() => (note.line ? opening.save("") : opening.type(""))}>
              {t(openingCopy.clear)}
            </Button>
            <Button type="button" size="sm" disabled={busy || !!problem || draft.trim() === note.line} onClick={() => opening.save(draft)}>
              {t(openingCopy.save)}
            </Button>
          </div>
        )}
      </div>
      {failure}
    </div>
  )
}
