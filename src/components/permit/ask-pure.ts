// permit — Claude's own question as the question card's, and the answers back under the exact words Claude asked with.
import { type Answered, type AskQuestion, parseQuestionsJson } from "../chat/ask-pure.ts"

export const questionsOf = (raw: unknown): AskQuestion[] | null => parseQuestionsJson(raw)

/** Question text → answer. The card trims a question; Claude Code looks the answer up by its own text. */
export function answersFor(raw: unknown, items: readonly Answered[]): Record<string, string> {
  const list = (raw as { questions?: unknown } | null)?.questions
  const asked = Array.isArray(list) ? list.map((q) => (q as { question?: unknown } | null)?.question).filter((q): q is string => typeof q === "string") : []
  const out: Record<string, string> = {}
  for (const i of items) out[asked.find((q) => q.trim() === i.question) ?? i.question] = i.answer
  return out
}
