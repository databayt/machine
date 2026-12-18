// kun-sync — bring machine's copies of kun's departments up to date after a pack change in kun.
//
//   pnpm kun:sync            (KUN_DIR, default /Users/abdout/kun; kun's words.mjs runs it after a write)
//
// 1. gate/packs.fixture.json from kun's packs (scripts/gate-fixture.mjs). Unchanged → stop: nothing else depends on kun.
// 2. The routing goldens re-recorded from the Rust reader: intent/parity.fixture.json, then the gate goldens built on
//    it (line, enhance, settle), then the TS tests' recorded gates (scripts/intent-bless.mjs, scripts/intent-record.mjs).
// 3. The docs test, which checks every department page against the new subs and names the pages to write.
// Nothing is committed. It ends with the diff to read: a golden that moved is the new truth only once a person agrees.
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const root = new URL("..", import.meta.url).pathname
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"] }).toString()
const cargo = (filter, env) => run("cargo", ["test", "--manifest-path", "machine/Cargo.toml", "--lib", filter], env)
const changed = (...paths) => spawnSync("git", ["diff", "--quiet", "--", ...paths], { cwd: root }).status !== 0

run("node", ["scripts/gate-fixture.mjs"])
process.stdout.write(run("node", ["scripts/net-offers.mjs"]))
if (!changed("src/components/gate/packs.fixture.json")) {
  console.log("kun-sync: kun's packs match machine's copy; nothing to do")
  process.exit(0)
}
console.log("kun-sync: kun's packs changed; re-recording the goldens from the Rust reader")

const dir = mkdtempSync(join(tmpdir(), "kun-sync-"))
cargo("every_recorded_case_is_equal", { INTENT_BLESS: join(dir, "parity.jsonl") })
process.stdout.write(run("node", ["scripts/intent-bless.mjs", join(dir, "parity.jsonl")]))
cargo("gate::", { GATE_BLESS: dir })
for (const g of ["line", "enhance", "settle"]) process.stdout.write(run("node", ["scripts/intent-bless.mjs", "--gate", g, join(dir, `${g}.jsonl`)]))
process.stdout.write(run("node", ["scripts/intent-record.mjs"], { INTENT_RECORD_DIR: dir }))

const docs = spawnSync("node", ["--test", "src/components/docs/pure.test.ts"], { cwd: root, encoding: "utf8" })
const pages = [...docs.stdout.matchAll(/(\w+): the docs folders and kun's subs differ/g)].map((m) => m[1])
console.log(pages.length ? `kun-sync: the docs pages to write for the new subs: ${[...new Set(pages)].join(", ")}` : "kun-sync: the docs pages match kun's subs")
console.log("\nkun-sync: read this diff before committing (nothing is committed):")
process.stdout.write(run("git", ["diff", "--stat", "--", "src/components/gate", "src/components/intent", "src/components/docs/stations/net-offers.fixture.ts"]))
