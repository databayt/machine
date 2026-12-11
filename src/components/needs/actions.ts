// needs — the TS face of mod.rs (IPC to the local Rust plugin) and the social drafts, read through social's own call.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { socialDrafts } from "../social/actions"
import { dedupe, rank, rowOfDraft, type Row } from "./pure"
import type { NeedsView } from "./types"

export interface Loaded {
  rows: Row[]
  /** Sources that could not be read, by name. */
  failed: string[]
}

const view = async (cmd: string): Promise<NeedsView> => invoke<NeedsView>(`plugin:needs|${cmd}`)

/** Every source at once; one that fails is named in `failed` and the rest still show. Null outside the app. */
export async function loadNeeds(): Promise<Loaded | null> {
  if (!isTauri()) return null
  const [chats, issues, drafts] = await Promise.allSettled([view("waiting_chats"), view("waiting_issues"), socialDrafts()])
  const rows: Row[] = []
  const failed: string[] = []
  for (const [name, r] of [["chats", chats], ["issues", issues]] as const) {
    if (r.status === "rejected") failed.push(name)
    else {
      if (r.value.reason) failed.push(name)
      rows.push(...(r.value.items as Row[]))
    }
  }
  if (drafts.status === "rejected") failed.push("social")
  else rows.push(...drafts.value.map(rowOfDraft).filter((x): x is Row => x !== null))
  return { rows: rank(dedupe(rows)), failed }
}
