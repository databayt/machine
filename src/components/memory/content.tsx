"use client"

// Settings → Memory (`/settings/?view=memory`): one memory for driving and running the company. One searchable list,
// the most important first, each card with a small tag for where it came from; one fact (`&item=<slug>`) swaps the list
// for its text, with the pin and forget buttons in the corner and the file's path under it.
import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { PinIcon, PinOffIcon, Trash2Icon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { forget, pin } from "./actions"
import { copy } from "./config"
import MemoryLoading, { MemorySkeleton } from "./loading"
import { canForget, factBySlug, hintOf, listFacts, memoryHref, sourceOf } from "./pure"
import type { MemoryRow } from "./types"
import { useMemory } from "./use-memory"

const corner = "text-muted-foreground hover:text-foreground"

export default function Memory({ lang }: { lang: Locale }): React.JSX.Element {
  const inApp = useInMachine()
  const params = useSearchParams()
  const t = tr(lang === "ar")
  const item = params.get("item")
  const { rows, reload } = useMemory(inApp === true)

  if (inApp === null) return <MemoryLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.screen)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const fact = rows ? factBySlug(rows, item) : null
  return (
    <PageShell title={t(copy.screen)} className="max-w-3xl flex-1 gap-4">
      {rows === null ? (
        <MemorySkeleton />
      ) : item ? (
        fact ? (
          <Fact key={fact.id} lang={lang} fact={fact} onChanged={reload} />
        ) : (
          <p className="text-muted-foreground text-sm">{t(copy.factMissing)}</p>
        )
      ) : (
        <Facts lang={lang} rows={rows} />
      )}
    </PageShell>
  )
}

/** The small tag that says where a fact came from. */
function SourceTag({ lang, fact }: { lang: Locale; fact: MemoryRow }) {
  const t = tr(lang === "ar")
  return <span className="text-muted-foreground border-border shrink-0 rounded-full border px-1.5 py-px text-[11px] leading-4">{t(copy.sources[sourceOf(fact)])}</span>
}

/** The one list: a search box, then every fact as a card, the most important first. */
function Facts({ lang, rows }: { lang: Locale; rows: MemoryRow[] }) {
  const t = tr(lang === "ar")
  const [query, setQuery] = useState("")
  const list = listFacts(rows, query)
  return (
    <div className="flex flex-col gap-3">
      <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t(copy.search)} aria-label={t(copy.search)} dir="auto" />
      {list.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t(rows.length === 0 ? copy.noFacts : copy.noMatch)}</p>
      ) : (
        <ul className="flex flex-col">
          {list.map((r) => (
            <li key={r.id}>
              <Link
                href={memoryHref(lang, r.slug)}
                className="hover:bg-muted/60 focus-visible:ring-ring/50 flex flex-col gap-0.5 rounded-xl px-3 py-2 outline-none transition-colors focus-visible:ring-[3px]"
              >
                <span className="flex items-center gap-1.5 text-base font-medium break-words" dir="auto">
                  {r.pinned && <PinIcon className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.75} aria-label={t(copy.unpin)} />}
                  <span className="min-w-0 flex-1">{r.title}</span>
                  <SourceTag lang={lang} fact={r} />
                </span>
                <span className="text-muted-foreground line-clamp-1 text-sm" dir="auto">
                  {hintOf(r.body)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** One fact: its text, the pin and forget buttons, and the file it was read from. */
function Fact({ lang, fact, onChanged }: { lang: Locale; fact: MemoryRow; onChanged: () => void }) {
  const t = tr(lang === "ar")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function togglePin() {
    setBusy(true)
    setError(false)
    try {
      await pin(fact.id, !fact.pinned)
      onChanged()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="flex flex-col gap-4">
      <div className="sticky top-0 z-10 -mt-2 flex items-center justify-end gap-0.5">
        <Button
          size="icon"
          variant="ghost"
          className={corner}
          disabled={busy}
          aria-pressed={fact.pinned}
          aria-label={t(fact.pinned ? copy.unpin : copy.pin)}
          title={t(fact.pinned ? copy.unpin : copy.pin)}
          onClick={() => void togglePin()}
        >
          {fact.pinned ? <PinOffIcon strokeWidth={1.75} /> : <PinIcon strokeWidth={1.75} />}
        </Button>
        {canForget(fact) && <ForgetButton lang={lang} fact={fact} onDone={onChanged} />}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm" dir="auto">
          {t(copy.actionFailed)}
        </p>
      )}
      <h2 className="flex items-center gap-2 text-lg font-medium break-words" dir="auto">
        <span className="min-w-0 flex-1">{fact.title}</span>
        <SourceTag lang={lang} fact={fact} />
      </h2>
      <p className="text-base leading-7 break-words whitespace-pre-wrap" dir="auto">
        {fact.body}
      </p>
      {fact.source && (
        <p className="text-muted-foreground text-xs break-all" dir="ltr" title={t(copy.source)}>
          {fact.source}
        </p>
      )}
    </article>
  )
}

/** The forget icon and its one confirmation, the dialog Notes uses. */
function ForgetButton({ lang, fact, onDone }: { lang: Locale; fact: MemoryRow; onDone: () => void }) {
  const t = tr(lang === "ar")
  const team = fact.scope === "team"
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function run() {
    setBusy(true)
    setError(false)
    try {
      await forget(fact.id)
      setAsking(false)
      onDone()
      router.push(memoryHref(lang))
    } catch {
      setError(true)
      setBusy(false)
    }
  }

  return (
    <>
      <Button size="icon" variant="ghost" className={corner} aria-label={t(team ? copy.retire : copy.forget)} title={t(team ? copy.retire : copy.forget)} onClick={() => setAsking(true)}>
        <Trash2Icon strokeWidth={1.75} />
      </Button>
      {asking && (
        <Dialog open onOpenChange={(open) => !open && !busy && setAsking(false)}>
          <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
            <DialogTitle className="text-base">{t(team ? copy.retire : copy.forget)}</DialogTitle>
            <DialogDescription>{t(team ? copy.confirmRetire : copy.confirmForget)}</DialogDescription>
            {error && (
              <p role="alert" className="text-destructive text-sm" dir="auto">
                {t(copy.actionFailed)}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                {t(copy.cancel)}
              </Button>
              <Button variant="destructive" onClick={() => void run()} disabled={busy}>
                {t(busy ? copy.forgetting : team ? copy.yesRetire : copy.yesForget)}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
