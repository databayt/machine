import assert from "node:assert/strict"
import { test } from "node:test"

import { schoolName } from "./school-name.ts"

test("an Arabic message says the Arabic name", () => {
  const said: Record<string, string> = {
    "Khartoum International School Alfayha branch": "مدارس الخرطوم انترناشونل",
    "Khartoum international high schools مدارس الخرطوم العالمية العليا": "مدارس الخرطوم العالمية العليا",
    "مدارس المعلم _بورتسودان": "مدارس المعلم بورتسودان",
    "مدراس البيارق الخاصة": "مدارس البيارق الخاصة",
    "اكاديمية السيسي الدامر": "أكاديمية السيسي الدامر",
    "Unity High School": "Unity High School",
    "مدارس Cambridge الدولية": "مدارس Cambridge الدولية",
    "Khartoum School for Girls Bahri branch": "Khartoum School for Girls Bahri branch",
  }
  for (const [raw, name] of Object.entries(said)) assert.equal(schoolName(raw, "ar"), name)
})

test("an English message only loses the branch", () => {
  assert.equal(schoolName("Khartoum International School Alfayha branch", "en"), "Khartoum International School")
})
