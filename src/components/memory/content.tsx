"use client"

// `/memory/` — what this computer remembers. Bare: no title, no toolbar, no search. The tabs (Me, Team, Org, Claude) are
// the sidebar's level under Memory; the screen is the open tab's facts as quiet rows, and one fact (`?item=<slug>`)
// swaps the list for its text, with the pin and forget buttons in the corner and the file's path under it.
import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { PinIcon, PinOffIcon, Trash2Icon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { forget, pin } from "./actions"
import { copy } from "./config"
import MemoryLoading, { MemorySkeleton } from "./loading"
import { canForget, factBySlug, hintOf, inScope, memoryHref, scopeOf, type Scope } from "./pure"
import type { MemoryRow } from "./types"
import { useMemory } from "./use-memory"

const corner = "text-muted-foreground hover:text-foreground"

export default function Memory({ lang }: { lang: Locale }): React.JSX.Element {
  const inApp = useInMachine()
  const params = useSearchParams()
  const t = tr(lang === "ar")
  const scope = scopeOf(params.get("scope"))
  const item = params.get("item")
  const { rows, reload } = useMemory(inApp === true)

  if (inApp === null) return <MemoryLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.screen)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const list = rows ? inScope(rows, scope) : null
  const fact = list ? factBySlug(list, item) : null
  return (
    <PageShell title={t(copy.screen)} className="max-w-3xl flex-1 gap-4">
      {list === null ? (
        <MemorySkeleton />
      ) : item ? (
        fact ? (
          <Fact key={fact.id} lang={lang} scope={scope} fact={fact} onChanged={reload} />
        ) : (
          <p className="text-muted-foreground text-sm">{t(copy.factMissing)}</p>
        )
      ) : (
        <Facts lang={lang} scope={scope} list={list} />
      )}
    </PageShell>
  )
}

/** The open tab's facts: the title, and its first line under it. */
function Facts({ lang, scope, list }: { lang: Locale; scope: Scope; list: MemoryRow[] }) {
  const t = tr(lang === "ar")
  if (list.length === 0) return <p className="text-muted-foreground text-sm">{t(copy.noFacts)}</p>
  return (
    <ul className="flex flex-col">
      {list.map((r) => (
        <li key={r.id}>
          <Link
            href={memoryHref(lang, scope, r.slug)}
            className="hover:bg-muted/60 focus-visible:ring-ring/50 flex flex-col gap-0.5 rounded-xl px-3 py-2 outline-none transition-colors focus-visible:ring-[3px]"
          >
            <span className="flex items-center gap-1.5 text-base font-medium break-words" dir="auto">
              {r.pinned && <PinIcon className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.75} aria-label={t(copy.unpin)} />}
              {r.title}
            </span>
            <span className="text-muted-foreground line-clamp-1 text-sm" dir="auto">
              {hintOf(r.body)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** One fact: its text, the pin and forget buttons, and the file it was read from. */
function Fact({ lang, scope, fact, onChanged }: { lang: Locale; scope: Scope; fact: MemoryRow; onChanged: () => void }) {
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
        {canForget(fact) && <ForgetButton lang={lang} scope={scope} fact={fact} onDone={onChanged} />}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm" dir="auto">
          {t(copy.actionFailed)}
        </p>
      )}
      <h2 className="text-lg font-medium break-words" dir="auto">
        {fact.title}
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
function ForgetButton({ lang, scope, fact, onDone }: { lang: Locale; scope: Scope; fact: MemoryRow; onDone: () => void }) {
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
      router.push(memoryHref(lang, scope))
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
