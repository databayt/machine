// node scripts/exam.mjs [--root <kun root>] [--out <dir>] — the two exam layers only the app can compute, written as results files
// for `node <kun>/.claude/scripts/exam.mjs grade --results <dir>/department.json --results <dir>/board.json`.
//   department: the intent reader's pick on the packs alone (Rust: src/components/intent/exam_test.rs, run through cargo test)
//   board:      the three options the home shows (scripts/exam-board.ts: station `board --all` + chat/score `rank`)
// Measures; tunes nothing. No network, no model. One cargo run at a time.
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, "..")
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined }
const root = resolve(arg("root") ?? join(homedir(), "kun"))
const out = resolve(arg("out") ?? mkdtempSync(join(tmpdir(), "exam-")))
mkdirSync(out, { recursive: true })
console.log(`exam: root ${root}\nexam: out  ${out}`)

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) {
    process.stderr.write(`${r.stdout ?? ""}${r.stderr ?? ""}`)
    console.error(`exam: ${cmd} ${args.slice(0, 3).join(" ")} failed (${r.status})`)
    process.exit(1)
  }
}
const read = (f) => JSON.parse(readFileSync(join(out, f), "utf8"))
const line = (name, rs) => `${name}: ${rs.filter((r) => r.pass).length}/${rs.length} pass`

run("cargo", ["test", "--manifest-path", "machine/Cargo.toml", "--lib", "exam_department", "--", "--ignored", "--nocapture"], {
  KUN_EXAM_ROOT: root,
  KUN_EXAM_OUT: join(out, "department.json"),
})
const dep = read("department.json")
console.log(`${line("department", dep.results)}, ${dep.meta.picked}/${dep.meta.questions} picked, ${dep.meta.right}/${dep.meta.picked} right of picked`)

run(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/exam-board.ts", "--root", root, "--out", join(out, "board.json")])
console.log(line("board", read("board.json").results))
