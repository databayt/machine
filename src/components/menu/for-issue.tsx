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
import { openExternal } from "../web/actions"
import { issuePrompt } from "./banner"
import { copy, promptHref } from "./config"
import { loadCatalog } from "./data"
import type { IssueText } from "./issue-rank"
import { rankKeywords } from "./keywords-rank"
import type { ToolkitItem } from "./toolkit"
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

  const toolkit = issue?.toolkit ?? []
  const promptFor = (word: string) => (issue ? `${word} — ${issuePrompt(issue).replace(/^Fix /, "")}` : word)

  // kun's own picks for this issue replace the guessed ones; with none, the guess stands.
  if (department && toolkit.length > 0)
    return (
      <section aria-label={t(copy.forIssue)} className="flex min-w-0 flex-col gap-3">
        <h2 className="text-sm text-muted-foreground">{t(copy.forIssue)}</h2>
        <ul className="flex flex-col gap-4">
          {toolkit.map((item) => (
            <ToolkitRow key={item.id} item={item} lang={lang} promptFor={promptFor} />
          ))}
        </ul>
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

const titleCls = "text-lg font-semibold text-foreground"
const actionCls = "rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline focus-visible:underline-offset-4"

/** One toolkit item: its title (an action when it has one), a small kind tag, the one-line why. */
function ToolkitRow({
  item,
  lang,
  promptFor,
}: {
  item: ToolkitItem
  lang: Locale
  promptFor: (word: string) => string
}): React.JSX.Element {
  const t = tr(lang === "ar")
  const [copied, setCopied] = useState(false)
  const title = (lang === "ar" && item.title_ar) || item.title
  const kind = copy.toolkitKinds[item.kind]

  let head: React.JSX.Element
  if (item.url && (item.kind === "repo" || item.kind === "talk" || item.kind === "doc" || item.kind === "workflow")) {
    const url = item.url
    head = (
      <button type="button" dir="auto" onClick={() => void openExternal(url)} className={`${titleCls} text-start outline-none focus-visible:underline focus-visible:underline-offset-4`}>
        {title}
      </button>
    )
  } else if (item.kind === "keyword" || item.kind === "formula") {
    const word = (item.kind === "keyword" ? item.keyword : item.formula) ?? item.title
    head = (
      <Link href={promptHref(lang, promptFor(word))} dir="auto" className={`${titleCls} outline-none focus-visible:underline focus-visible:underline-offset-4`}>
        {title}
      </Link>
    )
  } else {
    head = (
      <span dir="auto" className={titleCls}>
        {title}
      </span>
    )
  }

  const prompt = item.kind === "prompt" ? item.prompt : undefined
  return (
    <li className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        {head}
        {kind && <span className="text-xs text-muted-foreground/70">{t(kind)}</span>}
        {prompt && (
          <>
            <button
              type="button"
              className={actionCls}
              onClick={() => {
                void navigator.clipboard?.writeText(prompt).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                })
              }}
            >
              {t(copied ? copy.copiedPrompt : copy.copyPrompt)}
            </button>
            <Link href={promptHref(lang, prompt)} className={actionCls}>
              {t(copy.sendToChat)}
            </Link>
          </>
        )}
      </div>
      {item.why && (
        <p dir="auto" className="text-sm text-muted-foreground">
          {item.why}
        </p>
      )}
    </li>
  )
}
