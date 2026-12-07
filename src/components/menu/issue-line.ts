// issue-line — the `<!-- kun: task=…; repos=…; formula=… -->` comment kun writes at the end of every generated
// issue, and the prompt a click on an issue puts in the chat. Pure (node --test).

export interface KunLine {
  task: string | null
  formula: string | null
  repos: string[]
  items: string[]
  /** The task keys this one waits for. */
  after: string[]
  /** The issue it was split from, `repo#number`. */
  parent: string | null
  weight: number | null
  due: string | null
}

const list = (v: string | undefined): string[] =>
  (v ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)

/** The kun comment of a body (not the `kun-toolkit` one); every field empty when there is none. */
export function parseKunLine(body: string | null | undefined): KunLine {
  const out: KunLine = { task: null, formula: null, repos: [], items: [], after: [], parent: null, weight: null, due: null }
  const m = /<!--\s*kun:\s*([\s\S]*?)-->/.exec(body ?? "")
  if (!m) return out
  const kv = new Map<string, string>()
  for (const part of m[1].split(";")) {
    const i = part.indexOf("=")
    if (i < 0) continue
    const k = part.slice(0, i).trim().toLowerCase()
    if (k) kv.set(k, part.slice(i + 1).trim())
  }
  const one = (k: string) => kv.get(k) || null
  const w = kv.get("weight")
  out.task = one("task")
  out.formula = one("formula")
  out.repos = list(kv.get("repos"))
  out.items = list(kv.get("items"))
  out.after = list(kv.get("after"))
  out.parent = one("parent")
  out.weight = w && Number.isFinite(Number(w)) ? Number(w) : null
  out.due = one("due")
  return out
}

const short = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

/** The prompt a click on the issue puts in the home chat box. */
export const issuePrompt = (i: { repo: string; number: number; title: string }) =>
  `Fix databayt/${i.repo}#${i.number}: ${short(i.title, 160)}`
