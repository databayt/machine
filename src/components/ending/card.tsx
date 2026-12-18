"use client"

// ending — the card under a finished run: what was done, how it was checked, what is still open and the next step. Rust
// decides whether there is one (`ending_close`) and looks up every row of proof; this only draws it.
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"

import { openExternal } from "../brainstorm/actions"
import { endingClose } from "./actions"
import { copy, shortLink } from "./config"
import { FileForm } from "./file-form"
import { FilesRow } from "./files-row"
import type { Ending, Proof } from "./types"

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-xs font-medium text-muted-foreground">{name}</h4>
      {children}
    </section>
  )
}

/** An address that opens in the browser. */
export function Address({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <button type="button" dir="auto" className="text-start underline underline-offset-4" onClick={() => void openExternal(url)}>
      {children}
    </button>
  )
}

export function EndingCard({ job, isAr, onNext }: { job: string; isAr: boolean; onNext?: (text: string) => void }) {
  const [ending, setEnding] = useState<Ending | null>(null)
  /** The open item being filed. */
  const [filing, setFiling] = useState<number | null>(null)
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)

  useEffect(() => {
    let live = true
    void endingClose(job).then((e) => live && setEnding(e))
    return () => {
      live = false
    }
  }, [job])
  if (!ending) return null

  const checks = ending.proof.filter((p) => p.kind === "check")
  const done = ending.proof.filter((p) => p.kind !== "check")
  const row = (p: Proof) => {
    if (p.kind === "files") return <FilesRow job={job} proof={p} ending={ending} isAr={isAr} />
    if (p.kind === "link") return <Address url={p.text}>{shortLink(p.text)}</Address>
    return (
      <>
        <bdi>{p.text}</bdi>{" "}
        <span className="text-muted-foreground">
          <bdi>
            {p.repo} {p.sha}
          </bdi>
          {!p.ok && ` · ${t(copy.notPushed)}`}
        </span>
      </>
    )
  }

  return (
    <section aria-label={t(copy.ending)} className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4 text-sm">
      {done.length > 0 && (
        <Part name={t(copy.done)}>
          <ul className="flex flex-col gap-1">
            {done.map((p) => (
              <li key={`${p.kind}${p.sha ?? p.text}`}>{row(p)}</li>
            ))}
          </ul>
        </Part>
      )}
      {checks.length > 0 && (
        <Part name={t(copy.proof)}>
          <ul className="flex flex-col gap-1">
            {checks.map((p) => (
              <li key={p.text}>
                <bdi>{p.text}</bdi> <span className={p.ok ? "text-muted-foreground" : "text-destructive"}>{t(p.ok ? copy.passed : copy.failed)}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {ending.open.length > 0 && (
        <Part name={t(copy.open)}>
          <ul className="flex flex-col gap-2">
            {ending.open.map((o, i) => (
              <li key={o.text} className="flex flex-col gap-2">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span dir="auto">{isAr && o.from === "run" ? o.text.replace(/ fails$/, ` ${copy.failed.ar}`) : o.text}</span>
                  {ending.can_file && filing !== i && (
                    <button type="button" aria-label={`${t(copy.file)}: ${o.text}`} className="text-muted-foreground transition-colors hover:text-foreground" onClick={() => setFiling(i)}>
                      {t(copy.file)}
                    </button>
                  )}
                </span>
                {filing === i && <FileForm job={job} index={i} isAr={isAr} onClose={() => setFiling(null)} />}
              </li>
            ))}
          </ul>
        </Part>
      )}
      {ending.next && (
        <Part name={t(copy.next)}>
          <p dir="auto">{ending.next}</p>
          {onNext && (
            <Button type="button" size="sm" variant="outline" className="mt-1 w-fit rounded-full" onClick={() => onNext(ending.next!)}>
              {t(copy.useNext)}
            </Button>
          )}
        </Part>
      )}
    </section>
  )
}
