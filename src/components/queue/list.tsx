"use client"

// queue — column two: the header (count, brand filter, refresh), one quiet line per stopped brand, and the rows
// grouped Waiting, Held, Sent. The row is the mail list's.
import { PanelLeft, RefreshCwIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { folderPill, glass, LIST_HEAD, LIST_TOP, ROW } from "../messages/styles"
import { whenShort } from "../messages/words"
import type { EmailQueue, EmailQueueRow } from "../sales/email-queue-types"
import { brandNames, copy } from "./config"
import { QueueRowsSkeleton } from "./loading"
import { brandNotes, type BrandFilter, filterRows, groupRows, preview } from "./pure"

const FILTERS: BrandFilter[] = ["all", "hogwarts", "databayt"]

export const brandName = (brand: string, isAr: boolean) => (brandNames[brand] ? tr(isAr)(brandNames[brand]) : brand)

function Row({ row, lang, on, onOpen }: { row: EmailQueueRow; lang: Locale; on: boolean; onOpen: (id: string) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const muted = on ? "text-white/80" : "text-muted-foreground"
  const chip = cn("rounded-full px-1.5 text-[11px] leading-5", on ? "bg-white/20" : "bg-muted text-muted-foreground")
  const states = [
    row.kind === "followup" && copy.followup,
    row.status === "held" && copy.heldState,
    row.edited && copy.edited,
    row.status === "bounced" && copy.bounced,
    row.status === "failed" && copy.failed,
  ].filter((s) => !!s)
  return (
    <li className={ROW.item}>
      <button type="button" aria-current={on ? "true" : undefined} onClick={() => onOpen(row.id)} className={cn(ROW.button, "text-start transition-colors", on ? "bg-blue-500 text-white dark:bg-blue-600" : "hover:bg-muted/60")}>
        <span aria-hidden className={cn(ROW.dot, "bg-transparent")} />
        <span className={ROW.col}>
          <span className={cn(ROW.line, "gap-2")}>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold" dir="auto">
              <bdi>{row.name || row.to}</bdi>
            </span>
            {row.sentAt && <span className={cn("shrink-0 text-xs", muted)}>{whenShort(row.sentAt, Date.now(), lang)}</span>}
          </span>
          <span className={cn(ROW.line, "text-sm")}>
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {row.subject}
            </span>
          </span>
          <span className={cn("line-clamp-2 text-sm", muted)} dir="auto">
            {preview(row.body)}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            <span className={chip}>{brandName(row.brand, isAr)}</span>
            {states.map((s) => (
              <span key={s.en} className={chip}>
                {t(s)}
              </span>
            ))}
          </span>
        </span>
      </button>
    </li>
  )
}

export function QueueList({
  lang,
  queue,
  error,
  busy,
  filter,
  selected,
  onFilter,
  onOpen,
  onReload,
  onToggleBoxes,
}: {
  lang: Locale
  queue: EmailQueue | null
  error: string | null
  busy: boolean
  filter: BrandFilter
  selected: string | null
  onFilter: (f: BrandFilter) => void
  onOpen: (id: string) => void
  onReload: () => void
  onToggleBoxes: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const shown = queue && !queue.away ? queue : null
  const groups = groupRows(filterRows(shown?.rows ?? [], filter))
  return (
    <>
      <header className={cn(LIST_HEAD, glass)}>
        <div className={LIST_TOP}>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.mailboxes)} title={t(copy.mailboxes)} onClick={onToggleBoxes}>
            <PanelLeft className="rtl:-scale-x-100" />
          </Button>
          <div className="min-w-0 flex-1 px-1 pt-1.5">
            <h1 className="truncate text-base leading-tight font-bold">{t(copy.title)}</h1>
            {shown && <p className="text-muted-foreground truncate text-xs">{t(copy.sentToday).replace("{n}", String(shown.sentToday)).replace("{cap}", String(shown.cap))}</p>}
          </div>
          <Button type="button" size="icon-sm" variant="ghost" disabled={busy} aria-label={t(copy.refresh)} title={t(copy.refresh)} onClick={onReload}>
            <RefreshCwIcon strokeWidth={1.75} className={cn(busy && "animate-spin")} />
          </Button>
        </div>
        <div role="group" aria-label={t(copy.brand)} className="-mx-1 flex items-center">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} className={folderPill(filter === f)} onClick={() => onFilter(f)}>
              {f === "all" ? t(copy.all) : brandName(f, isAr)}
            </button>
          ))}
        </div>
      </header>
      {brandNotes(shown?.brands ?? [], filter).map((b) => (
        <p key={b.brand} className="text-muted-foreground border-border/50 border-b px-4 py-1.5 text-xs" dir="auto">
          {brandName(b.brand, isAr)}: {b.on === false && t(copy.off)}
          {b.on === false && b.why && " · "}
          <bdi>{b.why}</bdi>
          {b.needsPerson && ` · ${t(copy.needsPerson)}`}
        </p>
      ))}
      {error && (
        <p role="alert" className="text-destructive px-4 py-2 text-sm break-words" dir="auto">
          {error}
        </p>
      )}
      {!queue && !error ? (
        <QueueRowsSkeleton />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {queue?.away && <p className="text-muted-foreground px-4 py-6 text-center text-sm">{t(copy.away)}</p>}
          {shown && groups.length === 0 && <p className="text-muted-foreground px-4 py-6 text-center text-sm">{t(copy.empty)}</p>}
          {groups.map((g) => (
            <section key={g.id} aria-label={t(copy[g.id])}>
              <h2 className="text-muted-foreground px-5 pt-3 pb-1 text-xs font-semibold">
                {t(copy[g.id])} · {g.rows.length}
              </h2>
              <ul className={ROW.list}>
                {g.rows.map((r) => (
                  <Row key={r.id} row={r} lang={lang} on={r.id === selected} onOpen={onOpen} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
