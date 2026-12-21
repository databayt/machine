import assert from "node:assert/strict"
import { test } from "node:test"

import { isSubmitKey, modName, sendMailHint, submitHint } from "./keys.ts"

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
const key = (o: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; isComposing: boolean }>) => ({ key: "Enter", metaKey: false, ctrlKey: false, ...o })

test("Cmd+Enter and Ctrl+Enter both send", () => {
  assert.equal(isSubmitKey(key({ metaKey: true })), true)
  assert.equal(isSubmitKey(key({ ctrlKey: true })), true)
})
test("a bare Enter, another key, or a composing IME does not send", () => {
  assert.equal(isSubmitKey(key({})), false)
  assert.equal(isSubmitKey(key({ key: "a", ctrlKey: true })), false)
  assert.equal(isSubmitKey(key({ ctrlKey: true, isComposing: true })), false)
})
test("the hint names the key of this computer", () => {
  assert.equal(modName(MAC), "⌘")
  assert.equal(modName(WIN), "Ctrl")
  assert.equal(submitHint(WIN), "Ctrl+Enter")
  assert.equal(submitHint(MAC), "⌘Enter")
  assert.equal(sendMailHint(WIN), "Ctrl+Shift+D")
  assert.equal(sendMailHint(MAC), "⇧⌘D")
})
