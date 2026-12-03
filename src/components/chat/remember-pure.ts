// chat — the `kun-remember` block: one new durable fact the company brain may keep. The agent ends a reply with it
// (protocol text: kun's `departments/_shared/brain.md`, else machine's BRAIN_FALLBACK); the person decides to propose it.
// Pure: no React, no IPC (node --test src/components/chat/remember.test.ts). Rust re-checks every field before it leaves.

export const REMEMBER_TYPES = ["project", "reference", "feedback", "user"] as const
export type RememberType = (typeof REMEMBER_TYPES)[number]

export const MAX_TITLE = 120
export const MAX_BODY = 8192
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const MAX_SLUG = 64

/** A fact the agent suggests the company remember. */
export interface Remember {
  title: string
  slug: string
  type: RememberType
  body: string
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "")

/** The fact a `kun-remember` block's parsed JSON carries, or null when any field is missing or breaks its rule. */
export function parseRemember(json: unknown): Remember | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null
  const r = json as Record<string, unknown>
  const title = text(r.title)
  const slug = text(r.slug)
  const body = text(r.body)
  const type = text(r.type)
  if (!title || [...title].length > MAX_TITLE) return null
  if (!slug || slug.length > MAX_SLUG || !SLUG.test(slug)) return null
  if (!(REMEMBER_TYPES as readonly string[]).includes(type)) return null
  if (!body || [...body].length > MAX_BODY) return null
  return { title, slug, type: type as RememberType, body }
}
