// chat — which chat seat a plain message belongs on, and when a seat's answer is ready to build. Pure: no React, no IPC
// (node --test src/components/chat/seat-route.test.ts). The words are a heuristic in Arabic and English, never a model.
import { KUN, type Target, type TargetRow } from "./target-pure.ts"

export type SeatRole = "brainstorm" | "research" | "second"

/** Which seats take a role, in order: the first one that is ready wins. */
export const ROLE_SEATS: Record<SeatRole, string[]> = {
  brainstorm: ["chatgpt", "deepseek"],
  research: ["perplexity"],
  second: ["deepseek", "glm", "grok"],
}

/** Lower case, with Arabic marks (tashkeel, tatweel) taken off and the alef forms folded, so «فكّر» and «فكر» are one word. */
const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim()

/** "With Claude" anywhere: the person chose the agent in words, so nothing is moved. */
const WITH_CLAUDE = /\bwith claude\b|\bin claude\b|بكلود|مع كلود|بـ ?claude/

/** The message starts as an order for code (after "please", "can you", "let's"), or names a file or a path. */
const CODE_START = /^(?:(?:please|pls|can you|could you|let'?s|now|ok(?:ay)?|then|and)\s+)*(?:fix|build|rebuild|deploy|implement|refactor|commit|push|merge|debug|rename|install|migrate|release|ship|compile|edit|delete|remove|write (?:a |the |me )?(?:code|function|component|test|script|migration))\b/
const CODE_ARABIC = /^(?:(?:لو سمحت|من فضلك|يلا|الان)\s+)*(?:اصلح|ابن|ابني|انشر|نفذ|عدل|احذف|ثبت|شغل|ارفع|اكتب (?:ال)?(?:كود|دالة|اختبار))/
const FILE_REF = /\.(?:tsx?|jsx?|rs|py|json|css|mjs|sh|toml|prisma)\b|(?:^|\s)(?:\.{0,2}\/|~\/|src\/)\S+|`[^`]+`/

const SECOND = /poke holes|second opinion|devil'?s advocate|sanity.?check|critique (?:this|my|the)|tear (?:this|it) apart|رايك الثاني|راي ثاني|راي اخر|رايا ثانيا|ثغرات|انتقد/
const RESEARCH = /\b(?:latest|find sources?|sources for|compare prices?|price comparison|research|look up|what'?s new|news (?:on|about)|up.?to.?date)\b|ابحث|بحث عن|احدث|قارن الاسعار|مقارنة الاسعار|مصادر عن|ما هي اخر/
const BRAINSTORM = /\b(?:discuss|brainstorm|plan|think (?:it |this |that )?through|think about|read the repo|let'?s (?:talk|think|discuss)|thoughts on|ideas? for|walk me through|strategy)\b|ناقش|مناقشة|خطة|فكر|عصف ذهني|خلينا نتكلم|دعنا نتحدث|خلينا نفكر|ما رايك|ايش رايك/

/** The role a first message asks for, or null: code orders and "with Claude" never move a chat to a seat. */
export function planIntent(text: string): SeatRole | null {
  const s = plain(text)
  if (!s || WITH_CLAUDE.test(s)) return null
  if (CODE_START.test(s) || CODE_ARABIC.test(s) || FILE_REF.test(text)) return null
  if (SECOND.test(s)) return "second"
  if (RESEARCH.test(s)) return "research"
  if (BRAINSTORM.test(s)) return "brainstorm"
  return null
}

/** The target for a role: the first seat of its order that is in the ready rows, else null (the chat stays on Kun). */
export function seatForRole(role: SeatRole, rows: readonly Pick<TargetRow, "target" | "group">[]): Target | null {
  for (const id of ROLE_SEATS[role]) {
    const row = rows.find((r) => r.group === "seat" && r.target === `seat:${id}`)
    if (row) return row.target
  }
  return null
}

/** The seat a first message goes to by its words: only while the chat is on Kun (nothing was picked), null otherwise. */
export function routeBySeat(text: string, current: Target, rows: readonly Pick<TargetRow, "target" | "group">[]): Target | null {
  if (current !== KUN) return null
  const role = planIntent(text)
  return role ? seatForRole(role, rows) : null
}

/** "write the prompt" asks the seat for the prompt; "build it" hands the work on to Claude Code now. */
export type HandoffIntent = "write" | "build"

const WRITE = /\b(?:write|draft|give me|make|prepare)\s+(?:me\s+)?(?:the|a|that|this)?\s*(?:final\s+)?prompt\b|اكتب(?: لي)? (?:ال)?(?:برومبت|بروبمت|برومت)|جهز(?: لي)? (?:ال)?(?:برومبت|بروبمت)/
const BUILD = /\b(?:build it|implement it|go build it|let'?s build it|make it happen|ship it)\b|^(?:ok(?:ay)?[ ,]+|يلا[ ,]+)?(?:نفذها|نفذ|ابنها|ابنيها|ننفذ)(?:\s|$|[.!؟])/

export function handoffIntent(text: string): HandoffIntent | null {
  const s = plain(text)
  if (!s) return null
  if (WRITE.test(s)) return "write"
  if (BUILD.test(s)) return "build"
  return null
}
