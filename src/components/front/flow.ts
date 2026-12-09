// front — the one piece of the first-message flow the page still decides: is the next message a first message again?
// The rest (what the gate left open, what the reader's answer does, the brief's text, the routes) is Rust's: front/stage.rs,
// run by `prepare`; asking the reader is front/ask.ts. (node --test src/components/front/flow.test.ts)

/** A turn that ran nothing (the front layer answered it, or opened the split card): no session came of it. */
export interface Turn {
  result?: unknown
  front?: string
}

/**
 * Whether the next message is a new chat's first message: no real turn yet and no session. An answered or split turn ran no
 * agent, so what follows it goes through the full first-message path again.
 */
export const isFresh = (messages: readonly Turn[], session: string | null): boolean => !session && messages.every((m) => !!m.result || !!m.front)
