"use client"

// signin — the "Sign in everything" card (Settings → Accounts and Settings → Agents): one button, a row per account that
// was signed out, and the one page that needs the person, drawn in place.
import Link from "next/link"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { Dot } from "../menu/ui"
import { PageBox } from "../setup/page-box"
import { button, quiet } from "../setup/parts"
import { itemHref } from "../accounts/pure"
import { allCopy as c } from "./config"
import type { Job } from "./all-pure"
import { setupHref } from "./pure"
import { useSigninAll, type Phase } from "./use-signin-all"

const DOT: Record<Phase, "ring" | "orange" | "green" | "red"> = { waiting: "ring", working: "orange", done: "green", left: "red" }

/** Where the person finishes a job Kun could not. */
function whereTo(job: Job, lang: string): string {
  if (job.kind === "seat") return `/${lang}/brainstorm/?item=${encodeURIComponent(job.seat)}`
  if (job.kind === "account") return itemHref(lang, job.recipe, job.target)
  return setupHref(lang, { stepId: job.step, stage: job.kind === "hand" ? job.stage : "agents" })
}

export function SigninAll({ lang, onDone }: { lang: Locale; onDone?: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { rows, running, error, page, start, skip, stop } = useSigninAll(isAr, onDone)
  const left = rows?.filter((r) => r.phase === "left").length ?? 0
  const summary = running ? (rows ? "" : t(c.checking)) : rows ? (left ? t(c.left).replace("{n}", String(left)) : t(c.allDone)) : t(c.hint)
  return (
    <section aria-label={t(c.button)} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-background p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={running} onClick={() => void start()}>
          {t(running ? c.working : c.button)}
        </button>
        {running && (
          <button type="button" className={quiet} onClick={stop}>
            {t(c.stop)}
          </button>
        )}
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {summary}
        </span>
      </div>
      {error && (
        <p className="text-sm text-destructive" dir="auto">
          {error}
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((r) => (
            <li key={r.job.key} className="flex min-w-0 flex-col gap-3 py-2">
              <div className="flex min-w-0 items-center gap-3 text-sm">
                <Dot kind={DOT[r.phase]} />
                <span className="shrink-0 font-medium" dir="auto">
                  {t(r.job.name)}
                </span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground" dir="auto" title={r.line}>
                  {r.line || t(c[r.phase])}
                </span>
                {r.phase === "left" && (
                  <Link href={whereTo(r.job, lang)} className="shrink-0 font-medium text-primary">
                    {t(c.open)}
                  </Link>
                )}
              </div>
              {r.phase === "working" && page && (
                <div className="flex flex-col gap-2">
                  <PageBox lang={lang} task={page.id} state={page.status.state} line={page.status.detail} />
                  <div>
                    <button type="button" className={quiet} onClick={skip}>
                      {t(c.skip)}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
