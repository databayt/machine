// block-name — the repo-block keyword in a prompt, and the short title a chat gets. Pure
// (node --test src/components/chat/block-name.test.ts). No React, no IPC.

const L = "\\p{L}\\p{N}"
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** `parent-portal` → a pattern that reads "parent-portal", "parent portal" or "parent_portal", with an optional plural `s`. */
function blockPattern(name: string): RegExp {
  const parts = name.trim().split(/[-_\s]+/).filter(Boolean).map(esc)
  return new RegExp(`(?<![${L}])${parts.join("[-_\\s]+")}s?(?![${L}])`, "iu")
}

/**
 * The first block of `names` the text mentions: whole word, case-insensitive, hyphen or space form,
 * optional plural `s`. Longest name first, so `parent-portal` wins over `parent`. Null when none.
 */
export function detectBlock(text: string, names: readonly string[]): string | null {
  if (!text) return null
  const sorted = [...names].filter((n) => n.trim()).sort((a, b) => b.length - a.length)
  for (const n of sorted) if (blockPattern(n).test(text)) return n
  return null
}

const FILLERS = [
  "please", "can you", "could you", "i want to", "i need to", "help me to", "help me", "let's", "let’s",
  "لو سمحت", "من فضلك", "أريد", "ابغى", "ممكن",
]
const FILLER = new RegExp(`^(?:${FILLERS.map(esc).join("|")})(?![${L}])[\\s,.:;!?،-]*`, "iu")
const DANGLING = new RegExp(`(?:^|\\s)(?:in|on|for|of|the|to|a|an|at|and|في|ل|من|و)$`, "iu")
const MAX_WORDS = 6
const MAX_CHARS = 60

/**
 * The title of a new chat: whitespace collapsed, a leading polite/filler prefix dropped, the block word
 * dropped (it is shown on its own), at most 6 words and 60 characters, first Latin letter upper.
 * Never empty: it falls back to the trimmed original.
 */
export function shortTitle(text: string, block?: string | null): string {
  const original = text.replace(/\s+/g, " ").trim()
  let s = original
  for (let i = 0; i < 4; i++) {
    const next = s.replace(FILLER, "")
    if (next === s) break
    s = next
  }
  if (block) s = s.replace(blockPattern(block), " ")
  s = s.replace(/\s+/g, " ").replace(/^[\s,.:;!?،-]+/, "").trim()
  for (let i = 0; i < 3 && DANGLING.test(s); i++) s = s.replace(DANGLING, "").trim()
  s = s.replace(/[\s,.:;،-]+$/, "")
  let words = s.split(" ").filter(Boolean).slice(0, MAX_WORDS)
  s = words.join(" ")
  if (s.length > MAX_CHARS) {
    s = s.slice(0, MAX_CHARS)
    const cut = s.lastIndexOf(" ")
    if (cut > 20) s = s.slice(0, cut)
    s = s.trim()
  }
  if (!s) return original.slice(0, MAX_CHARS).trim() || original
  return s.replace(/^[a-z]/, (c) => c.toUpperCase())
}

/** The block of an old session that never saved one: the keyword its title names, if any. */
export const inferBlock = (title: string, blockNames: readonly string[]): string | null => detectBlock(title, blockNames)
