"use client"

import Link from "next/link"

import type { Locale } from "@/components/local/config"

import { actionLabel } from "../readiness/stage"
import { wizard, pick } from "../readiness/config"
import { Mark, quiet, word } from "../readiness/parts"
import { useReadiness } from "../readiness/use-readiness"
import { stageCounts } from "../shell/nav"
import { Section } from "../shell/page"

/** The two stages that are about you, not the machine. */
const OWN = ["identity", "accounts"]

/** Who you are and where you are signed in: the identity and accounts readiness steps, one line each. */
export function AccountsSection({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const r = useReadiness(isAr)
  const steps = r.steps.filter((s) => OWN.includes(s.stage) && !r.removed.includes(s.id))
  if (!r.view || steps.length === 0) return null
  const counts = stageCounts(steps)
  const done = OWN.reduce((n, id) => n + (counts[id]?.done ?? 0), 0)
  const total = OWN.reduce((n, id) => n + (counts[id]?.total ?? 0), 0)
  return (
    <Section
      title={t(wizard.accounts)}
      action={
        <span className="text-sm text-muted-foreground tabular-nums" dir="ltr">
          {done}/{total}
        </span>
      }
    >
      <ul className="divide-y divide-border rounded-2xl bg-background px-4">
        {steps.map((s) => {
          const label = actionLabel(s, false, isAr)
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Link
                href={`/${lang}/setup/?stage=${encodeURIComponent(s.stage)}&step=${encodeURIComponent(s.id)}`}
                className="flex min-w-0 items-center gap-2 no-underline"
              >
                <Mark status={s.status} />
                <span className="truncate font-medium">{pick(s.title, isAr, s.id)}</span>
                <span className="truncate text-muted-foreground">{word(s.status, isAr)}</span>
              </Link>
              {label && (
                <button className={quiet} disabled={r.busy} onClick={() => r.act(s)}>
                  {label}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
