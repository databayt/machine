"use client"

// `/notes/` — the shared notes inside the office shell, Apple Notes' way: column two lists the notes by
// period; the content is the open note (`?f=<path>`) with its toolbar and one plain editor that saves
// itself. Below `lg` one pane shows at a time: the list, or the note with a back chevron.
import { useCallback, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeft, RefreshCwIcon, SplitIcon, SquarePen } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { AgreedBar } from "../meeting/agreed-bar"
import { BAR, COL, glass } from "../messages/styles"
import { useOffice } from "../office/state"
import { notesCreate, notesSync } from "./actions"
import { copy } from "./config"
import { DeleteButton } from "./delete"
import { Editor } from "./editor"
import { NotesList, NotesListHeader } from "./list"
import NotesLoading from "./loading"
import { errorText, notesHref } from "./pure"
import { useNotes } from "./use-notes"

export default function Notes({ lang }: { lang: Locale }): React.JSX.Element {
  const { inApp, toggleBoxes } = useOffice()
  const path = useSearchParams().get("f")
  const t = tr(lang === "ar")
  const router = useRouter()
  const { notes, reload } = useNotes(inApp === true)
  const [busy, setBusy] = useState<"new" | "sync" | null>(null)
  const [error, setError] = useState<unknown>(null)

  const make = useCallback(async () => {
    setBusy("new")
    setError(null)
    try {
      const n = await notesCreate({ title: t(copy.newNote), mail: null, event: null })
      reload()
      router.push(notesHref(lang, n.path))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }, [lang, reload, router, t])

  const sync = useCallback(async () => {
    setBusy("sync")
    setError(null)
    try {
      await notesSync()
      reload()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }, [reload])

  if (!inApp) return <NotesLoading />

  const meta = path ? (notes?.find((n) => n.path === path) ?? null) : null

  return (
    <>
      <section className={cn("border-border/60 min-h-0 w-full shrink-0 flex-col border-e", COL.list, path ? "hidden lg:flex" : "flex")}>
        <NotesListHeader lang={lang} count={notes?.length ?? null} busy={busy !== null} onToggleBoxes={toggleBoxes} onNew={() => void make()} />
        <NotesList lang={lang} notes={notes} path={path} />
      </section>
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col", path ? "flex" : "hidden lg:flex")}>
        <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
          <Button size="icon-sm" variant="ghost" className="lg:hidden" aria-label={t(copy.back)} title={t(copy.back)} onClick={() => router.push(notesHref(lang))}>
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
          <Button size="icon-sm" variant="ghost" disabled={busy !== null} aria-label={t(copy.newNote)} title={t(copy.newNote)} onClick={() => void make()}>
            <SquarePen strokeWidth={1.75} />
          </Button>
          <Button size="icon-sm" variant="ghost" disabled={busy !== null} aria-label={t(busy === "sync" ? copy.syncing : copy.syncNow)} title={t(copy.syncNow)} onClick={() => void sync()}>
            <RefreshCwIcon strokeWidth={1.75} className={cn(busy === "sync" && "animate-spin")} />
          </Button>
          <DeleteButton
            lang={lang}
            path={path}
            onDone={() => {
              reload()
              router.push(notesHref(lang))
            }}
          />
          {meta?.conflict && (
            <span title={t(copy.conflict)} aria-label={t(copy.conflict)} className="ms-auto inline-flex size-8 items-center justify-center text-amber-600">
              <SplitIcon className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
          )}
        </div>
        {error !== null && (
          <p role="alert" className="text-destructive px-8 pt-3 text-sm" dir="auto">
            {t(errorText(error))}
          </p>
        )}
        {path && meta?.event && <AgreedBar key={path} lang={lang} path={path} version={meta.updatedAt} />}
        {path ? (
          <Editor key={path} lang={lang} path={path} stamp={meta?.updatedAt ?? null} onSaved={reload} />
        ) : (
          <p className="text-muted-foreground flex flex-1 items-center justify-center text-sm">{t(copy.noSelection)}</p>
        )}
      </section>
    </>
  )
}
