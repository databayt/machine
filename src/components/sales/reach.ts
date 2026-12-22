// sales — a message as it reaches the school: the sender's own filling of its blanks (hogwarts `renderVariant`,
// src/lib/funnel/waves.ts) and who an email says it is from (`fromFor`, scripts/funnel/send.ts). No DOM, no network
// (node --test src/components/sales/reach.test.ts).

/** What `{deck}` stands for (hogwarts `DECK_URL`, scripts/funnel/lib.ts). */
export const DECK_URL = "https://balqalam.com/decks/balqalam.pdf"

/** The sender of an outreach email: the name follows the message's language, the mailbox is always sales@. */
export const emailFrom = (lang: string): string => `Databayt · ${lang === "en" ? "Balqalam" : "بالقلم"} <sales@databayt.org>`

export interface Blanks {
  school?: string
  video?: string
  /** The school's country's price sentence; "" when the country has none. */
  price?: string
  /** The line a person wrote for this school; "" when there is none. */
  line?: string
}

/** The body or subject with its blanks filled. A blank whose value is not known (undefined) stays as written. An empty price
 * goes with the space after it; an empty line goes with the blank line under it (hogwarts `renderVariant`). */
export function fillMessage(text: string, values: Blanks): string {
  const line = values.line?.trim()
  const known: Record<string, string | undefined> = { school: values.school, video: values.video, deck: DECK_URL }
  const rows = text.split("\n")
  return rows
    .filter((l, i) => line !== "" || (l !== "{line}" && !(l === "" && rows[i - 1] === "{line}")))
    .map((l) =>
      (values.price === "" ? l.replace(/\{price\}\s*/g, "") : l)
        // One pass, so what a person wrote is never read as a template.
        .replace(/\{(school|video|deck|price|line)\}/g, (blank, key: string) => (key === "line" ? (line ?? blank) : key === "price" ? (values.price ?? blank) : known[key] || blank))
    )
    .join("\n")
}

/** Whether a message has something only kun knows for one school. */
export const needsOpening = (...texts: string[]): boolean => texts.some((x) => /\{(price|line)\}/.test(x))

export interface Part {
  text: string
  kind: "text" | "link" | "blank"
}

/** The filled text cut into what is drawn differently: links, and blanks still unfilled. Joined, the parts are the text. */
export const messageParts = (text: string): Part[] =>
  text
    .split(/(https?:\/\/\S+|\{\w+\})/g)
    .filter(Boolean)
    .map((p) => ({ text: p, kind: /^https?:\/\//.test(p) ? "link" : /^\{\w+\}$/.test(p) ? "blank" : "text" }))
