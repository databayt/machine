// sales — a message as it reaches the school: the sender's own filling of its blanks (hogwarts `renderVariant`,
// src/lib/funnel/waves.ts) and who an email says it is from (`fromFor`, scripts/funnel/send.ts). No DOM, no network
// (node --test src/components/sales/reach.test.ts).

/** What `{deck}` stands for (hogwarts `DECK_URL`, scripts/funnel/lib.ts). */
export const DECK_URL = "https://balqalam.com/decks/balqalam.pdf"

/** The sender of an outreach email: the name follows the message's language, the mailbox is always sales@. */
export const emailFrom = (lang: string): string => `Databayt · ${lang === "en" ? "Balqalam" : "بالقلم"} <sales@databayt.org>`

/** The body or subject with its blanks filled. A blank whose value is not known stays as written, never as nothing. */
export function fillMessage(text: string, values: { school?: string; video?: string }): string {
  const known: Record<string, string | undefined> = { school: values.school, video: values.video, deck: DECK_URL }
  return text.replace(/\{(school|video|deck)\}/g, (blank, key: string) => known[key] || blank)
}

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
