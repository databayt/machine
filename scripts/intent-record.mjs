// intent-record — answer the TS tests' recorded reader (src/components/intent/recorded.ts) after a packs change.
// The TS tests look a gate up by a hash of its input, packs included, so any change to gate/packs.fixture.json
// re-keys them and they throw "no recorded gate". This loop logs what is missing, lets Rust answer it, folds the
// answers into recorded.fixture.json and runs again (a new gate re-keys its task), until nothing is missing.
// Read the fixture diff before committing: the answers are the Rust reader's, now the truth for those tests.
//
//   node scripts/intent-record.mjs [test files…]   (default: every *.test.ts the package's test script runs)
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const FIXTURE = new URL("../src/components/intent/recorded.fixture.json", import.meta.url)
const dir = process.env.INTENT_RECORD_DIR ?? tmpdir()
const logged = join(dir, "intent-missing.jsonl")
const answered = join(dir, "intent-answered.json")
const tests = process.argv.slice(2)
rmSync(logged, { force: true })

// One more run that logs every answer read; drop the rest, so a packs change does not leave its old keys behind
function prune(run) {
  const seen = join(dir, "intent-used.txt")
  rmSync(seen, { force: true })
  spawnSync(run[0], run[1], { env: { ...process.env, RECORD_USED: seen }, stdio: "ignore" })
  if (!existsSync(seen)) return
  const keep = new Set(readFileSync(seen, "utf8").split("\n").filter(Boolean))
  rmSync(seen, { force: true })
  const file = JSON.parse(readFileSync(FIXTURE, "utf8"))
  const before = Object.keys(file.gates).length + Object.keys(file.tasks).length
  for (const k of ["gates", "tasks"]) file[k] = Object.fromEntries(Object.entries(file[k]).filter(([sig]) => keep.has(sig)))
  const after = Object.keys(file.gates).length + Object.keys(file.tasks).length
  if (after < before) {
    writeFileSync(FIXTURE, JSON.stringify(file))
    console.log(`intent-record: ${before - after} answers no test reads any more, dropped`)
  }
}

for (let round = 1; round <= 40; round++) {
  const before = existsSync(logged) ? readFileSync(logged, "utf8") : ""
  const run = tests.length ? ["node", ["--test", ...tests]] : ["pnpm", ["-s", "test"]]
  spawnSync(run[0], run[1], { env: { ...process.env, RECORD_MISSING: logged }, stdio: "ignore" })
  const now = existsSync(logged) ? readFileSync(logged, "utf8") : ""
  if (now === before) {
    rmSync(logged, { force: true })
    prune(run)
    console.log(`intent-record: nothing missing after round ${round}`)
    process.exit(0)
  }
  // the log keeps every round: a task is answered by rebuilding its gate from a gate input logged earlier
  const n = now.slice(before.length).trim().split("\n").length
  execFileSync("cargo", ["test", "--manifest-path", "machine/Cargo.toml", "--lib", "answer_the_missing_recorded_cases"], {
    env: { ...process.env, INTENT_RECORD: `${logged}:${answered}` },
    stdio: "ignore",
  })
  const add = JSON.parse(readFileSync(answered, "utf8"))
  const file = JSON.parse(readFileSync(FIXTURE, "utf8"))
  Object.assign(file.gates, add.gates)
  Object.assign(file.tasks, add.tasks)
  writeFileSync(FIXTURE, JSON.stringify(file))
  console.log(`intent-record: round ${round}: ${n} missing, ${Object.keys(add.gates).length} gates and ${Object.keys(add.tasks).length} tasks answered`)
}
console.error("intent-record: still missing after 40 rounds")
process.exit(1)
