// node --test src/components/voice/mic-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { errorNameOf, isMicRetryable, micFaultOf, micFaultText, micOsOf } from "./mic-pure.ts"

test("micFaultOf maps DOMException names", () => {
  for (const n of ["NotAllowedError", "SecurityError"]) assert.equal(micFaultOf(n), "denied")
  for (const n of ["NotFoundError", "OverconstrainedError"]) assert.equal(micFaultOf(n), "missing")
  for (const n of ["NotReadableError", "AbortError"]) assert.equal(micFaultOf(n), "busy")
  for (const n of ["TypeError", "", undefined]) assert.equal(micFaultOf(n), "other")
})

test("only a busy device is retried", () => {
  assert.equal(isMicRetryable("NotReadableError"), true)
  assert.equal(isMicRetryable("AbortError"), true)
  assert.equal(isMicRetryable("NotAllowedError"), false)
  assert.equal(isMicRetryable(undefined), false)
})

test("errorNameOf reads a name from anything thrown", () => {
  assert.equal(errorNameOf(new TypeError("x")), "TypeError")
  assert.equal(errorNameOf({ name: "NotFoundError" }), "NotFoundError")
  assert.equal(errorNameOf("boom"), undefined)
  assert.equal(errorNameOf(null), undefined)
})

test("micOsOf", () => {
  assert.equal(micOsOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), "mac")
  assert.equal(micOsOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/120"), "windows")
  assert.equal(micOsOf("Mozilla/5.0 (X11; Linux x86_64)"), "other")
})

test("denied copy, per os and language", () => {
  assert.equal(micFaultText("denied", "mac", "en"), "Kun is not allowed to use the microphone. Allow it in System Settings, Privacy & Security, Microphone.")
  assert.equal(micFaultText("denied", "mac", "ar"), "كن غير مسموح له باستخدام الميكروفون. اسمح به من إعدادات النظام، الخصوصية والأمان، الميكروفون.")
  assert.equal(micFaultText("denied", "windows", "en"), "Kun is not allowed to use the microphone. Allow it in Settings, Privacy & security, Microphone.")
  assert.equal(micFaultText("denied", "windows", "ar"), "كن غير مسموح له باستخدام الميكروفون. اسمح به من الإعدادات، الخصوصية والأمان، الميكروفون.")
  assert.equal(micFaultText("denied", "other", "en"), "Kun is not allowed to use the microphone. Allow it in the system's privacy settings.")
  assert.equal(micFaultText("denied", "other", "ar"), "كن غير مسموح له باستخدام الميكروفون. اسمح به من إعدادات الخصوصية في النظام.")
})

test("missing, busy, no_sound copy is the same on every os", () => {
  for (const os of ["mac", "windows", "other"] as const) {
    assert.equal(micFaultText("missing", os, "en"), "No microphone was found. Plug one in or check the sound settings.")
    assert.equal(micFaultText("missing", os, "ar"), "لم يُعثر على ميكروفون. وصّل واحداً أو تحقق من إعدادات الصوت.")
    assert.equal(micFaultText("busy", os, "en"), "Another app is using the microphone. Close it and try again.")
    assert.equal(micFaultText("busy", os, "ar"), "تطبيق آخر يستخدم الميكروفون. أغلقه وحاول مرة أخرى.")
    assert.equal(micFaultText("no_sound", os, "en"), "The microphone gives no sound. Check that it is not muted and that it is the selected input.")
    assert.equal(micFaultText("no_sound", os, "ar"), "الميكروفون لا يعطي صوتاً. تأكد أنه غير مكتوم وأنه المدخل المحدد.")
  }
})

test("other names the error, or drops the parentheses", () => {
  assert.equal(micFaultText("other", "mac", "en", "TypeError"), "The microphone could not be opened (TypeError).")
  assert.equal(micFaultText("other", "mac", "ar", "TypeError"), "تعذّر فتح الميكروفون (TypeError).")
  assert.equal(micFaultText("other", "mac", "en"), "The microphone could not be opened.")
  assert.equal(micFaultText("other", "windows", "ar"), "تعذّر فتح الميكروفون.")
})
