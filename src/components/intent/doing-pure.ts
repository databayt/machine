// intent — what the person was just doing in Kun: the screens, choices, settings and the attempts they dropped, newest last.
// In memory only, for this window. It goes to the person's own Claude with a new chat's first message (chat/aware-pure.ts) and
// nowhere else: never to the ledger, a free route, another agent or a chat site. Names of screens and choices, never what a screen shows.
export type DoingKind = "screen" | "choice" | "setting" | "action" | "dropped"

interface Did {
  kind: DoingKind
  what: string
  at: number
}

const KEEP = 24
const SAID = 6
const FRESH = 15 * 60_000
const LONG = 120

let did: Did[] = []

const clean = (s: string): string => {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > LONG ? `${t.slice(0, LONG - 1).trimEnd()}…` : t
}

/** Remembers one thing the person did. The same choice made again takes the place of the one before it ("Model: Opus" over "Model: Sonnet"). */
export function note(kind: DoingKind, what: string, at: number = Date.now()): void {
  const line = clean(what)
  if (!line) return
  const about = kind === "choice" || kind === "setting" ? line.split(":")[0] : null
  const last = did[did.length - 1]
  if (last?.kind === kind && last.what === line) return void (last.at = at)
  did = [...did.filter((d) => !(about && d.kind === kind && d.what.split(":")[0] === about)), { kind, what: line, at }].slice(-KEEP)
}

const SAY: Record<DoingKind, (w: string) => string> = {
  screen: (w) => `was on ${w}`,
  choice: (w) => `chose ${w}`,
  setting: (w) => `changed the setting ${w}`,
  action: (w) => `used ${w}`,
  dropped: (w) => `started and left: ${w}`,
}

/** The last few things, oldest first, as short lines. A private chat leaves out the words of what was dropped. */
export function doing(at: number = Date.now(), isPrivate = false): string[] {
  return did
    .filter((d) => at - d.at < FRESH && !(isPrivate && d.kind === "dropped"))
    .slice(-SAID)
    .map((d) => SAY[d.kind](d.what))
}

/** A new window, or a message that used them: what came before says nothing about the next one. */
export const forgetDoing = (): void => void (did = [])

/** The settings a save changed, by name and new value; a value that is not a word, a number or a switch says only that it changed. */
export function settingChanges(was: Record<string, unknown> | null, now: Record<string, unknown>): string[] {
  if (!was) return []
  return Object.keys(now)
    .filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]))
    .map((k) => {
      const v = now[k]
      if (typeof v === "boolean") return `${k}: ${v ? "on" : "off"}`
      return typeof v === "number" || (typeof v === "string" && /^[\w./-]{1,40}$/.test(v)) ? `${k}: ${v}` : k
    })
}

const WORDS = 4
/** Words typed and taken back count as an attempt when there were enough of them to mean something. */
export function droppedDraft(was: string, now: string): string | null {
  const t = was.trim()
  return now.trim() === "" && t.split(/\s+/).length >= WORDS ? t : null
}
