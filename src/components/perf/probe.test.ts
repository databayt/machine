import assert from "node:assert/strict"
import { test } from "node:test"

import { ipcCommand, lines } from "./probe.ts"

test("ipcCommand reads the command from a Tauri IPC fetch", () => {
  assert.equal(ipcCommand("ipc://localhost/plugin%3Arepos%7Clist"), "plugin:repos|list")
  assert.equal(ipcCommand("http://ipc.localhost/plugin%3Avoice%7Cvoice_status"), "plugin:voice|voice_status")
  assert.equal(ipcCommand("https://kun.databayt.org/api/x"), null)
  assert.equal(ipcCommand("http://localhost:3000/en/"), null)
})

test("lines puts the slowest total first", () => {
  const table = new Map([
    ["a", { n: 2, total: 10, max: 6 }],
    ["b", { n: 1, total: 40, max: 40 }],
  ])
  const out = lines(table, 0, 10_000)
  assert.equal(out[0], "window 10s · 2 commands")
  assert.match(out[1], /^b n=1 avg=40\.0ms/)
  assert.match(out[2], /^a n=2 avg=5\.0ms max=6\.0ms total=10ms$/)
})
