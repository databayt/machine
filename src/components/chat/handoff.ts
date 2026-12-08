// chat — a one-time, in-app handoff: a button hands a finished request to the home chat, which takes it once and starts it.
// Module memory only: no URL, no storage, no window event a page could forge. The address (`?prompt=`) never comes through here;
// it only fills the box, so no link can start an agent. Pure: no React, no IPC (node --test src/components/chat/start.test.ts).

/** What a button hands over: a finished request (the gate reads it like a typed first message). */
export interface Handoff {
  prompt: string
  /** The line the card shows, when the prompt is long. */
  sentence?: string
  /** A discussion: it runs on Kun, in a plan route only, about this repo, whatever the box is set to. Without a plan route it only fills the box. */
  plan?: { repo: string }
}

/** A request nobody took within this long is forgotten: it must not start a minute later, by surprise. */
export const HANDOFF_TTL_MS = 30_000
let slot: (Handoff & { at: number }) | null = null
const listeners = new Set<() => void>()

/** Leaves a request for the chat (replacing one nobody took) and wakes a chat that is already open. */
export function handOff(h: Handoff, now: number = Date.now()): void {
  const prompt = h.prompt.trim()
  if (!prompt) return
  slot = { ...h, prompt, at: now }
  for (const f of [...listeners]) f()
}

/** Takes the request and clears it: a second take, a StrictMode remount or another chat finds nothing. */
export function takeHandoff(now: number = Date.now()): Handoff | null {
  const h = slot
  slot = null
  if (!h || now - h.at > HANDOFF_TTL_MS) return null
  return { prompt: h.prompt, ...(h.sentence ? { sentence: h.sentence } : {}), ...(h.plan ? { plan: h.plan } : {}) }
}

/** Whether a request waits (the chat takes it only when it is ready to start it). */
export const hasHandoff = (): boolean => slot !== null

/** Whether the request that waits needs a plan route (the chat must know the department's routes first). */
export const handoffPlans = (): boolean => !!slot?.plan

/** The open chat hears of a request left now. */
export function onHandoff(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

/** The home route a handoff navigates to. */
export const homePath = (lang: string): string => `/${lang}/`

/** The button's whole move: hand the request over, then go home (the router is the caller's). */
export function handOffHome(router: { push: (href: string) => void }, lang: string, h: Handoff | string): void {
  handOff(typeof h === "string" ? { prompt: h } : h)
  router.push(homePath(lang))
}

/**
 * A link's click: the same move as `handOffHome`, with the link's own `href` (the `?prompt=` address, which only fills the box)
 * left for a new-window or modified click and for anything that opens it as an address.
 */
export function handOffClick(router: { push: (href: string) => void }, lang: string, h: Handoff | string) {
  return (e: { preventDefault: () => void; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number }) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (e.button ?? 0) !== 0) return
    e.preventDefault()
    handOffHome(router, lang, h)
  }
}
