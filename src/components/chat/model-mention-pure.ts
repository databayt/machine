// chat — "@opus": a model named inside a message ("ask @opus to review this"). The "@" menu's Models group lists the models the
// picker lists; picking one writes the text only: the chat's own model never changes. Pure (node --test src/components/chat/trigger.test.ts).
import { buildChoices, type Lane } from "./command-match.ts"
import { fold } from "./mention-rank.ts"
import { trigger as X } from "./trigger-config.ts"
import { FAMILIES } from "./model-pure.ts"
import { KUN, isFable } from "./target-pure.ts"
import { logoOf } from "./logo-pure.ts"
import type { SlashEntry } from "./keywords.ts"

/** One model the "@" menu can name. */
export interface ModelMention {
  /** The word written after "@": a Claude family (`opus`) or the model's short id. */
  word: string
  /** What the picker calls it ("Opus 5.5"). */
  label: string
  /** The lane it runs on ("Kun", "Codex"). */
  lane: string
  logo: string | null
}

/** The word a model is named by: no provider path, no spaces, so it is one tag. */
const wordOf = (id: string): string => (id.slice(id.lastIndexOf("/") + 1) || id).replace(/\s+/g, "-")

/**
 * The models of the ready lanes, as the picker lists them: Kun's Claude models first, then the other lanes'. Never Fable. A private
 * chat (a CRM record in it) goes to Kun and Claude only, so it names only those. One row per word.
 */
export function modelMentions(lanes: readonly Lane[], privateChat = false): ModelMention[] {
  const out: ModelMention[] = []
  const seen = new Set<string>()
  for (const c of buildChoices(lanes)) {
    if (c.keep || !c.model || isFable(c.model) || isFable(c.label)) continue
    if (privateChat && c.target !== KUN && c.target !== "agent:claude") continue
    const word = wordOf(c.model)
    if (seen.has(word.toLowerCase())) continue
    seen.add(word.toLowerCase())
    out.push({ word, label: c.label, lane: c.lane, logo: logoOf(c.target, c.model) })
  }
  return out
}

/** The "@" menu's rows for the models a word names (the id, the label or the lane); a bare "@" lists the first few. At most `max`. */
export function modelRows(models: readonly ModelMention[] | null | undefined, fragment: string, isAr: boolean, max = 5): SlashEntry[] {
  if (!models?.length) return []
  const q = fold(fragment)
  const hits = q ? models.filter((m) => q.split(" ").every((w) => fold(`${m.word} ${m.label} ${m.lane}`).includes(w))) : models.slice(0, 3)
  return hits.slice(0, max).map((m) => ({
    kind: "model" as const,
    id: `model:${m.word}`,
    name: m.word,
    title: m.label,
    hint: `@${m.word} · ${m.lane}`,
    keywords: [isAr ? X.modelHint.ar : X.modelHint.en],
    value: m.word,
    logo: m.logo,
    group: 9 as const,
  }))
}

const FAMILY_WORDS: ReadonlySet<string> = new Set(FAMILIES)

/**
 * A tag that names a model is text for the agent, never a path: it does not go to the file resolver (a folder called `opus` is not
 * attached). `known` is the menu's own list, so a model of another lane is covered too.
 */
export const isModelTag = (path: string, known?: readonly ModelMention[] | null): boolean =>
  FAMILY_WORDS.has(path.toLowerCase()) || !!known?.some((m) => m.word.toLowerCase() === path.toLowerCase())
