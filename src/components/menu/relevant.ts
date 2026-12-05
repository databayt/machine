// relevant — the few workflows and keywords that fit the issue on the banner. Pure.
//
// One small section replaces the card row and the tag cloud: for the issue on show, only the two or three
// workflows and keywords that would actually trigger it. Scored with issue-rank's weights; an item that
// shares no word with the issue is left out, and with nothing matching the head of the old order is shown.
import type { CatalogItem } from "../catalog/types.ts"
import { issueWeights, relevance, words, type IssueText } from "./issue-rank.ts"
import type { Workflow } from "./workflow-card.tsx"

/** The issue as the picker reads it: its text, plus where it lives (a block of that repo gets a boost). */
export interface RelevantIssue extends IssueText {
  repo?: string
}

export interface PickedKeyword {
  word: string
  kind: "keyword" | "block"
  repo?: string
}

export interface Pick {
  workflows: Workflow[]
  keywords: PickedKeyword[]
}

/** A block of the issue's own repo. */
export const REPO_BOOST = 2
/** A keyword's synonyms count for less than the word itself. */
export const ALIAS_FACTOR = 0.5

/**
 * What an issue says when it means a keyword: the engine's words rarely appear in an issue's text
 * (nobody writes "responsive"; they write "broken on mobile"), so each carries the words that call it.
 */
export const ALIASES: Record<string, string> = {
  lang: "arabic english rtl ltr locale translation translate i18n language bilingual dictionary",
  responsive: "mobile phone tablet viewport layout overflow breakpoint screen narrow",
  report: "bug broken reported crash regression wrong error",
  deploy: "production prod release live cloudflare worker vercel publish",
  qa: "test tests verify regression signoff quality",
  debug: "error exception crash failing failure stack trace console bug",
  see: "screenshot visual ui look layout appearance",
  flow: "journey steps click wizard path onboarding checkout",
  fast: "slow performance speed latency loading lcp",
  guard: "security auth permission tenant leak access role",
  design: "style spacing color typography figma look",
  check: "typecheck build lint green gate",
  ship: "release deploy merge push",
  watch: "verify production live smoke",
}

/** Every keyword of every catalog item, deduped, in catalog order. */
export function catalogKeywords(catalog: CatalogItem[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of catalog)
    for (const k of item.keywords) {
      const word = k.trim()
      const key = word.toLowerCase()
      if (word && !seen.has(key)) {
        seen.add(key)
        out.push(word)
      }
    }
  return out
}

/** Best first; at most `max`; a trailing item under half of the best score is dropped. */
export function top<T>(scored: { item: T; score: number; i: number }[], max: number): T[] {
  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.i - b.i)
  if (hits.length === 0) return []
  const best = hits[0].score
  const out = hits.slice(0, max)
  while (out.length > 2 && out[out.length - 1].score < best / 2) out.pop()
  return out.map((s) => s.item)
}

export function pickRelevant({
  issue,
  workflows,
  keywords,
  blocks = [],
  max = 3,
}: {
  issue: RelevantIssue | null | undefined
  workflows: Workflow[]
  /** Department keywords first (they win ties), then the rest of the catalog's. */
  keywords: string[]
  blocks?: { repo: string; block: string }[]
  max?: number
}): Pick {
  const fallback = (): Pick => ({
    workflows: workflows.slice(0, 2),
    keywords: dedupe(keywords).slice(0, 3).map((word) => ({ word, kind: "keyword" as const })),
  })
  if (!issue) return fallback()
  const weights = issueWeights(issue)
  if (weights.size === 0) return fallback()

  const wf = top(
    workflows.map((item, i) => ({ item, i, score: relevance(weights, `${item.title} ${item.description}`) })),
    max,
  )

  const labelWords = new Set(words(issue.labels.join(" ")))
  const pool: { item: PickedKeyword; score: number; i: number }[] = []
  dedupe(keywords).forEach((word, i) => {
    let score = relevance(weights, word) + ALIAS_FACTOR * relevance(weights, ALIASES[word.toLowerCase()] ?? "")
    if (score > 0 && labelWords.has(word.toLowerCase())) score += 1
    pool.push({ item: { word, kind: "keyword" }, score, i })
  })
  const taken = new Set(keywords.map((k) => k.toLowerCase()))
  blocks.forEach((b, j) => {
    if (taken.has(b.block.toLowerCase())) return
    let score = relevance(weights, `${b.block} ${b.repo}`)
    if (score > 0 && issue.repo && b.repo.toLowerCase() === issue.repo.toLowerCase()) score += REPO_BOOST
    pool.push({ item: { word: b.block, kind: "block", repo: b.repo }, score, i: keywords.length + j })
  })
  // A block of the issue's own repo that matches nothing in the text still isn't shown: score must be > 0.
  const kw = top(pool, max)

  if (wf.length === 0 && kw.length === 0) return fallback()
  return { workflows: wf, keywords: kw }
}

function dedupe(list: string[]): string[] {
  const seen = new Set<string>()
  return list.filter((w) => {
    const k = w.toLowerCase()
    if (!w || seen.has(k)) return false
    seen.add(k)
    return true
  })
}
