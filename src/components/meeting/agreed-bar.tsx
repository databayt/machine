"use client"

// meeting — the strip over a meeting's note: Claude is still writing the minutes, or there are tasks nobody filed yet.
import { useEffect, useState } from "react"
import { ListChecksIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"

import { tr } from "../chat/config"
import { notesRead } from "../notes/actions"
import { agreedOpen } from "./agreed-actions"
import { agreedCopy as copy } from "./agreed-config"
import { AgreedDialog } from "./agreed-dialog"
import { useWriting } from "./note-work"

/** `version` changes whenever the note's text on disk may have. */
export function AgreedBar({ lang, path, version }: { lang: Locale; path: string; version: string | null }) {
  const t = tr(lang === "ar")
  const writing = useWriting(path)
  const [count, setCount] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const [again, setAgain] = useState(0)

  useEffect(() => {
    let live = true
    notesRead(path)
      .then(agreedOpen)
      .then(
        (n) => live && setCount(n),
        () => live && setCount(0),
      )
    return () => {
      live = false
    }
  }, [path, version, writing, again])

  if (writing)
    return (
      <p role="status" className="text-muted-foreground shrink-0 px-8 pt-3 text-sm">
        {t(copy.writing)}
      </p>
    )
  if (!count && !reviewing) return null
  return (
    <div className="flex shrink-0 items-center gap-3 px-8 pt-3">
      <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setReviewing(true)}>
        <ListChecksIcon aria-hidden />
        {t(copy.review)} <span className="tabular-nums">{count}</span>
      </Button>
      {reviewing && (
        <AgreedDialog
          lang={lang}
          path={path}
          onClose={() => {
            setReviewing(false)
            setAgain((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
