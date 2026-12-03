"use client"

// memory — the approve screen. `/memory/` lists the proposals; `?item=<id>` swaps in one with Accept / Reject.
// Bare: no title, toolbar or links; the sidebar is the breadcrumb. Read in the client (static export).
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr, type Copy } from "../chat/config"
import { CardGrid, NavCard } from "../shell/cards"
import { OpenInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { decide } from "./actions"
import { copy } from "./config"
import { canAct, hintOf, orderProposals, proposalById, toneOf } from "./pure"
import type { BrainProposal } from "./types"
import { useMemory } from "./use-memory"

type T = (c: Copy) => string

const tones = {
  wait: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  no: "bg-red-500/15 text-red-700 dark:text-red-400",
  none: "bg-muted text-muted-foreground",
}

function Chip({ status, t }: { status: string; t: T }) {
  const c = copy.statuses[status]
  return <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium", tones[toneOf(status)])}>{c ? t(c) : status}</span>
}

const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>

function List({ list, lang, t }: { list: BrainProposal[]; lang: Locale; t: T }) {
  if (list.length === 0) return <Muted>{t(copy.empty)}</Muted>
  return (
    <CardGrid>
      {orderProposals(list).map((p) => (
        <NavCard
          key={p.id}
          href={`/${lang}/memory/?item=${encodeURIComponent(p.id)}`}
          name={<span dir="auto">{p.title}</span>}
          hint={<span dir="auto">{hintOf(p.body)}</span>}
          state={<Chip status={p.status} t={t} />}
        />
      ))}
    </CardGrid>
  )
}

function Detail({ p, lang, t, onDone }: { p: BrainProposal; lang: Locale; t: T; onDone: () => Promise<void> }) {
  const router = useRouter()
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const type = copy.types[p.type]

  const run = async (decision: "accept" | "reject") => {
    setBusy(true)
    setError(null)
    try {
      await decide(p.id, decision, decision === "reject" ? reason : undefined)
      await onDone()
      router.push(`/${lang}/memory/`)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Chip status={p.status} t={t} />
        <span>{type ? t(type) : p.type}</span>
        <span dir="ltr">
          {t(copy.by)} {p.author}
          {p.department ? ` · ${p.department}` : ""}
        </span>
      </div>
      <h2 dir="auto" className="text-xl font-semibold">
        {p.title}
      </h2>
      <p dir="auto" className="whitespace-pre-wrap rounded-2xl bg-background p-4 text-sm leading-relaxed">
        {p.body}
      </p>
      {p.status !== "pending" && (p.decidedBy || p.reason) && (
        <p dir="auto" className="text-sm text-muted-foreground">
          {p.decidedBy ? `${t(copy.decidedBy)} ${p.decidedBy}` : ""}
          {p.reason ? ` — ${t(copy.reasonLabel)}: ${p.reason}` : ""}
        </p>
      )}
      {canAct(p) && (
        <div className="flex flex-col gap-3">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={2}
            dir="auto"
            placeholder={t(copy.reason)}
            aria-label={t(copy.reason)}
            className="w-full resize-none rounded-2xl bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" className="rounded-full" disabled={busy} onClick={() => void run("accept")}>
              {busy ? t(copy.working) : t(copy.accept)}
            </Button>
            <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={() => void run("reject")}>
              {t(copy.reject)}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" dir="auto" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export default function Memory({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const item = useSearchParams().get("item")
  const { inApp, list, failed, reload } = useMemory()

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  if (!list)
    return (
      <PageShell title={t(copy.title)}>
        <Muted>{t(failed ? copy.failed : copy.loading)}</Muted>
      </PageShell>
    )
  if (item) {
    const p = proposalById(list, item)
    return (
      <PageShell title={p?.title ?? t(copy.proposal)}>
        {p ? <Detail p={p} lang={lang} t={t} onDone={reload} /> : <Muted>{t(copy.notFound)}</Muted>}
      </PageShell>
    )
  }
  return (
    <PageShell title={t(copy.title)}>
      <List list={list} lang={lang} t={t} />
    </PageShell>
  )
}
