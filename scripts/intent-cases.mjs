// Records what the page's gate answers, for the Rust reader to match exactly (src/components/intent/rust_test.rs).
//   node scripts/intent-cases.mjs
// The texts come from the gate's, the task's and the hint's own tests, the labelled category cases and the formulas'
// trigger phrases. Never from the prompt ledger: this repository is public.
import { readFileSync, writeFileSync } from "node:fs"

import { matchSkills, tokenize } from "../src/components/chat/keywords.ts"
import { EMPTY_VOCAB, correct, runGate } from "../src/components/gate/pure.ts"
import { buildTask, saneCategories } from "../src/components/gate/task.ts"
import { VOCAB } from "../src/components/gate/vocab.fixture.ts"

const dir = new URL("../src/components/", import.meta.url)
const read = (p) => readFileSync(new URL(p, dir), "utf8")
const packs = JSON.parse(read("gate/packs.fixture.json"))
const categories = saneCategories(JSON.parse(read("gate/categories.fixture.json")))

const item = (name, keywords, description = "") => ({ id: `skill:${name}`, name, title: name, description, keywords, dependencies: [] })
const catalog = [
  { ...item("tech", []), id: "pack:tech", dependencies: ["skill:build", "skill:check", "skill:fix"] },
  { ...item("video", []), id: "pack:video", dependencies: ["skill:edit", "skill:produce"] },
  item("build", ["build", "does it build"]),
  item("check", ["check", "is it green"]),
  item("fix", ["fix the errors", "lint is failing"]),
  item("edit", ["rough cut", "مونتاج"], "Edit video. Triggers on: make a reel, add captions, قص الفيديو"),
  item("produce", ["make a video", "فيديو تعريفي"]),
  item("pricing", ["price for a school", "عرض سعر"]),
]

const texts = new Set()
for (const f of ["gate/pure.test.ts", "gate/task.test.ts", "intent/pure.test.ts"])
  for (const m of read(f).matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    const t = JSON.parse(`"${m[1].replace(/\\'/g, "'")}"`)
    if (/\s/.test(t.trim()) && t.length <= 400) texts.add(t)
  }
for (const c of JSON.parse(read("gate/categories.cases.json"))) texts.add(c.text)
for (const p of packs) for (const f of p.formulas) for (const t of [f.triggers.en[0], f.triggers.ar[0]]) if (t) texts.add(t)
// Where JavaScript and Rust could part: marks, tatweel, decomposed letters, emoji, other digits, case that changes length.
for (const t of ["", " ", "أضِفْ زِرًّا في الصفحة", "الفيـــديو وبالفيديو", "café login page", "fix 🎬 the login 🎬 page", "PROMT Promt promt", "قيمة ٣٠٠ طالب", "İstanbul fix the page", "𝒜dd a button now", "don't log in", "fix\tthe\nlogin page"]) texts.add(t)

const cases = []
let n = 0
for (const raw of texts) {
  const k = n++
  // The settings rotate with the text, so every one meets many texts without multiplying the file.
  const i = {
    raw,
    source: k % 7 === 0 ? "voice" : "typed",
    selectedDept: ["tech", "sales", "video", "support"][k % 4],
    repo: [null, "machine", "hogwarts"][k % 3],
    hidden: k % 5 === 0 ? ["build"] : [],
    attachments: k % 6 === 0 ? ["page.tsx"] : [],
    learned: k % 2 === 0,
  }
  const vocab = i.learned ? VOCAB : EMPTY_VOCAB
  const gate = runGate({ raw, source: i.source, selectedDept: i.selectedDept, packs, vocab, catalog, hidden: i.hidden, repo: i.repo })
  const task = buildTask(gate, { id: "case", refined: null, categories, selectedDept: i.selectedDept, attachments: i.attachments.length ? i.attachments : undefined })
  cases.push({ in: i, gate, task, tokens: tokenize(raw), correct: correct(raw, VOCAB), skills: matchSkills(raw, catalog, i.selectedDept, i.hidden) })
}

const rows = cases.map((c) => JSON.stringify(c)).join(",\n")
writeFileSync(new URL("intent/parity.fixture.json", dir), `{"vocab":${JSON.stringify(VOCAB)},\n"catalog":${JSON.stringify(catalog)},\n"cases":[\n${rows}\n]}\n`)
console.log(`${cases.length} cases`)
