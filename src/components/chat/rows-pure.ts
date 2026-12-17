// chat — the rows of a turn, as Claude Code prints them: `● Skill(account)` over `⎿ Loaded skill`. Calls to one server in a
// row are one row, and so are reads and searches; an agent's steps sit under it. Pure: node --test src/components/chat/parts.test.ts
import type { Part, ToolPart } from "./parts-pure.ts"

/** Lines of a result shown before "… +N lines", and steps of an agent shown while it works. */
export const SHOWN_LINES = 3
/** Lines of a change: enough to see what it was. */
export const DIFF_LINES = 12

export type RowState = ToolPart["state"]

export interface ToolRow {
  kind: "tool"
  state: RowState
  /** Before the bracket: `Skill`, `Update`. */
  name: string
  /** In the bracket; null leaves it out. */
  arg: string | null
  /** The line after `⎿`; null when the body says it. */
  note: string | null
  /** The result's first lines. */
  body: string[]
  diff: boolean
  /** Lines not in `body`. */
  hidden: number
  /** Everything kept of the result, for the open row. */
  full: string[]
  /** The calls this row stands for (a group), or an agent's steps: each `name(arg)`. */
  steps: { text: string; state: RowState }[]
}

export type Row = { kind: "text"; text: string; draft: boolean } | ToolRow

const num = (n: number, isAr: boolean) => (isAr ? n.toLocaleString("ar-EG", { useGrouping: false }) : String(n))
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** `mcp__chrome-devtools__click` → server and tool. */
export function mcpName(name: string): { server: string; tool: string } | null {
  const m = /^mcp__(.+?)__(.+)$/.exec(name)
  return m ? { server: m[1]!.replace(/^plugin_/, "").replace(/^claude_ai_/, "").replace(/_/g, " "), tool: m[2]! } : null
}

const NAMES: Record<string, string> = { Edit: "Update", MultiEdit: "Update", NotebookEdit: "Update", Task: "Agent", Grep: "Search", Glob: "Search" }
const isAgent = (p: ToolPart) => p.name === "Agent" || p.name === "Task"
/** A home folder reads as `~`. */
const tidy = (s: string | null) => s?.replace(/(^|\s)\/(?:Users|home)\/[^/\s]+(?=\/|$)/g, "$1~") ?? null

const label = (p: ToolPart): { name: string; arg: string | null } => {
  const mcp = mcpName(p.name)
  return { name: mcp ? `${mcp.server} - ${mcp.tool}` : (NAMES[p.name] ?? p.name), arg: tidy(p.summary) }
}
const stepText = (p: ToolPart) => {
  const l = label(p)
  return l.arg ? `${l.name}(${l.arg})` : l.name
}
const stateOf = (all: readonly ToolPart[]): RowState =>
  all.some((p) => p.state === "run") ? "run" : all.some((p) => p.state === "fail") ? "fail" : all.some((p) => p.state === "off") ? "off" : "ok"

/** Which calls in a row fold into one: those of one MCP server, and reads with searches. */
const foldKey = (p: ToolPart): string | null => {
  const mcp = mcpName(p.name)
  if (mcp) return `mcp:${mcp.server}`
  return p.name === "Read" || p.name === "Grep" || p.name === "Glob" ? "look" : null
}

const diffNote = (body: readonly string[], isAr: boolean) => {
  const plus = body.filter((l) => l.startsWith("+")).length
  const minus = body.filter((l) => l.startsWith("-")).length
  const parts = isAr
    ? [plus ? `أُضيف ${num(plus, true)}` : "", minus ? `حُذف ${num(minus, true)}` : ""]
    : [plus ? `added ${plural(plus, "line", "lines")}` : "", minus ? `removed ${plural(minus, "line", "lines")}` : ""]
  const text = parts.filter(Boolean).join(isAr ? "، " : ", ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The `⎿` line of a finished call, when its result's own lines are not it. */
function noteOf(p: ToolPart, full: readonly string[], steps: number, isAr: boolean): string | null {
  if (p.state === "run") return isAr ? "يعمل…" : "Running…"
  if (p.state === "off") return isAr ? "توقّف" : "Interrupted"
  if (p.state === "fail") return full.length ? null : isAr ? "فشل" : "Failed"
  if (p.diff) return diffNote(full, isAr)
  if (p.name === "Skill") return isAr ? "حُمّلت المهارة" : "Loaded skill"
  if (p.name === "Read") return isAr ? `قُرئ ${num(p.lines, true)} سطر` : `Read ${plural(p.lines, "line", "lines")}`
  if (isAgent(p)) return isAr ? `تمّ · ${num(steps, true)} خطوة` : `Done · ${plural(steps, "step", "steps")}`
  return full.length ? null : isAr ? "(بلا مخرجات)" : "(No output)"
}

function single(p: ToolPart, children: readonly ToolPart[], isAr: boolean): ToolRow {
  // A loaded skill only says its own name again.
  const full = p.preview && !(p.name === "Skill" && p.state === "ok") ? p.preview.split("\n") : []
  const note = noteOf(p, full, children.length, isAr)
  // A note that stands for the result keeps its lines for the open row; a change shows both.
  const body = p.diff ? full.slice(0, DIFF_LINES) : note ? [] : full.slice(0, SHOWN_LINES)
  const total = Math.max(p.lines, full.length)
  return {
    kind: "tool", state: p.state, ...label(p), note, body, diff: p.diff, full,
    hidden: note && !p.diff ? 0 : Math.max(0, total - body.length),
    steps: children.map((c) => ({ text: stepText(c), state: c.state })),
  }
}

function grouped(all: readonly ToolPart[], isAr: boolean): ToolRow {
  const state = stateOf(all)
  const run = state === "run"
  const n = all.length
  const mcp = mcpName(all[0]!.name)
  let name: string
  if (mcp) name = isAr ? `${run ? "يستدعي" : "استدعى"} ${mcp.server} ${num(n, true)} مرات` : `${run ? "Calling" : "Called"} ${mcp.server} ${n} times`
  else {
    const reads = all.filter((p) => p.name === "Read").length
    const finds = n - reads
    const parts = isAr
      ? [finds ? `بحث ${num(finds, true)}` : "", reads ? `قراءة ${num(reads, true)}` : ""]
      : [finds ? `${run ? "searching for" : "searched for"} ${plural(finds, "pattern", "patterns")}` : "", reads ? `${run ? "reading" : "read"} ${plural(reads, "file", "files")}` : ""]
    const text = parts.filter(Boolean).join(isAr ? "، " : ", ")
    name = text.charAt(0).toUpperCase() + text.slice(1)
  }
  if (run) name += "…"
  // The last failure is worth its words; the rest is one tap away.
  const bad = all.findLast((p) => p.state === "fail")
  const body = bad ? bad.preview.split("\n").filter(Boolean).slice(0, 1) : []
  return { kind: "tool", state, name, arg: null, note: null, body, diff: false, hidden: 0, full: [], steps: all.map((p) => ({ text: stepText(p), state: p.state })) }
}

/** The rows of a turn, in order. */
export function rowsOf(parts: readonly Part[], isAr = false): Row[] {
  const tools = parts.filter((p): p is ToolPart => p.kind === "tool")
  const ids = new Set(tools.map((p) => p.id).filter(Boolean))
  const out: Row[] = []
  let run: ToolPart[] = []
  const flush = () => {
    if (run.length === 1) out.push(single(run[0]!, [], isAr))
    else if (run.length) out.push(grouped(run, isAr))
    run = []
  }
  for (const p of parts) {
    if (p.kind === "text") {
      flush()
      if (p.text.trim()) out.push({ kind: "text", text: p.text, draft: !!p.draft })
      continue
    }
    // A step of an agent that is here is drawn under it.
    if (p.parent && ids.has(p.parent)) continue
    const key = foldKey(p)
    if (run.length && (!key || key !== foldKey(run[0]!))) flush()
    if (key) run.push(p)
    else out.push(single(p, p.id ? tools.filter((c) => c.parent === p.id) : [], isAr))
  }
  flush()
  return out
}
