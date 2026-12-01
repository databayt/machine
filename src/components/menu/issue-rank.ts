// issue-rank — what is relevant to the issue the banner shows. Pure.
//
// The workflow cards and the keyword cloud re-rank against the active issue's title, labels and body
// every time the banner flips. A word of the title or a label counts most, a word of the body less.

/** What the ranking reads of an issue. */
export interface IssueText {
  title: string
  labels: string[]
  body: string
}

const TITLE_WEIGHT = 3
const LABEL_WEIGHT = 3
const BODY_WEIGHT = 1
/** Only the start of a long body counts: the rest is logs and quoted threads. */
const BODY_CHARS = 1500

const STOP = new Set(
  (
    "a an and are as at be but by for from has have how in is it its of on or that the this to was we with you your " +
    "fix add use new issue open do not no yes can will should via per into over " +
    "في من على إلى عن مع هذا هذه ذلك التي الذي أن إن أو و ما لا هل كل"
  ).split(" "),
)

/** The words of a text: lower case, letters and digits of any script, no stop words, nothing under 2 characters. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w))
}

/** The issue as weighted words: the same word in the title and the body keeps the larger weight. */
export function issueWeights(issue: IssueText): Map<string, number> {
  const out = new Map<string, number>()
  const add = (text: string, weight: number) => {
    for (const w of words(text)) out.set(w, Math.max(out.get(w) ?? 0, weight))
  }
  add(issue.body.slice(0, BODY_CHARS), BODY_WEIGHT)
  add(issue.labels.join(" "), LABEL_WEIGHT)
  add(issue.title, TITLE_WEIGHT)
  return out
}

/** Two words match when equal, or when one starts the other and is at least four letters (skill ~ skills). */
const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))

/** How well `text` fits the issue: the weights of the issue's words it carries, each counted once. */
export function relevance(weights: Map<string, number>, text: string): number {
  const mine = [...new Set(words(text))]
  let score = 0
  for (const [word, weight] of weights) if (mine.some((m) => near(m, word))) score += weight
  return score
}

/**
 * `items` ordered by how well `textOf(item)` fits the issue, best first. Equal scores keep their given
 * order, and with no issue (or an issue with no usable words) the order is untouched.
 */
export function rankForIssue<T>(items: T[], issue: IssueText | null | undefined, textOf: (item: T) => string): T[] {
  if (!issue) return items
  const weights = issueWeights(issue)
  if (weights.size === 0) return items
  return items
    .map((item, i) => ({ item, i, score: relevance(weights, textOf(item)) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.item)
}
