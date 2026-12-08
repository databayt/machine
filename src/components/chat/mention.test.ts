// node --test src/components/chat/mention.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { MediaItem } from "../media/types.ts"
import { withReferences, fromCrm, fromPath, fromRepo } from "./attach.ts"
import {
  buildRepoPicks,
  clonePath,
  isFileTag,
  mergeByUrl,
  mergeCrm,
  scopeOf,
  shortReason,
  type CrmHit,
  type CrmPart,
  type CrmRead,
  type Source,
  dirsOf,
  filterAssets,
  insertTag,
  isPathQuery,
  localRefs,
  maskTags,
  mentionContext,
  mentionEntries,
  mergeDirs,
  parseTags,
  protectTags,
  removeMention,
  tagAttachments,
  type PathMatch,
} from "./mention-pure.ts"

const ctx = (text: string, caret = text.length) => mentionContext(text, caret)

test("the context: at the start, after a space, after a bracket or a quote", () => {
  assert.deepEqual(ctx("@~/mac"), { start: 0, fragment: "~/mac", quoted: false })
  assert.deepEqual(ctx("look at @src/co"), { start: 8, fragment: "src/co", quoted: false })
  assert.deepEqual(ctx("(@~/"), { start: 1, fragment: "~/", quoted: false })
  assert.deepEqual(ctx('"@a'), { start: 1, fragment: "a", quoted: false })
  assert.deepEqual(ctx("@"), { start: 0, fragment: "", quoted: false })
  assert.deepEqual(ctx("line one\n@x"), { start: 9, fragment: "x", quoted: false })
})

test("an address or a word with an at-sign is not a tag", () => {
  assert.equal(ctx("mail me at a@b.com"), null)
  assert.equal(ctx("a@b"), null)
  assert.equal(ctx("user@host:~/x"), null)
  assert.equal(ctx("@a b"), null) // a space ended it
  assert.deepEqual(parseTags("write to a@b.com now"), [])
})

test("a path with spaces is quoted, and the context works inside the open quote", () => {
  assert.deepEqual(ctx('@"~/My Fi'), { start: 0, fragment: "~/My Fi", quoted: true })
  assert.deepEqual(ctx('see @"~/My Files/a.pdf" and'), null) // closed before the caret
  const closed = 'see @"~/My Files/a.pdf" and'
  assert.deepEqual(ctx(closed, closed.indexOf('" and')), { start: 4, fragment: "~/My Files/a.pdf", quoted: true }) // the caret is still inside
  assert.deepEqual(ctx('see @"~/My Files/', 17), { start: 4, fragment: "~/My Files/", quoted: true })
})

test("Arabic text around a tag", () => {
  assert.deepEqual(ctx("افتح @~/مستندات/"), { start: 5, fragment: "~/مستندات/", quoted: false })
  const t = "راجع @~/a/b.md، ثم أصلح"
  assert.deepEqual(parseTags(t).map((x) => x.path), ["~/a/b.md"])
  assert.equal(ctx("كلمة@x"), null)
})

test("tags: all of them, with offsets, trailing punctuation left out", () => {
  const text = "compare @~/a/x.ts, @src/b.ts; and @\"~/My Files/c.pdf\"."
  const tags = parseTags(text)
  assert.deepEqual(tags.map((x) => x.path), ["~/a/x.ts", "src/b.ts", "~/My Files/c.pdf"])
  assert.equal(text.slice(tags[0]!.start, tags[0]!.end), "@~/a/x.ts")
  assert.equal(text.slice(tags[2]!.start, tags[2]!.end), '@"~/My Files/c.pdf"')
  for (const [raw, path] of [["see @a/b.", "a/b"], ["(@a/b)", "a/b"], ["@a/b!?", "a/b"], ["@a/b،", "a/b"], ["@a/b؟", "a/b"], ["@a/b؛", "a/b"], ["@a/b:", "a/b"]]) {
    assert.equal(parseTags(raw!)[0]?.path, path, raw)
  }
  assert.deepEqual(parseTags("just @ alone"), [])
  assert.deepEqual(parseTags('@"unclosed path'), [])
  assert.equal(parseTags("@~/a.ts.")[0]?.path, "~/a.ts")
})

test("masking keeps offsets; no word inside a tag survives for the readers of the words", () => {
  const text = "edit @~/video/edit/clip.mp4 now"
  const m = maskTags(text)
  assert.equal(m.length, text.length)
  assert.ok(!m.includes("video"))
  assert.equal(m.replace(/\s+/g, " "), "edit now")
  assert.equal(maskTags("no tags here"), "no tags here")
})

test("refine keeps tags as they are", () => {
  const p = protectTags("tidy @~/a/b.md and @src/c.ts")
  assert.ok(!p.text.includes("@"))
  assert.equal(p.restore(p.text), "tidy @~/a/b.md and @src/c.ts")
  assert.equal(p.restore("Please tidy ⟦1⟧ now"), "Please tidy @src/c.ts now @~/a/b.md")
  assert.equal(protectTags("plain").restore("plain!"), "plain!")
})

test("insert: a folder goes on, a file ends with a space, quotes for spaces", () => {
  const c = ctx("look @~/ma")!
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/machine/", false), { text: "look @~/machine/", caret: 16 })
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/machine/", true), { text: "look @~/machine/ ", caret: 17 })
  assert.deepEqual(insertTag("look @~/ma", c, 10, "~/a.ts", true), { text: "look @~/a.ts ", caret: 13 })
  // a space already follows: none is added, the caret steps over it
  const mid = "look @~/ma now"
  assert.deepEqual(insertTag(mid, ctx(mid, 10)!, 10, "~/a.ts", true), { text: "look @~/a.ts now", caret: 13 })
  // spaces in the path
  assert.deepEqual(insertTag("@~/My", ctx("@~/My")!, 5, "~/My Files/", false), { text: '@"~/My Files/', caret: 13 })
  assert.deepEqual(insertTag('@"~/My Fi', ctx('@"~/My Fi')!, 9, "~/My Files/a.pdf", true), { text: '@"~/My Files/a.pdf" ', caret: 20 })
  // an already closed quote after the caret is replaced
  const q = '@"~/My Fi" go'
  assert.equal(insertTag(q, ctx(q, 9)!, 9, "~/My Files/a.pdf", true).text, '@"~/My Files/a.pdf" go')
})

test("several tags in one message resolve to attachments; a missing one is plain text", () => {
  const found: (PathMatch | null)[] = [
    { path: "/Users/a/machine/", shown: "~/machine/", dir: true },
    null,
    { path: "/Users/a/notes.md", shown: "~/notes.md", dir: false },
  ]
  const att = tagAttachments(found)
  assert.deepEqual(att.map((a) => [a.kind, a.ref]), [["folder", "/Users/a/machine"], ["file", "/Users/a/notes.md"]])
  assert.deepEqual(dirsOf(att), ["/Users/a/machine"])
  const sent = withReferences("read @~/machine/ @~/nope", att)
  assert.ok(sent.startsWith("read @~/machine/ @~/nope"))
  assert.deepEqual(localRefs(sent), ["/Users/a/machine", "/Users/a/notes.md"])
  assert.deepEqual(localRefs("no refs"), [])
  assert.deepEqual(localRefs(withReferences("x", [{ key: "k", kind: "link", title: "t", ref: "https://x.y" }])), [])
  assert.deepEqual(localRefs(withReferences("x", [fromPath("C:\\Users\\a\\f.txt")])), ["C:\\Users\\a\\f.txt"])
})

test("a chat keeps its folders: merged, deduplicated, capped", () => {
  let d = mergeDirs([], ["/a", "/b"])
  d = mergeDirs(d, ["/b", "/c"])
  assert.deepEqual(d, ["/a", "/b", "/c"])
  assert.deepEqual(mergeDirs(d, undefined), d)
  assert.equal(mergeDirs([], Array.from({ length: 30 }, (_, i) => `/d${i}`)).length, 20)
  assert.equal(mergeDirs(Array.from({ length: 20 }, (_, i) => `/d${i}`), ["/new"]).at(-1), "/new")
})

const asset = (id: string, en: string, ar: string, kind = "image", thumb = ""): MediaItem => ({ id, kind, title_en: en, title_ar: ar, thumb, url: `https://cdn/${id}`, width: 1, height: 1, duration: 0, lang: "" })
const lib = [
  asset("a1", "School courtyard", "فناء المدرسة", "image", "t1"),
  asset("a2", "Admission film", "فيديو القبول", "video"),
  asset("a3", "Logo", "الشعار"),
  asset("a4", "x4", ""),
  asset("a5", "x5", ""),
  asset("a6", "x6", ""),
  ...Array.from({ length: 12 }, (_, i) => asset(`b${i}`, `Banner ${i}`, `لافتة ${i}`)),
]

test("assets: a bare @ gives five, a word filters in both languages with the Arabic folding, eight at most", () => {
  assert.equal(filterAssets(lib, "").length, 5)
  assert.deepEqual(filterAssets(lib, "court").map((a) => a.id), ["a1"])
  assert.deepEqual(filterAssets(lib, "فناء").map((a) => a.id), ["a1"])
  assert.deepEqual(filterAssets(lib, "المدرسه").map((a) => a.id), ["a1"]) // taa marbuta folded, the article dropped
  assert.deepEqual(filterAssets(lib, "الشعار").map((a) => a.id), ["a3"])
  assert.deepEqual(filterAssets(lib, "a2").map((a) => a.id), ["a2"]) // by id
  assert.equal(filterAssets(lib, "banner").length, 8)
  assert.equal(filterAssets(lib, "لافتة").length, 8)
  assert.deepEqual(filterAssets(null, "x"), [])
  assert.deepEqual(filterAssets([], ""), [])
})

test("a path query gives files only", () => {
  for (const q of ["~/x", "/usr", "./a", "../b", "src/co", "a/b"]) {
    assert.equal(isPathQuery(q), true, q)
    assert.deepEqual(filterAssets(lib, q), [], q)
  }
  assert.equal(isPathQuery("court"), false)
  const files: PathMatch[] = [{ path: "/h/a/", shown: "~/a/", dir: true }]
  const rows = mentionEntries({ fragment: "~/", files, assets: lib, isAr: false })
  assert.ok(rows.every((r) => r.group === 4))
})

test("the menu's groups: a bare @ is the repo's files (six at most) then Places; a word adds places, repos and assets", () => {
  const files: PathMatch[] = [{ path: "/r/src/", shown: "src/", dir: true }, { path: "/r/a.md", shown: "a.md", dir: false }]
  const bare = mentionEntries({ fragment: "", files, assets: lib, isAr: false })
  // no "~/" row and no assets on a bare @: Home is a place
  assert.deepEqual(bare.map((r) => r.group), [4, 4, 6, 6, 6, 6, 6])
  assert.deepEqual([bare[0]!.dir, bare[0]!.complete, bare[1]!.dir, bare[1]!.complete], [true, false, false, true])
  const many: PathMatch[] = Array.from({ length: 9 }, (_, i) => ({ path: `/r/f${i}`, shown: `f${i}`, dir: false }))
  assert.equal(mentionEntries({ fragment: "", files: many, assets: null, isAr: false }).filter((r) => r.group === 4).length, 6)
  const word = mentionEntries({ fragment: "court", files: [], assets: lib, isAr: false })
  assert.deepEqual(word.map((r) => [r.kind, r.group, r.title, r.hint, r.thumb]), [["asset", 5, "School courtyard", "Image", "t1"]])
  const ar = mentionEntries({ fragment: "القبول", files: null, assets: lib, isAr: true })
  assert.deepEqual(ar.map((r) => [r.title, r.hint]), [["فيديو القبول", "فيديو"]])
  assert.equal(mentionEntries({ fragment: "x", files: [], assets: [], isAr: false }).some((r) => r.group === 5), false)
  // inside a folder: "This folder" ends the tag, the rest go on
  const inside = mentionEntries({ fragment: "~/r/", files, assets: lib, isAr: false })
  assert.deepEqual([inside[0]!.title, inside[0]!.complete, inside[0]!.value], ["This folder", true, "~/r/"])
  assert.equal(mentionEntries({ fragment: "~/r/", files: [], assets: null, isAr: false }).length, 0)
})

const sources: Source[] = [
  { id: "home", name: "Home", kind: "disk" },
  { id: "disk", name: "Computer", kind: "disk" },
  { id: "drive", name: "Google Drive", kind: "cloud" },
  { id: "archive", name: "Company", kind: "cloud" },
]

test("places: Home, This computer, each cloud drive present, Repos, CDN, CRM, each with its prefix", () => {
  const bare = mentionEntries({ fragment: "", files: null, assets: null, sources, isAr: false })
  assert.deepEqual(bare.map((r) => r.value), ["~/", "/", "drive:", "archive:", "repo:", "cdn:", "crm:"])
  assert.deepEqual(bare.map((r) => r.title), ["Home", "This computer", "Google Drive", "Company Drive archive", "Repos", "CDN", "CRM"])
  assert.ok(bare.every((r) => r.kind === "place" && !r.complete && r.dir))
  // no source list (an older app): Home and This computer, and the three inside places
  assert.deepEqual(mentionEntries({ fragment: "", files: null, assets: null, sources: null, isAr: false }).map((r) => r.value), ["~/", "/", "repo:", "cdn:", "crm:"])
  const ar = mentionEntries({ fragment: "", files: null, assets: null, sources, isAr: true })
  assert.deepEqual(ar.slice(0, 3).map((r) => r.title), ["المجلد الرئيسي", "هذا الجهاز", "قوقل درايف"])
  // picking a place writes its prefix and the menu goes on
  const c = ctx("@")!
  assert.deepEqual(insertTag("@", c, 1, "drive:", false), { text: "@drive:", caret: 7 })
  assert.deepEqual(insertTag("@", c, 1, "~/", false), { text: "@~/", caret: 3 })
})

test("a word names places in English and Arabic; it never searches the CRM or a cloud drive", () => {
  const ids = (f: string) => mentionEntries({ fragment: f, files: [], assets: null, sources, isAr: false }).filter((r) => r.kind === "place").map((r) => r.id)
  assert.deepEqual(ids("google"), ["drive"])
  assert.deepEqual(ids("درايف"), ["drive", "archive"])
  assert.deepEqual(ids("crm"), ["crm"])
  assert.deepEqual(ids("العملاء"), ["crm"])
  assert.deepEqual(ids("zzz"), [])
  assert.deepEqual(ids("hom"), ["home"])
  // a word gives no CRM record and no cloud file row on its own
  const rows = mentionEntries({ fragment: "ahmed", files: [], assets: null, sources, isAr: false })
  assert.ok(rows.every((r) => r.kind !== "record" && r.group !== 8))
})

test("prefixes: repo:, cdn:, crm: and a cloud drive that exists; C:\\ is not one", () => {
  assert.deepEqual(scopeOf("repo:hog"), { kind: "repo", q: "hog" })
  assert.deepEqual(scopeOf("cdn:"), { kind: "cdn", q: "" })
  assert.deepEqual(scopeOf("crm:ahmed al"), { kind: "crm", q: "ahmed al" })
  assert.deepEqual(scopeOf("drive:My Drive/con", ["drive"]), { kind: "cloud", id: "drive", q: "My Drive/con" })
  assert.equal(scopeOf("drive:x", []), null)
  assert.equal(scopeOf("C:\\Users"), null)
  assert.equal(scopeOf("note:"), null)
  assert.equal(scopeOf("~/x"), null)
})

test("tags accept the prefixes; a bare prefix, a word with a colon and an address stay plain text", () => {
  assert.deepEqual(parseTags("see @repo:hogwarts and @crm: now").map((t) => t.path), ["repo:hogwarts", "crm:"])
  assert.deepEqual(parseTags('@"drive:My Drive/a b.pdf" ok').map((t) => t.path), ["drive:My Drive/a b.pdf"])
  assert.deepEqual(parseTags("note: this and a@b.c").map((t) => t.path), [])
  assert.equal(mentionContext("@crm:ah", 7)?.fragment, "crm:ah")
  assert.equal(mentionContext("@repo:", 6)?.fragment, "repo:")
  // masked for the readers of the words, an open quote too
  assert.equal(maskTags("hi @crm: x").trim().replace(/\s+/g, " "), "hi x")
  assert.equal(maskTags('say @"crm:Ahmed Al').trim(), "say")
  assert.equal(maskTags('say @"~/a b.pdf" now').replace(/\s+/g, " "), "say now")
  // these go to Rust; the prefixes never do
  assert.equal(isFileTag("crm:"), false)
  assert.equal(isFileTag("repo:hogwarts"), false)
  assert.equal(isFileTag("cdn:logo"), false)
  assert.equal(isFileTag("drive:"), false)
  assert.equal(isFileTag("drive:My Drive/a.pdf"), true)
  assert.equal(isFileTag("src/a.ts"), true)
  assert.equal(parseTags("@a/b:")[0]?.path, "a/b") // an ordinary colon still ends a sentence
})

test("repos: the Repos tab's key, title and url; a clone's folder when it is here; at most four on a word", () => {
  const org = [{ name: "hogwarts", url: "https://github.com/databayt/hogwarts" }, { name: "mkan", url: "" }, { name: "kun", url: "" }]
  const picks = buildRepoPicks({ org, refs: [{ repo: "shadcn-ui/ui", url: "https://github.com/shadcn-ui/ui" }], local: new Set(["hogwarts"]), root: "/Users/a/repos" })
  assert.deepEqual(picks[0], { key: "databayt/hogwarts", title: "databayt/hogwarts", url: "https://github.com/databayt/hogwarts", local: "/Users/a/repos/hogwarts" })
  assert.deepEqual(picks[1], { key: "databayt/mkan", title: "databayt/mkan", url: "https://github.com/databayt/mkan" })
  assert.deepEqual(picks[3], { key: "shadcn-ui/ui", title: "shadcn-ui/ui", url: "https://github.com/shadcn-ui/ui" })
  assert.equal(clonePath("C:\\repos", "x"), "C:\\repos\\x")
  assert.deepEqual(buildRepoPicks({ org: null, fallback: ["hogwarts"], local: null, root: null }).map((p) => p.key), ["databayt/hogwarts"])
  const rows = mentionEntries({ fragment: "hog", files: [], assets: null, repos: picks, isAr: false })
  assert.deepEqual(rows.map((r) => [r.kind, r.group, r.id, r.hint]), [["repo", 7, "databayt/hogwarts", "/Users/a/repos/hogwarts"]])
  const lots = Array.from({ length: 9 }, (_, i) => ({ key: `databayt/app${i}`, title: `databayt/app${i}`, url: "u" }))
  assert.equal(mentionEntries({ fragment: "app", files: [], assets: null, repos: lots, isAr: false }).length, 4)
  assert.equal(mentionEntries({ fragment: "repo:", files: [], assets: null, repos: lots, isAr: false }).length, 9)
  assert.deepEqual(mentionEntries({ fragment: "repo:", files: [], assets: null, repos: null, isAr: false }).map((e) => [e.kind, e.title, e.group]), [["note", "Reading the repos…", 7]])
  assert.deepEqual(mentionEntries({ fragment: "repo:", files: [], assets: null, repos: [], isAr: false }), [])
  assert.equal(mentionEntries({ fragment: "repo:app3", files: [], assets: null, repos: lots, isAr: false })[0]!.id, "databayt/app3")
  // picking a repo attaches fromRepo, and a local clone counts as a folder for dirs
  const att = fromRepo(picks[0]!)
  assert.deepEqual(dirsOf([att, fromRepo(picks[1]!)]), ["/Users/a/repos/hogwarts"])
})

test("cdn: filtered like assets, eight at most; with no repo the three libraries merge by url", () => {
  const rows = mentionEntries({ fragment: "cdn:banner", files: null, assets: lib, isAr: false })
  assert.equal(rows.length, 8)
  assert.ok(rows.every((r) => r.kind === "asset"))
  assert.deepEqual(mentionEntries({ fragment: "cdn:court", files: null, assets: lib, isAr: false }).map((r) => r.id), ["a1"])
  assert.equal(mentionEntries({ fragment: "cdn:", files: null, assets: lib, isAr: false }).length, 8)
  assert.deepEqual(mergeByUrl([[lib[0]!, lib[1]!], [lib[1]!, lib[2]!]]).map((a) => a.id), ["a1", "a2", "a3"])
})

const hit = (id: string, name: string, repo = "hogwarts", sub = "leads", stage = "NEW"): CrmHit => ({ id, name, stage, repo, sub })

test("crm: records, one note when there is nothing to pick, a reason when it cannot be read", () => {
  const rows = mentionEntries({ fragment: "crm:ah", files: null, assets: null, crm: { state: "ok", rows: [hit("1", "Ahmed Baha"), hit("2", "Ahlam", "mkan", "deals", "WON")] }, isAr: false })
  assert.deepEqual(rows.map((r) => [r.kind, r.group, r.title, r.hint]), [["record", 8, "Ahmed Baha", "hogwarts · NEW"], ["record", 8, "Ahlam", "mkan · WON"]])
  const note = (crm: CrmRead) => mentionEntries({ fragment: "crm:x", files: null, assets: null, crm, isAr: false })
  assert.deepEqual(note({ state: "short" }).map((r) => [r.kind, r.title]), [["note", "Type 2 letters to search the CRM"]])
  assert.deepEqual(note({ state: "error", reason: "kun is offline" }).map((r) => [r.kind, r.title]), [["note", "The CRM cannot be read: kun is offline"]])
  assert.equal(note({ state: "ok", rows: [] })[0]!.kind, "note")
  assert.deepEqual(mentionEntries({ fragment: "crm:", files: null, assets: null, crm: null, isAr: false }), [])
  // eight at most, and the Arabic note
  const nine = Array.from({ length: 12 }, (_, i) => hit(String(i), `n${i}`))
  assert.equal(note({ state: "ok", rows: nine }).length, 8)
  assert.equal(mentionEntries({ fragment: "crm:x", files: null, assets: null, crm: { state: "short" }, isAr: true })[0]!.title, "اكتب حرفين للبحث في العملاء")
})

test("crm reads: a record once, eight at most; a reason only when every read failed; the detail line is never kept", () => {
  const ok = (...hits: CrmHit[]): CrmPart => ({ ok: true, hits })
  const bad: CrmPart = { ok: false, reason: "kun is offline" }
  const m = mergeCrm([ok(hit("1", "A")), ok(hit("1", "A", "hogwarts", "deals")), ok(hit("1", "A", "mkan")), bad])
  assert.deepEqual(m.rows.map((r) => `${r.repo}:${r.id}`), ["hogwarts:1", "mkan:1"])
  assert.equal(m.reason, null)
  assert.equal(mergeCrm([bad, bad]).reason, "kun is offline")
  assert.equal(mergeCrm([bad, ok()]).reason, null)
  assert.equal(mergeCrm(Array.from({ length: 3 }, (_, k) => ok(...Array.from({ length: 5 }, (_, i) => hit(`${k}-${i}`, "x"))))).rows.length, 8)
  assert.deepEqual(Object.keys(hit("1", "A")).sort(), ["id", "name", "repo", "stage", "sub"])
  assert.equal(shortReason(new Error("boom\nsecond line")), "boom")
  assert.equal(shortReason(new Error("x".repeat(200))).length, 60)
  assert.equal(shortReason(undefined), "unreadable")
})

test("a picked record is its name and id only, in one line; a name with a dash or a newline is tidied", () => {
  const a = fromCrm({ id: "r1", name: "Ahmed\nAl — Baha" }, "hogwarts", "leads")
  assert.deepEqual([a.kind, a.title, a.ref, a.key], ["crm", "Ahmed Al - Baha", "CRM record r1 (hogwarts leads)", "crm:hogwarts:r1"])
  assert.ok(!/@|\+?\d{6}/.test(a.ref))
})

test("cloud files: a drive file attaches by its absolute path; an archive item by rclone and never as a folder", () => {
  const found: PathMatch[] = [
    { path: "/Users/a/Library/CloudStorage/GoogleDrive-x/My Drive/a b.pdf", shown: "drive:My Drive/a b.pdf", dir: false },
    { path: "/Users/a/Library/CloudStorage/GoogleDrive-x/My Drive/Docs", shown: "drive:My Drive/Docs/", dir: true },
    { path: "hidrive:archive/hogwarts/a.pdf", shown: "archive:hogwarts/a.pdf", dir: false },
    { path: "hidrive:archive/hogwarts/", shown: "archive:hogwarts/", dir: true },
  ]
  const att = tagAttachments(found)
  assert.deepEqual(att.map((a) => a.kind), ["file", "folder", "cloud", "cloud"])
  assert.equal(att[2]!.ref, "hidrive:archive/hogwarts/a.pdf (company Drive: read it with rclone cat, or rclone copy to a temporary folder)")
  assert.deepEqual(dirsOf(att), ["/Users/a/Library/CloudStorage/GoogleDrive-x/My Drive/Docs"])
  const sent = withReferences("read these", att)
  assert.equal(localRefs(sent).length, 4) // the seat notice covers the archive too
  assert.ok(localRefs(sent).some((r) => r.startsWith("hidrive:archive/")))
  // quoted tag for a path with spaces
  assert.deepEqual(insertTag("@drive:My", ctx("@drive:My")!, 9, "drive:My Drive/a b.pdf", true), { text: '@"drive:My Drive/a b.pdf" ', caret: 26 })
  // cloud rows are path rows
  const rows = mentionEntries({ fragment: "drive:My Drive/", files: [found[1]!], assets: null, sources, isAr: false })
  assert.deepEqual(rows.map((r) => [r.kind, r.group]), [["path", 4], ["path", 4]])
})

test("after an asset is picked the typed @word is gone, with no double space", () => {
  const r = (text: string) => {
    const c = ctx(text)!
    return removeMention(text, c, text.length)
  }
  assert.deepEqual(r("see @cour"), { text: "see", caret: 3 })
  assert.deepEqual(removeMention("see @cour now", ctx("see @cour now", 9)!, 9), { text: "see now", caret: 4 })
  assert.deepEqual(r("@cour"), { text: "", caret: 0 })
  assert.deepEqual(removeMention("@cour now", ctx("@cour now", 5)!, 5), { text: "now", caret: 0 })
  assert.deepEqual(removeMention('see @"My ph" now', ctx('see @"My ph" now', 11)!, 11), { text: "see now", caret: 4 })
  assert.deepEqual(removeMention("a\n@x", ctx("a\n@x")!, 4), { text: "a\n", caret: 2 })
})
