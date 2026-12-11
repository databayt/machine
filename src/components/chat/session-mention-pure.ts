// chat — "@session": another chat or session cited by reference. The "@" menu's Sessions group lists them (the `peers_list` command);
// a pick becomes a chip, and the sent message carries `@session:<id>` plus one line saying how to read it: never the transcript.
// Pure (node --test src/components/chat/trigger.test.ts).
import type { Attachment } from "./attach.ts"
import { fill } from "./command-config.ts"
import { fold } from "./mention-rank.ts"
import { trigger as X } from "./trigger-config.ts"
import type { SlashEntry } from "./keywords.ts"

/** One session `plugin:peers|peers_list` answers. */
export interface Peer {
  id: string
  title: string
  lane: string
  repo: string | null
  live: boolean
  updatedAt: number
  transcript: string | null
}

/** One line, no row separator inside: a title that would break the references block is tidied. */
const oneLine = (s: string): string => s.replace(/\s+/g, " ").replace(/ — /g, " - ").trim().slice(0, 80)

/** Whether `x` is a usable row of the answer (a missing or older command answers something else, or nothing). */
export const cleanPeers = (raw: unknown): Peer[] | null => {
  if (!Array.isArray(raw)) return null
  return raw
    .filter((p): p is Peer => !!p && typeof p.id === "string" && p.id !== "" && typeof p.title === "string")
    .map((p) => ({ id: p.id, title: p.title, lane: typeof p.lane === "string" ? p.lane : "", repo: p.repo ?? null, live: !!p.live, updatedAt: Number(p.updatedAt) || 0, transcript: p.transcript || null }))
}

/** The sessions a word names (title, lane, repo or id), live ones and the newest first, the chat's own left out. A bare "@": `bare` of them. */
export function filterSessions(peers: readonly Peer[] | null | undefined, fragment: string, own: string | null, bare = 3, max = 8): Peer[] {
  if (!peers?.length) return []
  const q = fold(fragment)
  const words = q ? q.split(" ") : []
  const hits = peers
    .filter((p) => p.id !== own)
    .filter((p) => words.every((w) => fold(`${p.title} ${p.lane} ${p.repo ?? ""} ${p.id}`).includes(w)))
    .map((p, n) => ({ p, n }))
    .sort((a, b) => Number(b.p.live) - Number(a.p.live) || b.p.updatedAt - a.p.updatedAt || a.n - b.n)
    .map((x) => x.p)
  return hits.slice(0, q ? max : bare)
}

/** The "@" menu's rows for these sessions. */
export function sessionRows(peers: readonly Peer[], isAr: boolean): SlashEntry[] {
  return peers.map((p) => ({
    kind: "session" as const,
    id: p.id,
    name: oneLine(p.title) || p.id,
    title: oneLine(p.title) || p.id,
    hint: [p.live ? (isAr ? X.sessionLive.ar : X.sessionLive.en) : "", p.lane, p.repo ?? ""].filter(Boolean).join(" · "),
    keywords: [],
    value: `session:${p.id}`,
    group: 10 as const,
  }))
}

/** The line a sent message carries after the tag: how to read the session (the transcript's path when it has one). */
export const sessionLine = (p: Pick<Peer, "title" | "transcript">, isAr = false): string => {
  const title = oneLine(p.title)
  return p.transcript ? fill(isAr ? X.sessionReadFile.ar : X.sessionReadFile.en, { title, path: p.transcript }) : fill(isAr ? X.sessionRead.ar : X.sessionRead.en, { title })
}

/** The chip a picked session becomes: its title shows; the message cites `@session:<id>` and the reading line, never the text. */
export const sessionAttachment = (p: Peer, isAr = false): Attachment => ({
  key: `session:${p.id}`,
  kind: "session",
  title: oneLine(p.title) || p.id,
  ref: `@session:${p.id} ${sessionLine(p, isAr)}`,
})

/** A tag the menu writes before an id: it names a session, so it is never resolved as a path. */
export const isSessionTag = (path: string): boolean => /^session:/i.test(path)
