// voice — the TS face of actions_words.rs: the words the person taught the speech roads. Not server actions.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { LearnedPair } from "./types"

/** The taught pairs the speech roads use, heard then written. Nothing outside the app. */
export async function voiceWordsLearned(): Promise<LearnedPair[] | null> {
  if (!isTauri()) return null
  return invoke<LearnedPair[]>("plugin:voice|voice_words_learned")
}

/** Removes one pair for good (the nightly learning cannot bring it back). Resolves with the pairs that are left. */
export async function voiceWordsRemove(heard: string, written: string): Promise<LearnedPair[]> {
  return invoke<LearnedPair[]>("plugin:voice|voice_words_remove", { heard, written })
}
