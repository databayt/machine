// gabriel — which open sprint task a message is about. Deterministic and strict: a wrong link is worse than none.
// Pure: no React, no IPC, no model (node --test src/components/gabriel/sprint-pure.test.ts).
import { issueRefOf } from "../chat/focus.ts"
import { normWord, tokenize } from "../chat/keywords.ts"
import type { SprintTask } from "../pack/types.ts"

/** Sprint states that mean the work is over (the same two as chat/focus.ts). */
const OVER = new Set(["done", "closed"])
/** A task needs this many distinctive words in common with the text. */
export const MIN_SHARED = 2
/** And this many more than the runner-up: a tie, or one word of lead, is no match. */
export const MIN_MARGIN = 2

const FULL_REF = /databayt\/[A-Za-z0-9._-]+#\d{1,9}/g
const SHORT_REF = /(?<![A-Za-z0-9._/-])([A-Za-z0-9._-]+)#(\d{1,9})\b/g
const BARE_REF = /(?<![A-Za-z0-9._/-])#(\d{1,9})\b/g

/** Words that say nothing about WHICH task: function words, everyday verbs and nouns, department and repo names. */
const IGNORED = new Set(
  [
    // English function words
    "the", "and", "for", "with", "from", "into", "onto", "about", "this", "that", "these", "those", "there", "here", "have", "has", "had", "are", "was", "were", "been", "being",
    "you", "your", "our", "their", "them", "they", "his", "her", "its", "who", "what", "when", "where", "why", "how", "which", "can", "could", "should", "would", "will", "shall",
    "may", "might", "must", "not", "but", "all", "any", "some", "more", "most", "very", "just", "also", "than", "then", "now", "today", "tomorrow", "please", "again", "per",
    // generic verbs
    "fix", "make", "add", "create", "write", "update", "send", "get", "set", "run", "use", "check", "build", "show", "find", "look", "see", "need", "want", "help", "work",
    "start", "open", "close", "change", "remove", "delete", "draft", "prepare", "try", "put", "take", "give", "let", "tell", "ask", "do", "does", "did", "done",
    // generic nouns
    "list", "page", "task", "issue", "thing", "stuff", "message", "item", "new", "old", "one", "way", "time", "day",
    // departments and repos
    "sales", "tech", "video", "image", "marketing", "business", "support", "rnd", "catalog", "hogwarts", "kun", "mkan", "souq", "shifa", "machine", "databayt", "codebase",
    "shadcn", "radix", "balqalam", "app", "web",
    // Arabic function words, generic verbs and politeness
    "على", "الى", "إلى", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "الذين", "كل", "ثم", "أو", "او", "هل", "كيف", "لماذا", "ماذا", "متى", "أين", "نحن", "انا", "أنا",
    "اصلح", "أصلح", "اعمل", "ارسل", "أرسل", "اكتب", "حدث", "حدّث", "اضف", "أضف", "انشئ", "أنشئ", "جهز", "جهّز", "ابدأ", "ابدا", "افتح", "ساعد", "اريد", "أريد", "ابغى", "فضلك", "سمحت", "رسالة", "قائمة", "صفحة", "مهمة",
  ].map(normWord),
)

/** A light singular: schools to school, quotes to quote. Words of four letters or fewer stay as they are. */
const stem = (w: string): string => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)

/** The distinctive words of a text: normalised, singular, three letters or more, not a number and not an ignored word. */
export function distinctiveWords(text: string): Set<string> {
  const out = new Set<string>()
  for (const t of tokenize(text)) {
    const w = stem(t.norm)
    if (w.length >= 3 && !/^\p{N}+$/u.test(w) && !IGNORED.has(w) && !IGNORED.has(t.norm)) out.add(w)
  }
  return out
}

/** The issue references a text names, as `databayt/<repo>#<n>`; a bare `#n` stays as `#n`. */
function refsIn(text: string): string[] {
  const refs: string[] = []
  const covered: [number, number][] = []
  for (const m of text.matchAll(FULL_REF)) {
    refs.push(m[0])
    covered.push([m.index, m.index + m[0].length])
  }
  for (const m of text.matchAll(SHORT_REF)) {
    if (m[1] !== "databayt" && !covered.some(([a, b]) => m.index >= a && m.index < b)) refs.push(`databayt/${m[1]}#${m[2]}`)
  }
  for (const m of text.matchAll(BARE_REF)) refs.push(`#${m[1]}`)
  return refs
}

/** A task the words may match: it has an issue, is not private and is not over. */
const matchable = (t: SprintTask): boolean => !t.private && issueRefOf(t.issue) !== null && !OVER.has((t.state ?? "").trim().toLowerCase())

/**
 * The open, non-private sprint task the text is about, or null.
 * An explicit issue reference wins (`databayt/hogwarts#517`, `hogwarts#517`, or a bare `#517` that names one task); a reference
 * that names a private or finished task, or none of the sprint's, matches nothing. Otherwise a task needs at least
 * {@link MIN_SHARED} distinctive words in common with the text and {@link MIN_MARGIN} more than the second best.
 */
export function matchTask(text: string, tasks: readonly SprintTask[]): SprintTask | null {
  const open = tasks.filter(matchable)
  const refs = refsIn(text)
  if (refs.length > 0) {
    const named = open.filter((t) => refs.some((r) => (r.startsWith("#") ? t.issue?.endsWith(r) : t.issue === r)))
    return named.length === 1 ? named[0]! : null
  }
  const words = distinctiveWords(text)
  if (words.size < MIN_SHARED) return null
  const scored = open
    .map((t) => ({ t, n: [...distinctiveWords(t.title)].filter((w) => words.has(w)).length }))
    .sort((a, b) => b.n - a.n)
  const [best, second] = scored
  if (!best || best.n < MIN_SHARED || best.n - (second?.n ?? 0) < MIN_MARGIN) return null
  return best.t
}
