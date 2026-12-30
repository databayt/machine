import assert from "node:assert/strict"
import { test } from "node:test"

import { issueUrl, stateText } from "./waiting-pure.ts"

test("each state of the queue reads as one short line", () => {
  assert.equal(stateText({ state: "waiting", minutes: 4, machine: null }).en, "Starts in 4 min")
  assert.equal(stateText({ state: "waiting", minutes: 0, machine: null }).en, "Waiting for a computer")
  assert.equal(stateText({ state: "running", minutes: 0, machine: "mac" }).en, "Running on mac")
  assert.equal(stateText({ state: "asks", minutes: 0, machine: null }).en, "Needs you")
  assert.equal(stateText({ state: "done", minutes: 0, machine: null }).ar, "انتهى")
  assert.equal(issueUrl({ repo: "kun", number: 7 }), "https://github.com/databayt/kun/issues/7")
})
