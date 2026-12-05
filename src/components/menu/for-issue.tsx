"use client"

// For this issue — how to take the issue on the banner. One section under the banner; it recomputes when the
// banner flips. With an issue: its labels, then four cards (take-cards.ts: the route, the repositories, the
// skills and agents, the context, the steps, a brainstorm — the best four). With none (the menu's home), the
// two or three guessed workflows and keywords.
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import type { CatalogItem } from "../catalog/types"
import type { Department } from "../profile/types"
import type { BannerIssue } from "../tasks/issues"
import { openExternal } from "../web/actions"
import { issuePrompt } from "./banner"
import { copy, promptHref } from "./config"
import { loadCatalog } from "./data"
import type { IssueText } from "./issue-rank"
import { rankKeywords } from "./keywords-rank"
import type { KitItem } from "./issue-kit"
import type { KunLine } from "./issue-line"
import type { Plan, PlanRoute } from "./plan-pure"
import { catalogKeywords, pickRelevant } from "./relevant"
import { takeCards, type Card } from "./take-cards"
import type { Workflow } from "./workflow-card"

export function Relevant({
  lang,
  department,
  workflows,
  subject,
  issue,
  plan,
  kun,
  fallbackRoute,
}: {
  lang: Locale
  department: Department | undefined
  /** The department's workflows, unsliced. */
  workflows: Workflow[]
  /** What the ranking reads of the issue on show. */
  subject: IssueText | null
  /** The banner's issue, when there is one: the prompt names it and its repo's blocks get a boost. */
  issue: BannerIssue | null
  /** kun's plan for the issue on show (null while it loads, or when kun has none). */
  plan?: Plan | null
  /** The issue's `<!-- kun: … -->` line. */
  kun?: KunLine
  /** The department's default route, used when kun has no plan for the issue. */
  fallbackRoute?: PlanRoute | null
}): React.JSX.Element | null {
  const t = tr(lang === "ar")
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  useEffect(() => {
    let live = true
    void loadCatalog().then((c) => live && setCatalog(c))
    return () => {
      live = false
    }
  }, [])

  const name = department?.name ?? ""
  const repos = department?.repos
  const picked = useMemo(() => {
    const cat = catalog ?? []
    const keywords = [...rankKeywords(cat, name).map((k) => k.word), ...catalogKeywords(cat)]
    const blocks = (repos ?? []).flatMap((r) => r.blocks.map((block) => ({ repo: r.name, block })))
    return pickRelevant({
      issue: subject ? { ...subject, repo: issue?.repo } : null,
      workflows,
      keywords,
      blocks,
    })
  }, [catalog, name, repos, workflows, subject, issue?.repo])

  const promptFor = (word: string) => (issue ? `${word} — ${issuePrompt(issue).replace(/^Fix /, "")}` : word)

  const cards = useMemo(() => {
    if (!issue) return []
    const cat = catalog ?? []
    return takeCards({
      issue: { title: issue.title, labels: issue.labels, body: issue.body, repo: issue.repo, number: issue.number },
      plan: plan ?? null,
      kun: kun ?? { task: null, formula: null, repos: [], items: [], weight: null, due: null },
      toolkit: issue.toolkit,
      workflows,
      keywords: [...rankKeywords(cat, name).map((k) => k.word), ...catalogKeywords(cat)],
      blocks: (repos ?? []).flatMap((r) => r.blocks.map((block) => ({ repo: r.name, block }))),
      fallbackRoute,
    })
  }, [issue, plan, kun, catalog, name, repos, workflows, fallbackRoute])

  if (issue)
    return (
      <section aria-label={t(copy.forIssue)} className="flex min-w-0 flex-col gap-3">
        <h2 className="text-sm text-muted-foreground">{t(copy.forIssue)}</h2>
        {issue.labels.length > 0 && (
          <ul aria-label={t(copy.labels)} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {issue.labels.map((l, i) => (
              <li key={l} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className="opacity-40">·</span>}
                <span dir="auto">{l}</span>
              </li>
            ))}
          </ul>
        )}
        {cards.length > 0 && (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => (
              <li key={card.kind} className="flex h-36 min-w-0 flex-col gap-2 overflow-hidden rounded-2xl bg-background p-4">
                <CardBody card={card} lang={lang} issue={issue} promptFor={promptFor} />
              </li>
            ))}
          </ul>
        )}
      </section>
    )

  if (!department || (picked.workflows.length === 0 && picked.keywords.length === 0)) return null

  return (
    <section aria-label={t(copy.forIssue)} className="flex min-w-0 flex-col gap-3">
      <h2 className="text-sm text-muted-foreground">{t(copy.forIssue)}</h2>
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {picked.workflows.map((w) => (
          <li key={w.key} className="min-w-0 max-w-full">
            <Link
              href={w.href}
              dir="auto"
              className="block max-w-72 rounded-2xl bg-background px-4 py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block truncate text-lg font-semibold">{w.title}</span>
              <span className="block truncate text-sm text-muted-foreground">{w.description}</span>
            </Link>
          </li>
        ))}
        {picked.keywords.map((k) => (
          <li key={`${k.kind}:${k.repo ?? ""}:${k.word}`}>
            <Link
              href={promptHref(lang, promptFor(k.word))}
              title={k.repo ? `${k.repo} · ${k.word}` : undefined}
              dir="auto"
              className="inline-flex h-10 items-center rounded-sm text-lg font-semibold text-foreground outline-none focus-visible:underline focus-visible:underline-offset-4"
            >
              {k.word}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

const focus = "outline-none focus-visible:underline focus-visible:underline-offset-4"
const lineCls = `block min-w-0 truncate text-start text-sm font-medium text-foreground ${focus}`
const chipCls = `max-w-full truncate rounded-md bg-muted px-2 py-0.5 text-start text-xs text-foreground ${focus}`
const mutedCls = "truncate text-xs text-muted-foreground"

const titles: Record<Card["kind"], { en: string; ar: string }> = {
  route: copy.cardRoute,
  repos: copy.cardRepos,
  skills: copy.cardSkills,
  context: copy.cardContext,
  steps: copy.cardSteps,
  brainstorm: copy.cardBrainstorm,
}

/** One card: a small muted title, then 2-3 truncated lines or a wrap of chips. Every line acts. */
function CardBody({
  card,
  lang,
  issue,
  promptFor,
}: {
  card: Card
  lang: Locale
  issue: BannerIssue
  promptFor: (word: string) => string
}): React.JSX.Element {
  const t = tr(lang === "ar")
  const head = <h3 className="shrink-0 text-xs text-muted-foreground">{t(titles[card.kind])}</h3>
  switch (card.kind) {
    case "route": {
      const name = (lang === "ar" && card.label.ar) || card.label.en
      return (
        <>
          {head}
          <Link href={promptHref(lang, issuePrompt(issue))} dir="auto" className={`${lineCls} text-lg font-semibold`}>
            {name ? `${t(copy.startRouted)} · ${name}` : t(copy.startRouted)}
          </Link>
          {card.meta && <p dir="auto" className={mutedCls}>{card.meta}</p>}
          {(card.agent || card.mode) && (
            <p dir="auto" className={mutedCls}>
              {[card.agent, card.mode].filter(Boolean).join(" · ")}
            </p>
          )}
        </>
      )
    }
    case "repos":
      return (
        <>
          {head}
          <ul className="flex min-w-0 flex-col gap-1 overflow-hidden">
            {card.repos.slice(0, 3).map((r) => (
              <li key={r.repo} className="flex min-w-0 items-baseline gap-2">
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => void openExternal(`https://github.com/databayt/${r.repo}`)}
                  className={`shrink-0 text-sm font-medium text-foreground ${focus}`}
                >
                  {r.repo}
                </button>
                {r.blocks.map((b) => (
                  <Link key={b} href={promptHref(lang, promptFor(b))} dir="auto" className={`${mutedCls} ${focus}`}>
                    {b}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </>
      )
    case "skills":
      return (
        <>
          {head}
          <ul className="flex min-w-0 flex-wrap content-start gap-1.5 overflow-hidden">
            {card.chips.map((c) => (
              <li key={c} className="min-w-0 max-w-full">
                <Link href={promptHref(lang, promptFor(c))} dir="auto" className={`block ${chipCls}`}>
                  {c}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )
    case "context":
      return (
        <>
          {head}
          <ul className="flex min-w-0 flex-col gap-1 overflow-hidden">
            {card.items.map((item) => (
              <ContextLine key={item.id} item={item} lang={lang} promptFor={promptFor} />
            ))}
          </ul>
        </>
      )
    case "steps":
      return (
        <>
          {head}
          <ul className="flex min-w-0 flex-col gap-1 overflow-hidden">
            {card.steps.map((s, i) => (
              <li key={i} dir="auto" className="line-clamp-1 text-start text-sm text-foreground">
                {s}
              </li>
            ))}
          </ul>
        </>
      )
    case "brainstorm":
      return (
        <>
          {head}
          <Link href={promptHref(lang, card.prompt)} dir="auto" className={`${lineCls} text-lg font-semibold`}>
            {t(copy.startRouted)}
          </Link>
          <p dir="auto" className="line-clamp-2 text-start text-xs text-muted-foreground">
            {card.prompt}
          </p>
        </>
      )
  }
}

/** One context line, acting the way a kit row did: a link opens, a word or a ready prompt fills the chat. */
function ContextLine({
  item,
  lang,
  promptFor,
}: {
  item: KitItem
  lang: Locale
  promptFor: (word: string) => string
}): React.JSX.Element {
  const title = (lang === "ar" && item.title_ar) || item.title
  const word = item.kind === "keyword" || item.kind === "block" ? (item.keyword ?? item.title) : item.kind === "formula" ? (item.formula ?? item.title) : undefined
  let line: React.JSX.Element
  if (item.kind === "workflow" && item.href) {
    line = (
      <Link href={item.href} dir="auto" className={lineCls}>
        {title}
      </Link>
    )
  } else if (item.url) {
    const url = item.url
    line = (
      <button type="button" dir="auto" onClick={() => void openExternal(url)} className={lineCls}>
        {title}
      </button>
    )
  } else if (item.kind === "prompt" && item.prompt) {
    line = (
      <Link href={promptHref(lang, item.prompt)} dir="auto" className={lineCls}>
        {title}
      </Link>
    )
  } else if (word) {
    line = (
      <Link href={promptHref(lang, promptFor(word))} dir="auto" className={lineCls}>
        {title}
      </Link>
    )
  } else {
    line = (
      <span dir="auto" className={lineCls}>
        {title}
      </span>
    )
  }
  return <li className="min-w-0">{line}</li>
}
