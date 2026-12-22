// sales — the rules for the one line a person writes to one school: the twin of hogwarts `lineProblem`
// (src/lib/funnel/personal.ts), kun's line-note route and opening_cmd.rs. No DOM, no network
// (node --test src/components/sales/opening-pure.test.ts).

export const MAX_LINE = 160

export type LineProblem = "lines" | "long" | "link" | "blank" | "price"

/** Why this line may not go into a message, or null. */
export function lineProblem(text: string): LineProblem | null {
  const s = text.trim()
  if (!s) return null
  if (/[\r\n]/.test(s)) return "lines"
  if (s.length > MAX_LINE) return "long"
  if (/https?:|www\.|[\w-]+\.(com|org|net|io|me|sd|sa|ae|eg|qa)\b/i.test(s)) return "link"
  if (/[{}]/.test(s)) return "blank"
  if (/[$€£]|\b(SAR|AED|USD|EGP|SDG|QAR)\b|ريال|دولار|درهم|جنيه/i.test(s)) return "price"
  return null
}
