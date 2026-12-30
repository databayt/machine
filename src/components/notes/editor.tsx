"use client"

// notes — the plain editor. The text shown is the body; the front matter (title, mail, event) is kept
// aside and written back unchanged. Edits save ~800 ms after the last key and once more on leaving. A sync
// that changed the file reloads it only when nothing here is waiting to be saved. The date stamp sits above.
import { useCallback, useEffect, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { notesRead, notesWrite } from "./actions"
import { AUTOSAVE_MS, copy } from "./config"
import { EditorSkeleton } from "./loading"
import { holdOpen } from "./open"
import { errorText, joinNote, splitNote, stampDate } from "./pure"
import { onNotesChanged } from "./use-notes"

export function Editor({ lang, path, stamp, onSaved }: { lang: Locale; path: string; stamp: string | null; onSaved: () => void }) {
  const t = tr(lang === "ar")
  const [body, setBody] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const head = useRef("")
  const shown = useRef<string | null>(null)
  /** Typed here and not yet written. */
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(
    async (initial: boolean) => {
      await notesRead(path)
        .then((text) => {
          if (!initial && dirty.current) return
          const s = splitNote(text)
          head.current = s.head
          if (s.body !== shown.current) {
            shown.current = s.body
            setBody(s.body)
          }
          setError(null)
        })
        .catch((e) => setError(e))
    },
    [path],
  )

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!dirty.current || shown.current === null) return
    const text = joinNote(head.current, shown.current)
    dirty.current = false
    try {
      await notesWrite(path, text)
      onSaved()
    } catch (e) {
      dirty.current = true
      setError(e)
    }
  }, [path, onSaved])

  useEffect(() => {
    void load(true)
    const off = onNotesChanged(() => void load(false))
    return () => {
      off()
      void flush()
    }
  }, [load, flush])

  // Text another part of the app adds to this note (a meeting's summary) goes in after what is typed here is saved.
  useEffect(() => holdOpen({ path, flush, reload: () => load(false) }), [path, flush, load])

  useEffect(() => {
    if (body !== null) area.current?.focus({ preventScroll: true })
  }, [body !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  function change(v: string) {
    shown.current = v
    dirty.current = true
    setBody(v)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }

  const fail =
    error !== null ? (
      <p role="alert" className="text-destructive px-8 py-2 text-sm" dir="auto">
        {t(errorText(error))}
      </p>
    ) : null

  if (body === null) return fail ?? <EditorSkeleton />

  const when = stampDate(stamp, lang)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {when && <p className="text-muted-foreground shrink-0 pt-4 text-center text-xs">{when}</p>}
      {fail}
      <textarea
        ref={area}
        data-autosave={error === null ? "" : undefined}
        value={body}
        dir="auto"
        spellCheck
        aria-label={t(copy.title)}
        placeholder={t(copy.placeholder)}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void flush()}
        className="placeholder:text-muted-foreground/60 min-h-[60dvh] w-full flex-1 resize-none bg-transparent px-8 py-4 text-base leading-7 outline-none"
      />
    </div>
  )
}
