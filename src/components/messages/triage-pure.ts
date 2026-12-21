// messages — what the mail triage says about the rows on screen: found by mailbox and Message-ID (a uid belongs to one
// folder, so it is never the key), and the "Needs an answer" filter, oldest first. No React, no Tauri:
// node --test src/components/messages/triage-pure.test.ts
import type { Thread, TriageItem } from "./types.ts"

export type TriageIndex = Map<string, TriageItem>

const keyOf = (address: string, messageId: string): string => `${address.toLowerCase()}\u0000${messageId}`

/** The triage by mailbox and Message-ID; an item the writer saw by uid alone has no key and is left out. */
export function triageIndex(items: readonly TriageItem[]): TriageIndex {
  const index: TriageIndex = new Map()
  for (const it of items) if (it.messageId) index.set(keyOf(it.address, it.messageId), it)
  return index
}

/** The triage of one message. */
export function rowTriage(index: TriageIndex, address: string, messageId: string | null): TriageItem | null {
  return messageId ? (index.get(keyOf(address, messageId)) ?? null) : null
}

/** The triage of one conversation: its newest message that has any. */
export function threadTriage(index: TriageIndex, th: Pick<Thread, "items">): TriageItem | null {
  if (index.size === 0) return null
  for (const m of th.items) {
    const found = m.messageId ? index.get(keyOf(m.address, m.messageId)) : undefined
    if (found) return found
  }
  return null
}

/** How many messages need an answer, in these mailboxes or (null) in both. */
export function needsCount(index: TriageIndex, addresses: readonly string[] | null): number {
  let n = 0
  for (const it of index.values()) if (it.needsAnswer && (addresses === null || addresses.includes(it.address))) n += 1
  return n
}

/** The conversations that need an answer, oldest first (by their newest message's date; undated ones last). */
export function needsAnswer(threads: readonly Thread[], index: TriageIndex): Thread[] {
  const when = (th: Thread): number => (th.latest.date ? Date.parse(th.latest.date) : Number.NaN)
  return threads
    .filter((th) => threadTriage(index, th)?.needsAnswer)
    .sort((a, b) => {
      const x = when(a)
      const y = when(b)
      if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? 0 : Number.isNaN(x) ? 1 : -1
      return x - y
    })
}
