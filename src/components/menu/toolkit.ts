// toolkit — what kun puts under an issue's `## Toolkit`: resolved items in a hidden
// `<!-- kun-toolkit: [...] -->` block. Pure, and tolerant: anything unreadable is an empty list.
// The contract is databayt/kun#267.

export const TOOLKIT_KINDS = ["repo", "keyword", "formula", "workflow", "talk", "prompt", "doc", "metric", "person"] as const
export type ToolkitKind = (typeof TOOLKIT_KINDS)[number]

export interface ToolkitItem {
  id: string
  kind: ToolkitKind
  title: string
  title_ar?: string
  why: string
  url?: string
  keyword?: string
  formula?: string
  prompt?: string
}

const BLOCK = /<!--\s*kun-toolkit:\s*([\s\S]*?)-->/

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined)
/** Only http(s) addresses are ever opened. */
const link = (v: unknown): string | undefined => {
  const u = text(v)
  return u && /^https?:\/\//i.test(u) ? u : undefined
}

/** The toolkit the body carries; an absent, bad or oddly shaped block gives []. Items that lack what their kind needs are dropped. */
export function parseToolkit(body: string | null | undefined): ToolkitItem[] {
  const m = typeof body === "string" ? BLOCK.exec(body) : null
  if (!m) return []
  let raw: unknown
  try {
    raw = JSON.parse(m[1].trim())
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const out: ToolkitItem[] = []
  for (const r of raw) {
    if (!r || typeof r !== "object") continue
    const o = r as Record<string, unknown>
    const kind = TOOLKIT_KINDS.find((k) => k === o.kind)
    const title = text(o.title)
    if (!kind || !title) continue
    const item: ToolkitItem = {
      id: text(o.id) ?? `x.${out.length}`,
      kind,
      title,
      title_ar: text(o.title_ar),
      why: text(o.why) ?? "",
      url: link(o.url),
      keyword: text(o.keyword),
      formula: text(o.formula),
      prompt: text(o.prompt),
    }
    if ((kind === "repo" || kind === "talk" || kind === "doc") && !item.url) continue
    if (kind === "keyword" && !item.keyword) continue
    if (kind === "formula" && !item.formula) continue
    if (kind === "prompt" && !item.prompt) continue
    out.push(item)
  }
  return out
}

/** The body as the banner shows it: the `## Toolkit` section (to the next `## ` heading or the end) and every hidden `<!-- kun… -->` comment are gone; the cards replace them. */
export function stripToolkit(body: string): string {
  const lines = body.replace(/<!--\s*kun(?:-toolkit)?:[\s\S]*?-->/g, "").split("\n")
  const out: string[] = []
  let skipping = false
  for (const line of lines) {
    if (/^##\s+Toolkit\s*$/i.test(line)) {
      skipping = true
      continue
    }
    if (skipping && /^##\s/.test(line)) skipping = false
    if (!skipping) out.push(line)
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

/** The eight departments' names, as an issue title opens with them: "Sales: Send wave 1". */
export const DEPT_TITLES = ["sales", "support", "marketing", "video", "tech", "business", "image", "rnd"] as const
/** What a title may open with: a department's name, or its pack title where that differs ("Technology: …"). */
const PREFIXES = new Set<string>([...DEPT_TITLES, "technology"])

/** The title without a leading "<Dept>: " of one of the eight departments (case-insensitive); any other title is left alone. */
export function stripDeptPrefix(title: string): string {
  const m = /^\s*([A-Za-z]+)\s*:\s*(\S[\s\S]*)$/.exec(title)
  return m && PREFIXES.has(m[1].toLowerCase()) ? m[2] : title
}
