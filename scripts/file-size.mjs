#!/usr/bin/env node
// A source file holds at most 300 lines (databayt/machine#110). Files that were longer when the rule
// came are listed in file-size.json with their length, rounded up to the next 50 so that a one-line fix
// does not force a split. They may shrink, never grow past that number.
//
//   node scripts/file-size.mjs            fails on a new long file, or a listed one that grew
//   node scripts/file-size.mjs --update   lowers the list after a split; it never raises a number
//
// Moving a long file: move its line in file-size.json in the same commit.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const LIMIT = 300
const STEP = 50
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const LIST = join(ROOT, "scripts", "file-size.json")

/** Tests, fixtures and the types ts-rs writes are not held to the limit. */
const exempt = (path) => /(_test\.rs|\.test\.tsx?|\.fixture\.ts|\/types\.ts)$/.test(path) || path.includes("/fixtures/")

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
const lines = (path) => readFileSync(join(ROOT, path), "utf8").split("\n").length - 1

const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "src", "machine/src", "machine/build.rs")
  .split("\0")
  .filter((p) => /\.(rs|tsx?)$/.test(p) && !exempt(p) && existsSync(join(ROOT, p)))
const long = new Map([...new Set(files)].map((p) => [p, lines(p)]).filter(([, n]) => n > LIMIT))
const listed = existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : null

const ceiling = (n) => Math.ceil(n / STEP) * STEP

if (process.argv.includes("--update")) {
  const next = {}
  for (const [path, n] of [...long].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!listed) next[path] = ceiling(n)
    else if (path in listed) next[path] = Math.min(ceiling(n), listed[path])
  }
  writeFileSync(LIST, `${JSON.stringify(next, null, 2)}\n`)
  console.log(`file-size: ${Object.keys(next).length} files are still over ${LIMIT} lines`)
} else {
  const bad = [...long].filter(([path, n]) => n > (listed?.[path] ?? LIMIT))
  for (const [path, n] of bad) {
    const was = listed?.[path]
    console.error(was ? `${path}: ${n} lines, its ceiling is ${was}. Put the new code in its own file.` : `${path}: ${n} lines, the limit is ${LIMIT}. Split it.`)
  }
  if (bad.length) process.exit(1)
  console.log(`file-size: ok, ${long.size} files are still over ${LIMIT} lines`)
}
