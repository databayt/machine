"use client"

// For this issue — what would help implement the issue on the banner. One quiet section under the banner;
// it recomputes when the banner flips. With an issue: its labels, then the scored kit (issue-kit.ts: kun's
// toolkit, attachments, links, linked issues, repo + README, workflows, keywords, blocks). With none (the
// menu's home), the two or three guessed workflows and keywords.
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
import { collectKit, type KitItem } from "./issue-kit"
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

  const promptFor = (word: string) => (issue ? `${word} — ${issuePrompt(issue).replace(/^Fix /, "")}` : word)

  const kit = useMemo(() => {
    if (!issue) return []
    const cat = catalog ?? []
    return collectKit({
      issue: { title: issue.title, labels: issue.labels, body: issue.body, repo: issue.repo, number: issue.number },
      toolkit: issue.toolkit,
      workflows,
      keywords: [...rankKeywords(cat, name).map((k) => k.word), ...catalogKeywords(cat)],
      blocks: (repos ?? []).flatMap((r) => r.blocks.map((block) => ({ repo: r.name, block }))),
    })
  }, [issue, catalog, name, repos, workflows])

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
        {kit.length > 0 && (
          <ul className="flex flex-col gap-4">
            {kit.map((item) => (
              <KitRow key={item.id} item={item} lang={lang} promptFor={promptFor} />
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

const titleCls = "text-lg font-semibold text-foreground"
const actionCls = "rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline focus-visible:underline-offset-4"

/** One kit item: its title (an action when it has one), a small kind tag, the one-line why. */
function KitRow({
  item,
  lang,
  promptFor,
}: {
  item: KitItem
  lang: Locale
  promptFor: (word: string) => string
}): React.JSX.Element {
  const t = tr(lang === "ar")
  const [copied, setCopied] = useState(false)
  const title = (lang === "ar" && item.title_ar) || item.title
  const kind = copy.toolkitKinds[item.kind]
  const focus = "outline-none focus-visible:underline focus-visible:underline-offset-4"

  const word = item.kind === "keyword" || item.kind === "block" ? (item.keyword ?? item.title) : item.kind === "formula" ? (item.formula ?? item.title) : undefined
  let head: React.JSX.Element
  if (item.kind === "workflow" && item.href) {
    head = (
      <Link href={item.href} dir="auto" className={`${titleCls} ${focus}`}>
        {title}
      </Link>
    )
  } else if (item.url) {
    const url = item.url
    head = (
      <button type="button" dir="auto" onClick={() => void openExternal(url)} className={`${titleCls} text-start ${focus}`}>
        {title}
      </button>
    )
  } else if (word) {
    head = (
      <Link href={promptHref(lang, promptFor(word))} dir="auto" className={`${titleCls} ${focus}`}>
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
    <li className="flex min-w-0 items-start gap-3">
      {item.image && item.url && (
        <img src={item.url} alt="" width={40} height={40} draggable={false} loading="lazy" className="size-10 shrink-0 rounded-md bg-muted object-cover" />
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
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
      </div>
    </li>
  )
}
