// memory — the TS face of rust.rs (IPC to the local Rust plugin). Empty outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { BrainProposal } from "./types"

/** The proposals this person made or may decide, newest first; null outside the app or when kun cannot be reached. */
export async function listProposals(): Promise<BrainProposal[] | null> {
  if (!isTauri()) return null
  try {
    return await invoke<BrainProposal[]>("plugin:memory|list")
  } catch {
    return null
  }
}

/** Sends one fact to kun. Rejects with the message (rust checks every field again). */
export function propose(args: { title: string; slug: string; kind: string; body: string; department?: string | null }): Promise<BrainProposal> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<BrainProposal>("plugin:memory|propose", { ...args, department: args.department ?? null })
}

/** Accepts or rejects a proposal. Rejects with the message (403 when this person may not decide). */
export function decide(id: string, decision: "accept" | "reject", reason?: string): Promise<BrainProposal> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<BrainProposal>("plugin:memory|decide", { id, decision, reason: reason?.trim() ? reason.trim() : null })
}
