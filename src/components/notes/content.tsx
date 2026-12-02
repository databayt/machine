"use client"

// `/notes/` — the shared notes. Bare: no title, no toolbar, no search. With `?f=<path>` the screen is one
// plain editor that saves itself; without it, the notes as quiet tiles. The open note is the sidebar's
// level under Notes. Only small icon buttons sit in a corner.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { PlusIcon, RefreshCwIcon, SplitIcon, Trash2Icon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { OfficeCrumbs } from "../office/crumbs"
import { PageShell } from "../shell/page"
import { notesCreate, notesRead, notesRemove, notesSync, notesWrite } from "./actions"
import { AUTOSAVE_MS, copy } from "./config"
import { errorText, joinNote, notesHref, splitNote } from "./pure"
import { NoteTile } from "./tile"
import { onNotesChanged, useNotes } from "./use-notes"
import type { NoteFile } from "./types"

const corner = "text-muted-foreground hover:text-foreground"

export default function Notes({ lang }: { lang: Locale }): React.JSX.Element | null {
  const inApp = useInMachine()
  const params = useSearchParams()
  const path = params.get("f")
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

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const meta = path ? notes?.find((n) => n.path === path) ?? null : null

  return (
    <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-3xl flex-1 gap-4">
      <div className="sticky top-0 z-10 -mt-2 flex items-center justify-end gap-0.5">
        {meta?.conflict && (
          <span title={t(copy.conflict)} aria-label={t(copy.conflict)} className="text-amber-600 me-auto inline-flex size-9 items-center justify-center">
            <SplitIcon className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
        )}
        <Button size="icon" variant="ghost" className={corner} disabled={busy !== null} aria-label={t(copy.newNote)} title={t(copy.newNote)} onClick={() => void make()}>
          <PlusIcon strokeWidth={1.75} />
        </Button>
        <Button size="icon" variant="ghost" className={corner} disabled={busy !== null} aria-label={t(busy === "sync" ? copy.syncing : copy.syncNow)} title={t(copy.syncNow)} onClick={() => void sync()}>
          <RefreshCwIcon strokeWidth={1.75} className={cn(busy === "sync" && "animate-spin")} />
        </Button>
        {path && <DeleteButton lang={lang} path={path} onDone={() => { reload(); router.push(notesHref(lang)) }} />}
      </div>
      {error !== null && (
        <p role="alert" className="text-destructive text-sm" dir="auto">
          {t(errorText(error))}
        </p>
      )}
      {path ? <Editor key={path} lang={lang} path={path} onSaved={reload} /> : <Tiles lang={lang} notes={notes} />}
    </PageShell>
  )
}

/** The delete icon and its one confirmation, the dialog the calendar uses. */
function DeleteButton({ lang, path, onDone }: { lang: Locale; path: string; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      await notesRemove(path)
      setAsking(false)
      onDone()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="icon" variant="ghost" className={corner} aria-label={t(copy.deleteNote)} title={t(copy.deleteNote)} onClick={() => setAsking(true)}>
        <Trash2Icon strokeWidth={1.75} />
      </Button>
      {asking && (
        <Dialog open onOpenChange={(open) => !open && !busy && setAsking(false)}>
          <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
            <DialogTitle className="text-base">{t(copy.deleteNote)}</DialogTitle>
            <DialogDescription>{t(copy.confirmDelete)}</DialogDescription>
            {error !== null && (
              <p role="alert" className="text-destructive text-sm" dir="auto">
                {t(errorText(error))}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                {t(copy.cancel)}
              </Button>
              <Button variant="destructive" onClick={() => void run()} disabled={busy}>
                {t(busy ? copy.deleting : copy.yes)}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

/**
 * The plain editor. The text shown is the body; the front matter (title, mail, event) is kept aside and
 * written back unchanged. Edits save ~800 ms after the last key and once more on leaving. A sync that
 * changed the file reloads it only when nothing here is waiting to be saved.
 */
function Editor({ lang, path, onSaved }: { lang: Locale; path: string; onSaved: () => void }) {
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
    (initial: boolean) => {
      notesRead(path)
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
    load(true)
    const off = onNotesChanged(() => load(false))
    return () => {
      off()
      void flush()
    }
  }, [load, flush])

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

  if (body === null)
    return error !== null ? (
      <p role="alert" className="text-destructive text-sm" dir="auto">
        {t(errorText(error))}
      </p>
    ) : (
      <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
    )

  return (
    <>
      {error !== null && (
        <p role="alert" className="text-destructive text-sm" dir="auto">
          {t(errorText(error))}
        </p>
      )}
      <textarea
        ref={area}
        value={body}
        dir="auto"
        spellCheck
        aria-label={t(copy.title)}
        placeholder={t(copy.placeholder)}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void flush()}
        className="min-h-[60dvh] w-full flex-1 resize-none bg-transparent text-base leading-7 outline-none placeholder:text-muted-foreground/60"
      />
    </>
  )
}

/** Finder-like document tiles: the title and the date. */
function Tiles({ lang, notes }: { lang: Locale; notes: NoteFile[] | null }) {
  const t = tr(lang === "ar")
  const list = useMemo(() => notes ?? [], [notes])
  if (notes === null) return <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
  if (list.length === 0) return <p className="text-muted-foreground text-sm">{t(copy.empty)}</p>
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {list.map((n) => (
        <li key={n.path}>
          <NoteTile lang={lang} note={n} />
        </li>
      ))}
    </ul>
  )
}
