"use client"

// support — the Reports board: the whole loop on one screen. One switch pauses the judge; stage tabs with counts (New, Investigating,
// Fixing, Tonight, Shipped, Held, Rejected, Support); a row opens its detail through `?item=`. In the page the address holds the
// stage and the item; in the gear's panel (no address of its own) they are kept here. The old Open, Accepted and Fixing views
// land on New, Investigating and Fixing.
import { useState } from "react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { BoardRowView } from "./board-row"
import { PauseBar } from "./board-pause"
import { pickStage, counts, inStage, rowByKey, fixMissing, STAGES, type Stage } from "./board-pure"
import { boardCopy } from "./config-board"
import { ReportDetail } from "./detail"
import { ErrorLine, Muted, Pill, RowList } from "./parts"
import { useBoard } from "./use-board"

export interface BoardNav {
  stage: string | null
  item: string | null
  /** Writes the address (the page); without it the board keeps its own state (the panel). */
  go?: (next: { stage?: Stage; item?: string | null }) => void
}

export function ReportBoard({ lang, nav }: { lang: Locale; nav: BoardNav }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, board, error, reload } = useBoard()
  const [local, setLocal] = useState<{ stage: string | null; item: string | null }>({ stage: nav.stage, item: nav.item })
  if (!inApp) return null
  if (!board) return error ? <ErrorLine error={error} /> : <Muted>{t(boardCopy.loading)}</Muted>
  const cur = nav.go ? nav : local
  const stage = pickStage(board.rows, cur.stage)
  const go = (next: { stage?: Stage; item?: string | null }) => (nav.go ? nav.go(next) : setLocal((l) => ({ stage: next.stage ?? l.stage, item: next.item === undefined ? l.item : next.item })))
  const n = counts(board.rows)
  const open = rowByKey(board.rows, cur.item)
  const now = Date.now()

  if (cur.item) {
    return (
      <div className="flex min-w-0 flex-col gap-3" dir={isAr ? "rtl" : "ltr"}>
        <div className="flex items-center gap-2">
          <Pill variant="ghost" onClick={() => go({ item: null })}>{t(boardCopy.back)}</Pill>
          {open?.url ? (
            <a href={open.url} target="_blank" rel="noreferrer" className="text-muted-foreground text-xs underline">{t(boardCopy.openGithub)}</a>
          ) : null}
        </div>
        {open ? (
          <>
            <h2 dir="auto" className="text-base font-medium">{open.title}</h2>
            <ReportDetail row={open} lang={lang} />
          </>
        ) : (
          <Muted>{t(boardCopy.notFound)}</Muted>
        )}
      </div>
    )
  }
  const rows = inStage(board.rows, stage)
  return (
    <div className="flex min-w-0 flex-col gap-3" dir={isAr ? "rtl" : "ltr"}>
      <PauseBar board={board} t={t} onDone={() => void reload()} />
      {board.off ? <Muted>{t(boardCopy.judgeOff)}</Muted> : null}
      {!board.off && fixMissing(board) ? <Muted>{t(boardCopy.cannotFix).replace("{what}", t(boardCopy.missing[fixMissing(board) ?? "macos"]))}</Muted> : null}
      <div role="tablist" className="flex flex-wrap gap-1">
        {STAGES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={stage === s}
            onClick={() => go({ stage: s, item: null })}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors", stage === s ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/70")}
          >
            {t(boardCopy.stages[s])}
            <span dir="ltr" className={cn("text-xs tabular-nums", stage === s ? "text-background/70" : "text-muted-foreground")}>{n[s]}</span>
          </button>
        ))}
      </div>
      {board.errors.map((e) => (
        <ErrorLine key={e} error={e} />
      ))}
      {rows.length === 0 ? (
        <Muted>{t(boardCopy.empty[stage])}</Muted>
      ) : (
        <RowList>
          {rows.map((r) => (
            <BoardRowView key={r.key} r={r} lang={lang} now={now} onOpen={(key) => go({ item: key })} onDone={() => void reload()} />
          ))}
        </RowList>
      )}
    </div>
  )
}

