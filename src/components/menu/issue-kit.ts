// issue-kit — everything that would help implement the issue on the banner, scored. Pure.
//
// "For this issue" gathers candidates from the issue itself (kun's curated toolkit, attachments, links,
// referenced issues, its repo and README) and from the engine (workflows, keywords, blocks). Each gets a
// score — a prior for where it came from, plus how well its text fits the issue (issue-rank's weights) —
// and `top()` keeps the best few. Workflows, keywords and blocks must match the issue's text to qualify;
// curated and attached items always do.
import { issueWeights, relevance, type IssueText } from "./issue-rank.ts"
import { ALIAS_FACTOR, ALIASES, REPO_BOOST, top } from "./relevant.ts"
import { parseToolkit, stripToolkit, type ToolkitItem, type ToolkitKind } from "./toolkit.ts"
import type { Workflow } from "./workflow-card.tsx"

export type KitKind = ToolkitKind | "attachment" | "link" | "issue" | "readme" | "block"

export interface KitItem {
  id: string
  kind: KitKind
  title: string
  title_ar?: string
  why: string
  /** An http(s) address to open. */
  url?: string
  /** An in-app route (workflows). */
  href?: string
  keyword?: string
  formula?: string
  prompt?: string
  /** An attachment that is a picture: shown as a thumbnail. */
  image?: boolean
  score: number
}

export interface KitIssue extends IssueText {
  repo: string
  /** The issue's own number, so a reference to itself is not offered. */
  number?: number
}

const PRIOR = { toolkit: 4, attachment: 3, link: 2, issue: 2, repo: 2, readme: 2 } as const
const ORG = "databayt"
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|svg|avif)(?:[?#].*)?$/i
const ATTACHED = /user-attachments|githubusercontent/i
const GH_ISSUE_URL = /^https:\/\/github\.com\/databayt\/([\w.-]+)\/issues\/(\d+)\/?$/i

const http = (u: string | undefined): string | undefined => (u && /^https?:\/\//i.test(u) ? u : undefined)
const clean = (u: string) => u.replace(/[.,;:!?'"*_]+$/, "")

/** The tail of an address, readable: its last path segment, or the host. */
function nameOf(url: string): string {
  try {
    const u = new URL(url)
    const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "")
    return (last || u.host).slice(0, 60)
  } catch {
    return url.slice(0, 60)
  }
}

interface Found {
  url: string
  alt: string
  image: boolean
}

/** Every http(s) address of a body, in order, once; pictures from `![](…)` and `<img src>` are marked. */
function addresses(body: string): Found[] {
  const out: Found[] = []
  const seen = new Set<string>()
  const add = (raw: string | undefined, alt: string, image: boolean) => {
    const url = http(raw && clean(raw))
    if (!url) return
    const known = seen.has(url)
    seen.add(url)
    if (!known) out.push({ url, alt, image })
    else if (image) {
      const f = out.find((x) => x.url === url)
      if (f) {
        f.image = true
        f.alt = f.alt || alt
      }
    }
  }
  for (const m of body.matchAll(/!\[([^\]]*)\]\(\s*<?(https?:\/\/[^)\s>]+)/gi)) add(m[2], m[1].trim(), true)
  for (const m of body.matchAll(/<img\b[^>]*?\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/gi)) add(m[1], "", true)
  for (const m of body.matchAll(/https?:\/\/[^\s<>()[\]"']+/gi)) add(m[0], "", false)
  return out
}

export function collectKit({
  issue,
  toolkit,
  workflows,
  keywords,
  blocks = [],
  max = 6,
}: {
  issue: KitIssue
  toolkit: ToolkitItem[]
  workflows: Workflow[]
  keywords: string[]
  blocks?: { repo: string; block: string }[]
  max?: number
}): KitItem[] {
  const weights = issueWeights(issue)
  const fit = (text: string) => relevance(weights, text)
  const pool: { item: KitItem; score: number; i: number }[] = []
  const urls = new Set<string>()
  const words = new Set<string>()
  const repo = issue.repo
  const push = (item: Omit<KitItem, "score">, prior: number, text = fit(`${item.title} ${item.why}`)) => {
    if (item.url) {
      if (urls.has(item.url)) return
      urls.add(item.url)
    }
    const word = (item.keyword ?? "").toLowerCase()
    if (word) {
      if (words.has(word)) return
      words.add(word)
    }
    const score = prior + text
    pool.push({ item: { ...item, score }, score, i: pool.length })
  }

  // 1. kun's curated picks, in their own kind.
  for (const t of toolkit)
    push({ id: t.id, kind: t.kind, title: t.title, title_ar: t.title_ar, why: t.why, url: http(t.url), keyword: t.keyword, formula: t.formula, prompt: t.prompt }, PRIOR.toolkit)

  // 2. what the body carries: attachments, links, referenced issues (the toolkit block is not scanned).
  const body = stripToolkit(issue.body)
  let n = 0
  for (const f of addresses(body)) {
    const ref = GH_ISSUE_URL.exec(f.url)
    if (ref) {
      if (!(ref[1].toLowerCase() === repo.toLowerCase() && Number(ref[2]) === issue.number))
        push({ id: `issue.${ref[1]}#${ref[2]}`, kind: "issue", title: `${ref[1]}#${ref[2]}`, why: "Referenced in the issue", url: f.url }, PRIOR.issue)
      continue
    }
    if (f.image || ATTACHED.test(f.url)) {
      const image = f.image || IMAGE_EXT.test(f.url)
      push({ id: `attachment.${n++}`, kind: "attachment", title: f.alt || nameOf(f.url), why: image ? "Picture attached to the issue" : "Attached to the issue", url: f.url, image }, PRIOR.attachment)
    } else push({ id: `link.${n++}`, kind: "link", title: nameOf(f.url), why: f.url.replace(/^https?:\/\//i, "").slice(0, 80), url: f.url }, PRIOR.link)
  }
  const seenRef = new Set<string>()
  const addRef = (r: string, num: number) => {
    const key = `${r.toLowerCase()}#${num}`
    if (seenRef.has(key) || (r.toLowerCase() === repo.toLowerCase() && num === issue.number)) return
    seenRef.add(key)
    push({ id: `issue.${r}#${num}`, kind: "issue", title: `${r}#${num}`, why: "Referenced in the issue", url: `https://github.com/${ORG}/${r}/issues/${num}` }, PRIOR.issue)
  }
  for (const m of body.matchAll(/databayt\/([\w.-]+)#(\d+)/gi)) addRef(m[1], Number(m[2]))
  if (repo) for (const m of body.matchAll(/(?<![\w/&#])#(\d+)\b/g)) addRef(repo, Number(m[1]))

  // 3. the issue's repository and its README.
  if (repo) {
    push({ id: `repo.${repo}`, kind: "repo", title: repo, why: "The repository", url: `https://github.com/${ORG}/${repo}` }, PRIOR.repo)
    push({ id: `readme.${repo}`, kind: "readme", title: "README", why: `How ${repo} works`, url: `https://github.com/${ORG}/${repo}#readme` }, PRIOR.readme)
  }

  // 4. the engine's own: workflows, keywords, blocks — only when the issue's text asks for them.
  for (const w of workflows) {
    const text = fit(`${w.title} ${w.description}`)
    if (text > 0) push({ id: `workflow.${w.key}`, kind: "workflow", title: w.title, why: w.description, href: w.href }, 0, text)
  }
  for (const word of keywords) {
    const text = fit(word) + ALIAS_FACTOR * fit(ALIASES[word.toLowerCase()] ?? "")
    if (text > 0) push({ id: `keyword.${word}`, kind: "keyword", title: word, why: "", keyword: word }, 0, text)
  }
  for (const b of blocks) {
    const text = fit(`${b.block} ${b.repo}`)
    if (text <= 0 || words.has(b.block.toLowerCase())) continue
    const boost = repo && b.repo.toLowerCase() === repo.toLowerCase() ? REPO_BOOST : 0
    push({ id: `block.${b.repo}.${b.block}`, kind: "block", title: b.block, why: b.repo, keyword: b.block }, boost, text)
  }

  return top(pool, max)
}
