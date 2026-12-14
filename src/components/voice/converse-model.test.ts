// node --test src/components/voice/converse-model.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { ensureModel, fetchLabel, isAlreadyDownloading, modelPercent, needsModel, type ModelFetch, type ModelIo } from "./converse-model.ts"
import type { ModelEvent, VoiceStatus } from "./types.ts"

const status = (built: boolean, model_ready: boolean) => ({ built, model_ready }) as VoiceStatus

/** `VoiceError::Busy` as the page receives it (types.rs). */
const BUSY = "تنزيل النموذج جارٍ بالفعل · the model is already downloading"

/** A fake IPC: `statuses` are answered in order (the last one repeats), `download` is what the download does. */
function rig(statuses: (VoiceStatus | null)[], download: ModelIo["download"], alive: () => boolean = () => true) {
  const seen: (ModelFetch | null)[] = []
  const calls = { status: 0, download: 0, waits: 0 }
  const io: ModelIo = {
    status: async () => statuses[Math.min(calls.status++, statuses.length - 1)],
    download: async (on) => {
      calls.download++
      await download(on)
    },
    wait: async () => {
      calls.waits++
    },
    alive,
  }
  return { io, seen, calls, show: (f: ModelFetch | null) => seen.push(f) }
}

test("a model is needed only when voice is built and the default model is missing", () => {
  assert.equal(needsModel(status(true, false)), true)
  assert.equal(needsModel(status(true, true)), false)
  assert.equal(needsModel(status(false, false)), false) // not built: the start says so, a download would not help
  assert.equal(needsModel(null), false) // a plain browser
})

test("the percent follows the download and ends at 100", () => {
  const at = (percent: number): ModelEvent => ({ kind: "downloading", done_mb: 0, total_mb: 142, percent })
  assert.equal(modelPercent(at(41.6)), 42)
  assert.equal(modelPercent(at(-3)), 0)
  assert.equal(modelPercent(at(180)), 100)
  assert.equal(modelPercent({ kind: "verifying" }), 100)
  assert.equal(modelPercent({ kind: "ready" }), 100)
})

test("the label shows a percent, or dots while someone else's download is waited for", () => {
  assert.equal(fetchLabel({ percent: 42 }, "Downloading the speech model"), "Downloading the speech model 42%")
  assert.equal(fetchLabel({ percent: null }, "تنزيل نموذج الصوت"), "تنزيل نموذج الصوت…")
})

test("only the busy answer counts as already downloading", () => {
  assert.equal(isAlreadyDownloading(BUSY), true)
  assert.equal(isAlreadyDownloading(new Error(BUSY)), true)
  assert.equal(isAlreadyDownloading("download: connection reset"), false)
  assert.equal(isAlreadyDownloading(undefined), false)
})

test("a model on disk starts at once: no download, nothing shown", async () => {
  const r = rig([status(true, true)], async () => {})
  await ensureModel(r.io, r.show)
  assert.equal(r.calls.download, 0)
  assert.deepEqual(r.seen, [])
})

test("a missing model is downloaded with progress, then the line is cleared", async () => {
  const r = rig([status(true, false)], async (on) => {
    on({ kind: "downloading", done_mb: 71, total_mb: 142, percent: 50 })
    on({ kind: "verifying" })
    on({ kind: "ready" })
  })
  await ensureModel(r.io, r.show)
  assert.equal(r.calls.download, 1)
  assert.deepEqual(r.seen, [{ percent: 0 }, { percent: 50 }, { percent: 100 }, { percent: 100 }, null])
})

test("a download that is already running is waited for, not failed", async () => {
  const r = rig([status(true, false), status(true, false), status(true, false), status(true, true)], async () => {
    throw BUSY
  })
  await ensureModel(r.io, r.show)
  assert.equal(r.calls.waits, 2) // two looks found it still missing, the third found it
  assert.deepEqual(r.seen, [{ percent: 0 }, { percent: null }, null])
})

test("the wait stops when the screen closes", async () => {
  let alive = true
  const r = rig(
    [status(true, false)],
    async () => {
      throw BUSY
    },
    () => alive,
  )
  r.io.wait = async () => {
    r.calls.waits++
    alive = false
  }
  await ensureModel(r.io, r.show)
  assert.equal(r.calls.waits, 1)
  assert.equal(r.seen.at(-1), null)
})

test("a failed download is thrown to the caller and the line is cleared", async () => {
  const r = rig([status(true, false)], async () => {
    throw "download: connection reset"
  })
  await assert.rejects(ensureModel(r.io, r.show), (e) => e === "download: connection reset")
  assert.deepEqual(r.seen, [{ percent: 0 }, null])
})
