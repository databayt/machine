import assert from "node:assert/strict"
import { test } from "node:test"

import { CONNECTORS, servesDept } from "./registry.ts"

// The tool ids of kun's departments/video/stages.json -> tools (2026-12-14). The app's copy of kun's packs
// (gate/packs.fixture.json) does not carry the stage tools, so the list is written here; a `setup` must be one of them.
const STAGE_TOOLS = [
  "auto-editor", "blender", "blender-order", "brand-bed", "carousel", "chatgpt-seat", "chatterbox", "elevenlabs", "epidemic", "explore",
  "fal", "filmcraft", "gemini-seat-video", "gemini-web", "higgs", "hyperframes", "lyria", "media-qa", "media-use", "mlx-whisper",
  "person", "produce", "publish", "qa-pack", "record", "ship", "shoot", "veo-api", "video-agent", "video-use", "voice",
]
// FilmCraft superseded After Effects and Premiere Pro; Remotion is off the line (kun's toolkit.json says so).
const BANNED = ["after-effects", "premiere-pro", "remotion"]

test("the video plugins: unique ids, both languages, no banned tool, and every setup is a stage tool of kun's video line", () => {
  const ids = CONNECTORS.map((c) => c.id)
  assert.equal(new Set(ids).size, ids.length, "a plugin id is used twice")
  for (const id of BANNED) assert.ok(!ids.includes(id), `${id} is banned`)
  const video = CONNECTORS.filter((c) => servesDept(c.departments, "video"))
  for (const id of ["blender", "blender-lab", "filmcraft", "hyperframes", "video-use", "elevenlabs", "fal", "google-genmedia", "epidemic-sound", "runway", "minimax", "davinci-resolve"]) {
    assert.ok(video.some((c) => c.id === id), `${id} is missing from the video plugins`)
  }
  for (const c of video) {
    assert.ok(c.blurb.en.trim() && /[؀-ۿ]/.test(c.blurb.ar), `${c.id}: the blurb needs English and Arabic`)
    if (c.setup) assert.ok(STAGE_TOOLS.includes(c.setup), `${c.id}: setup ${c.setup} is not a tool in kun's stages.json`)
  }
  assert.equal(CONNECTORS.find((c) => c.id === "google-genmedia")!.setup, "veo-api")
  assert.equal(CONNECTORS.find((c) => c.id === "epidemic-sound")!.setup, "epidemic")
  // Adobe stays for Image, not for Video.
  assert.ok(!video.some((c) => c.id === "adobe"))
})

test("a paid video plugin is staged, with its price in both languages", () => {
  for (const id of ["elevenlabs", "fal", "google-genmedia", "epidemic-sound", "runway", "minimax", "davinci-resolve"]) {
    const c = CONNECTORS.find((x) => x.id === id)!
    assert.ok(c.staged && c.staged.price.en.trim() && /[؀-ۿ]/.test(c.staged.price.ar), `${id}: staged with a price`)
  }
})
