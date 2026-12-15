"use client"

// support — one report's page: what they wrote, what the app knew, the decision, the evidence and the fix's diff.
import { useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { BoardRow, Detail } from "../reports/types"
import { openEvidence, reportDetail } from "./board-actions"
import { whyOf } from "./board-pure"
import { boardCopy } from "./config-board"
import { ErrorLine, Muted, Pill, useAction } from "./parts"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1">
      <h3 className="text-muted-foreground text-xs">{title}</h3>
      {children}
    </section>
  )
}

export function ReportDetail({ row, lang }: { row: BoardRow; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = useAction()
  const ref = row.ref
  useEffect(() => {
    if (!ref) return
    let live = true
    reportDetail(ref).then(
      (d) => live && setDetail(d),
      (e) => live && setError(String(e instanceof Error ? e.message : e)),
    )
    return () => {
      live = false
    }
  }, [ref, row.stage, row.decided])
  if (!ref) return <Muted>{t(boardCopy.noDetail)}</Muted>
  if (error && !detail) return <ErrorLine error={error} />
  if (!detail) return <Muted>{t(boardCopy.loading)}</Muted>
  const why = whyOf(row, isAr)
  const d = detail.decision
  return (
    <div className="flex min-w-0 flex-col gap-4" dir={isAr ? "rtl" : "ltr"}>
      <Section title={t(boardCopy.words)}>
        <p dir="auto" className="text-sm whitespace-pre-wrap">{detail.words}</p>
      </Section>
      {detail.meta.length > 0 && (
        <dl className="grid min-w-0 grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
          {detail.meta.map((p) => (
            <div key={p.key} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground text-xs">{t(boardCopy.meta[p.key as keyof typeof boardCopy.meta] ?? { en: p.key, ar: p.key })}</dt>
              <dd dir="auto" className="min-w-0 break-words whitespace-pre-wrap">{p.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(d || why) && (
        <Section title={t(boardCopy.decision)}>
          <p dir="auto" className="text-sm">
            {d ? `${d.verdict}${d.by ? ` · ${d.by === "auto" ? t(boardCopy.auto) : d.by}` : ""}${d.confidence !== null ? ` · ${d.confidence}/10` : ""}` : null}
          </p>
          {why ? <p dir="auto" className="text-muted-foreground text-sm">{why}</p> : null}
        </Section>
      )}
      {detail.evidence.length > 0 && (
        <Section title={t(boardCopy.evidence)}>
          <div className="flex flex-wrap items-center gap-2">
            {detail.evidence.map((e) => (
              <Pill key={e.n} variant="outline" disabled={open.busy || e.kind === "file"} onClick={() => void open.run(() => openEvidence(ref, e.n))}>
                {t(boardCopy.openFile)} <bdi dir="ltr">{e.name}</bdi>
              </Pill>
            ))}
          </div>
          <ErrorLine error={open.error} />
        </Section>
      )}
      {(detail.files.length > 0 || detail.test || row.commit) && (
        <Section title={t(boardCopy.files)}>
          <ul dir="ltr" className="text-muted-foreground text-xs">
            {detail.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
            {detail.test ? <li>{t(boardCopy.test)}: {detail.test}</li> : null}
            {row.commit ? <li>{t(boardCopy.commit)}: {row.commit}</li> : null}
          </ul>
        </Section>
      )}
      {detail.diff ? (
        <Section title={t(boardCopy.diff)}>
          <pre dir="ltr" className="bg-muted/50 max-h-96 overflow-auto rounded-lg p-3 text-xs">{detail.diff}</pre>
        </Section>
      ) : null}
    </div>
  )
}
