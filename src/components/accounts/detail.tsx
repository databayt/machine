"use client"

// accounts — one service: who it is for, then its plan as a checklist with the person's own steps marked, and one button
// that hands the whole thing to the agent. The agent stops at every marked step and says what waits.
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import { ErrorLine, Muted } from "@/components/atom/state"
import { SkeletonText } from "@/components/atom/loading"
import { StatusDot } from "@/components/atom/status"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { Card, Pill, useAction, type T } from "../support/parts"
import { accountsPlan, accountsSetupWithAgent } from "./actions"
import { copy } from "./config"
import { itemHref, pickTarget, stateOf, targetLabel, targetsOf, toneOf } from "./pure"
import type { BrandRef, PlanView, RecipeRow, StatusView } from "./types"

export function AccountDetail({
  recipe,
  asked,
  brands,
  status,
  lang,
  onChange,
}: {
  recipe: RecipeRow
  asked: string | null
  brands: BrandRef[]
  status: StatusView
  lang: Locale
  onChange: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const options = targetsOf(recipe.owners, brands)
  const target = pickTarget(asked, options)
  const state = stateOf(recipe.id, status.rows, status.unrecorded)
  const word = state ? copy[state as keyof typeof copy] : null
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex min-w-0 items-center gap-2">
        <StatusDot tone={state ? toneOf(state) : "gray"} />
        <span className="truncate font-medium">{recipe.title}</span>
        {word && "en" in word && <span className="text-muted-foreground shrink-0 text-xs">{t(word)}</span>}
      </div>
      {options.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-xs">{t(copy.forWhom)}</span>
          {options.map((o) => (
            <Link
              key={o}
              href={itemHref(lang, recipe.id, o)}
              replace
              className={cn("rounded-full px-3 py-1 text-xs no-underline", o === target ? "bg-foreground text-background" : "bg-muted hover:bg-muted/70")}
            >
              {targetLabel(o, brands, isAr)}
            </Link>
          ))}
        </div>
      )}
      {target ? <Plan key={`${recipe.id}/${target}`} id={recipe.id} target={target} t={t} onChange={onChange} /> : <Muted>{t(copy.noPlan)}</Muted>}
    </div>
  )
}

function Plan({ id, target, t, onChange }: { id: string; target: string; t: T; onChange: () => void }) {
  const [plan, setPlan] = useState<PlanView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    accountsPlan(id, target).then(setPlan, (e: unknown) => setError(String(e instanceof Error ? e.message : e)))
  }, [id, target])
  useEffect(load, [load])

  const run = useAction()
  const [said, setSaid] = useState("")
  const [stopped, setStopped] = useState(false)
  const start = async () => {
    setSaid("")
    setStopped(false)
    await run.run(() =>
      accountsSetupWithAgent(id, target, (e) => {
        if (e.kind === "text") setSaid((s) => s + e.text)
        else if (e.kind === "error") setSaid((s) => `${s}\n${e.message}`)
      }),
    )
    setStopped(true)
    load()
    onChange()
  }

  if (error) return <ErrorLine error={error} />
  if (!plan) return <SkeletonText lines={8} />
  return (
    <>
      {plan.warnings.map((w) => (
        <Muted key={w} className="text-xs">
          <span dir="auto">{w}</span>
        </Muted>
      ))}
      <Card>
        <ol className="flex flex-col gap-4">
          {plan.sections.map((s, i) => (
            <li key={`${i}:${s.title}`} className="flex flex-col gap-1">
              <span dir="auto" className={cn("text-sm font-medium", s.gate && "text-amber-600 dark:text-amber-400")}>
                {s.title}
              </span>
              {s.items.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {s.items.map((it, j) => (
                    <li key={`${j}:${it.text}`} dir="auto" className={cn("text-muted-foreground flex items-start gap-2 text-sm break-words", it.gate && "text-foreground")}>
                      {it.gate && (
                        <span className="mt-0.5 shrink-0 rounded-full bg-amber-500/15 px-2 text-xs text-amber-700 dark:text-amber-300">
                          {t(it.gate === "owner" ? copy.owner : copy.you)}
                        </span>
                      )}
                      <span className="min-w-0">{it.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Pill variant="default" disabled={run.busy} onClick={() => void start()}>
          {t(copy.setUp)}
        </Pill>
        {run.busy && <Muted className="text-xs">{t(copy.working)}</Muted>}
      </div>
      <ErrorLine error={run.error} />
      {said.trim() !== "" && (
        <pre dir="auto" className="bg-muted/40 max-h-96 overflow-auto rounded-lg p-3 text-start font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
          {said.trim()}
        </pre>
      )}
      {stopped && !run.busy && !run.error && <Muted className="text-xs">{t(copy.agentDone)}</Muted>}
    </>
  )
}
