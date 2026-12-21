#!/usr/bin/env node
// gear-copy — the bundled copy of every department's settings menu (databayt/machine#305).
//
//   pnpm gear:copy            writes src/components/pack/gear.fixture.json  ({"<dept>": <the station's answer>})
//   pnpm gear:copy --check    writes nothing; exit 1 when the copy is not what kun's station answers now
//   KUN_DIR=<kun checkout>    which kun to read (default: ~/kun)
//
// The app asks kun's `station.mjs settings` for the menu. A computer with no Node, an old Node (the script prints nothing on
// Node older than 22, kun#503) or no kun folder answers from this copy instead. It is the answer for no film, so nothing
// personal or machine-specific is in it: the script runs with an empty home folder, and it refuses to write when an answer
// holds an absolute path, an e-mail address, a token or a phone number. Node builtins only; the same on macOS, Windows and Linux.
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const OUT = join(ROOT, "src", "components", "pack", "gear.fixture.json")
const KUN = process.env.KUN_DIR || join(homedir(), "kun")
const STATION = join(KUN, ".claude", "scripts", "station.mjs")
/** The same list the app sends (`VIDEO_SOURCES` in pack/station_film.rs). */
const SOURCES = "video-queue,video-tools,team-jobs"
const check = process.argv.includes("--check")

const fail = (m) => {
  console.error(`gear-copy: ${m}`)
  process.exit(1)
}

if (!existsSync(STATION)) fail(`no kun checkout at ${KUN} (set KUN_DIR)`)
if (Number(process.versions.node.split(".")[0]) < 22) fail(`Node ${process.versions.node} is too old, kun's station needs 22 or newer`)

// What must never be in the copy: a path of this computer, an address, a token, a phone number.
const PERSONAL = [/\/Users\/|\/home\/|\/private\/|\\Users\\|\b[A-Za-z]:[\\/]/, /[\w.+-]+@[\w-]+\.[\w.-]+/, /\b(ghp_|gho_|sk-|xox[bp]-)[\w-]{8,}/, /\+\d[\d\s-]{8,}/]
const scan = (value, at) => {
  if (typeof value === "string") {
    for (const re of PERSONAL) if (re.test(value)) fail(`${at} holds something personal (${re}): ${value.slice(0, 60)}`)
  } else if (Array.isArray(value)) value.forEach((v, i) => scan(v, `${at}[${i}]`))
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) scan(v, `${at}.${k}`)
}

/** Sorted keys all the way down, so the file is the same on every computer and a diff shows only a real change. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)

const home = mkdtempSync(join(tmpdir(), "gear-copy-"))
const ask = (dept) => {
  const out = execFileSync(process.execPath, [STATION, "settings", "--dept", dept, "--all", "--sources", SOURCES, "--json"], {
    cwd: KUN,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: "utf8",
    maxBuffer: 1 << 26,
    stdio: ["ignore", "pipe", "pipe"],
  })
  return JSON.parse(out)
}

const depts = readdirSync(join(KUN, "departments"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(KUN, "departments", d.name, "settings.json")))
  .map((d) => d.name)
  .sort()

const copy = {}
try {
  for (const dept of depts) {
    let doc
    try {
      doc = ask(dept)
    } catch (e) {
      fail(`${dept}: the station did not answer (${String(e.stderr || e.message).trim().split("\n")[0]})`)
    }
    if (doc.error) continue // no settings: nothing to copy, the app says the same
    if (!Array.isArray(doc.tabs) || doc.tabs.length === 0) fail(`${dept}: the station answered no tabs`)
    doc.project = null
    scan(doc, dept)
    copy[dept] = sorted(doc)
  }
} finally {
  rmSync(home, { recursive: true, force: true })
}
if (Object.keys(copy).length === 0) fail("no department has a settings menu")

const text = `${JSON.stringify(copy, null, 2)}\n`
const now = existsSync(OUT) ? readFileSync(OUT, "utf8") : ""
if (check) {
  if (now !== text) fail("src/components/pack/gear.fixture.json is stale, run `pnpm gear:copy`")
  console.log(`gear-copy: up to date (${Object.keys(copy).length} departments)`)
} else if (now === text) console.log("gear-copy: already up to date")
else {
  writeFileSync(OUT, text)
  console.log(`gear-copy: wrote ${Object.keys(copy).length} departments to src/components/pack/gear.fixture.json`)
}
