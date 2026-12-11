// chat — the "$" menu: the same skills the "/" menu lists, alone, from any token start on any line. Pure (node --test src/components/chat/trigger.test.ts).
import { slashFilter, type SlashEntry } from "./keywords.ts"

/** The "$fragment" under the caret: it starts the text or follows whitespace and holds no whitespace or "$". A price ("costs $5") has no skill to match. */
export function dollarContext(text: string, caret: number): { start: number; fragment: string } | null {
  const before = text.slice(0, caret)
  const m = before.match(/(?:^|\s)\$([^\s$]*)$/)
  if (!m) return null
  return { start: before.length - m[1]!.length - 1, fragment: m[1]! }
}

/** The skills that fit the word after "$", in the order "/" shows them (the department's kit first). Null when no "$" is being typed. */
export function dollarMenu(text: string, caret: number, entries: readonly SlashEntry[] | undefined) {
  const s = dollarContext(text, caret)
  if (!s || !entries) return null
  const items = slashFilter(s.fragment, entries.filter((e) => e.kind === "skill"))
  return { kind: "dollar" as const, start: s.start, fragment: s.fragment, key: `$:${s.start}:${s.fragment}`, items, exact: false }
}
