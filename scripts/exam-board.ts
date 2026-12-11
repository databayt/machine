// node scripts/exam-board.ts --root <kun root> --out <file> — the exam's `board` layer: for each formula question, which options the
// home would show for the prompt. The station's `board --all` (offline: an empty fixtures folder) goes through the app's own ranker
// (src/components/chat/score.ts `rank`) with the context the home builds from a typed text and nothing else.
// Measures only: reads the bank, writes a results file for `kun/.claude/scripts/exam.mjs grade`. No network, no model.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { makeCtx } from "../src/components/chat/context-vector.ts"
import { detectSources, typedTerms } from "../src/components/chat/home-ctx.ts"
import { rank, type BoardAll, type BoardCandidate } from "../src/components/chat/score.ts"

interface Question { id: string; prompt: string; formula: string | null; kind?: string; split?: string }
interface Station { board: (ctx: unknown, dept: string, input: Record<string, unknown>) => BoardAll }

/** The options listed per question: the home's three, then the next ones by asking the same ranker without the rows already shown. */
const LISTED = 6
const NOW = Date.parse("2026-12-11T12:00:00Z")

const json = (p: string): any => { try { return JSON.parse(readFileSync(p, "utf8")) } catch { return null } }

function banks(root: string): Question[] {
  const dir = join(root, "departments")
  const names = readdirSync(dir).sort()
  const out: Question[] = []
  for (const n of names) {
    const f = join(dir, n, "bank.jsonl")
    if (!existsSync(f)) continue
    for (const line of readFileSync(f, "utf8").split("\n")) {
      try {
        const q = JSON.parse(line) as Question
        if (typeof q.id === "string" && typeof q.prompt === "string") out.push(q)
      } catch { /* a blank or broken line is no question */ }
    }
  }
  return out
}

/** The departments and their subs as the profile hands them to the home: the only names a typed text can match with no repo, block or skill. */
function departments(root: string) {
  const dir = join(root, "departments")
  return readdirSync(dir)
    .map((d) => json(join(dir, d, "pack.json")))
    .filter((p) => p && typeof p.name === "string")
    .map((p) => ({ name: p.name, title: p.title, title_ar: p.title_ar, subs: (p.subs ?? []).map((s: any) => ({ name: s.name, title: s.title, title_ar: s.title_ar })) }))
}

/** Rank, then rank again without what was listed: the ranker caps one answer at three rows. */
export function listed(cands: BoardCandidate[], ctx: ReturnType<typeof makeCtx>, weights: BoardAll["weights"]): string[] {
  const ids: string[] = []
  let rest = cands
  while (ids.length < LISTED && rest.length) {
    const page = rank(rest, ctx, weights, { nowMs: NOW }).map((o) => o.id)
    if (!page.length) break
    ids.push(...page)
    const gone = new Set(page)
    rest = rest.filter((c) => !gone.has(c.id))
  }
  return ids.slice(0, LISTED)
}

/** The root's own station.mjs; a snapshot that left out one of its imports borrows the live kun's, pointed at the snapshot's departments. */
async function stationOf(root: string): Promise<{ st: Station; station: string }> {
  const own = join(root, ".claude", "scripts", "station.mjs")
  const live = join(homedir(), "kun", ".claude", "scripts", "station.mjs")
  for (const f of [own, live]) {
    if (!existsSync(f)) continue
    try { return { st: (await import(`${pathToFileURL(f).href}?exam=${encodeURIComponent(root)}`)) as Station, station: f } } catch { /* try the next */ }
  }
  throw new Error("no station.mjs loads: neither the root's nor ~/kun's")
}

export async function runBoard(root: string) {
  const fx = mkdtempSync(join(tmpdir(), "exam-fx-"))
  const prev = process.env.STATION_DEPT_DIR
  process.env.STATION_DEPT_DIR = join(root, "departments")
  try {
    const { st, station } = await stationOf(root)
    const sctx = { fixtures: fx, today: new Date("2026-12-11T12:00:00"), produceHome: fx }
    const sources = detectSources({ catalog: [], repos: [], blocks: [], depts: departments(root) })
    const boards = new Map<string, BoardAll | null>()
    const boardOf = (dept: string) => {
      if (!boards.has(dept)) {
        let b: BoardAll | null = null
        try { b = st.board(sctx, dept, { all: true, repo: "", login: "" }) } catch { b = null }
        boards.set(dept, b && Array.isArray(b.candidates) ? b : null)
      }
      return boards.get(dept) ?? null
    }
    const results: Record<string, unknown>[] = []
    let typedHit = 0
    let skipped = 0
    for (const q of banks(root)) {
      if (!q.formula) continue
      const dept = q.formula.split(".")[0]!
      const b = boardOf(dept)
      if (!b) { skipped++; continue }
      const typed = typedTerms(q.prompt, sources)
      if (typed.length) typedHit++
      const ctx = makeCtx({ dept, typed })
      results.push({ id: q.id, layer: "board", expected: q.formula, got: listed(b.candidates, ctx, b.weights), pass: false, kind: q.kind, split: q.split })
    }
    const meta = { router: "machine.board (station board --all + chat/score, typed only)", ran: results.length, root, station, skipped, typed_named_something: typedHit, listed: LISTED }
    return { meta, results: results.map((r) => ({ ...r, pass: (r.got as string[]).slice(0, 3).includes(r.expected as string) })) }
  } finally {
    if (prev === undefined) delete process.env.STATION_DEPT_DIR
    else process.env.STATION_DEPT_DIR = prev
    rmSync(fx, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const flag = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined }
  const root = flag("root")
  const out = flag("out")
  if (!root || !out) { console.error("usage: node scripts/exam-board.ts --root <kun root> --out <file>"); process.exit(2) }
  const r = await runBoard(resolve(root))
  mkdirSync(dirname(resolve(out)), { recursive: true })
  writeFileSync(out, JSON.stringify(r))
  console.log(`exam board: ${r.results.length} questions`)
}
