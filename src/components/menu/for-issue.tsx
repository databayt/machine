"use client"

// For this issue — the two or three workflows and keywords that would trigger the issue on the banner.
// One quiet section under the banner; it recomputes when the banner flips.
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import type { CatalogItem } from "../catalog/types"
import type { Department } from "../profile/types"
import type { BannerIssue } from "../tasks/issues"
import { issuePrompt } from "./banner"
import { copy, promptHref } from "./config"
import { loadCatalog } from "./data"
import type { IssueText } from "./issue-rank"
import { rankKeywords } from "./keywords-rank"
import { catalogKeywords, pickRelevant } from "./relevant"
import type { Workflow } from "./workflow-card"

export function Relevant({
  lang,
  department,
  workflows,
  subject,
  issue,
}: {
  lang: Locale
  department: Department | undefined
  /** The department's workflows, unsliced. */
  workflows: Workflow[]
  /** What the ranking reads of the issue on show. */
  subject: IssueText | null
  /** The banner's issue, when there is one: the prompt names it and its repo's blocks get a boost. */
  issue: BannerIssue | null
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

  if (!department || (picked.workflows.length === 0 && picked.keywords.length === 0)) return null

  const promptFor = (word: string) => (issue ? `${word} — ${issuePrompt(issue).replace(/^Fix /, "")}` : word)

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
              <span className="block truncate text-base font-semibold">{w.title}</span>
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
