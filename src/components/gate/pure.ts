// gate — what the page still does with a first message: correct the typed words as they are typed (and again at send, in Rust).
// Reading it (scoring, the department, the formula, the route, the repo), writing the playbook prompt and the ledger line are
// Rust's: intent/read.rs and gate/prepare.rs, called by `prepare`.
// Pure: no React, no IPC (node --test src/components/gate/pure.test.ts).
import { tokenize } from "../chat/keywords.ts"
import type { Vocab } from "./types.ts"

export const EMPTY_VOCAB: Vocab = { version: 1, dictionary: {}, phrases: [], misroutes: [], intents: [], hotwords: [] }

// ---- correct --------------------------------------------------------------------------------------

const folded = new WeakMap<object, Map<string, string>>()

function foldedDictionary(vocab: Vocab): Map<string, string> {
  let m = folded.get(vocab.dictionary)
  if (!m) {
    m = new Map()
    for (const [typo, fix] of Object.entries(vocab.dictionary)) {
      const key = tokenize(typo).map((t) => t.norm).join(" ")
      // Only whole single words: a key with a space or one that folds to the fix itself is no correction.
      if (key && !key.includes(" ") && typeof fix === "string" && fix.trim()) m.set(key, fix.trim())
    }
    folded.set(vocab.dictionary, m)
  }
  return m
}

/** The fix in the case of the word it replaces: "Promt" → "Prompt", "PROMT" → "PROMPT". */
function inCase(word: string, fix: string): string {
  if (word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()) return fix.toUpperCase()
  const first = word[0]!
  if (first !== first.toLowerCase() && first === first.toUpperCase()) return fix[0]!.toUpperCase() + fix.slice(1)
  return fix
}

/**
 * Whole-token fixes from `vocab.dictionary`, matched with the same folding as the keyword matcher
 * (case, diacritics, alef forms, taa marbuta, the article). Everything between tokens is kept as typed.
 */
export function correct(text: string, vocab: Vocab): { text: string; fixes: { from: string; to: string }[] } {
  const dict = foldedDictionary(vocab)
  const fixes: { from: string; to: string }[] = []
  if (!dict.size) return { text, fixes }
  let out = ""
  let at = 0
  for (const tok of tokenize(text)) {
    const fix = dict.get(tok.norm)
    if (!fix) continue
    const word = text.slice(tok.start, tok.end)
    const to = inCase(word, fix)
    if (to === word) continue
    out += text.slice(at, tok.start) + to
    at = tok.end
    fixes.push({ from: word, to })
  }
  return { text: out + text.slice(at), fixes }
}


/** A text that is already a filled formula (it starts with a Task heading): never wrapped twice. */
export const alreadyFormula = (text: string): boolean => /^\s*##\s*(Task|المهمة)\s*$/im.test(text)


/** The first sentences of a reply, at most `max` characters, for the voice to read. */
export function speakSummary(prose: string, max = 300): string {
  const text = prose.replace(/```[\s\S]*?```/g, " ").replace(/[#*`>_]/g, "").replace(/\s+/g, " ").trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("؟ "), cut.lastIndexOf("? "), cut.lastIndexOf("! "))
  return (stop > max / 3 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : max)).trim()
}
