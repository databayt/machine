// memory — the TS face of mod.rs (IPC to the local Rust plugin). Empty outside the machine app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { BrainProposal, Candidate, Decision, MemoryRow, Recalled, SleepReport } from "./types"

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

// The local memory (store.rs): markdown files under ~/.kun/memory, a rebuildable index beside them.

/** The best facts for a query, best first; empty outside the app. */
export async function recall(query: string, opts: { scopes?: string[]; dept?: string | null; k?: number } = {}): Promise<Recalled[]> {
  if (!isTauri()) return []
  return invoke<Recalled[]>("plugin:memory|memory_recall", { query, scopes: opts.scopes ?? null, dept: opts.dept ?? null, k: opts.k ?? null })
}

/**
 * Remembers a fact on this computer, or for the whole team with `scope: "team"` (shared through the notes sync; every
 * teammate can read it, `dept` only narrows recall). Rejects with the message (secrets and over-long text are refused in Rust).
 */
export function remember(candidate: Partial<Candidate> & Pick<Candidate, "title" | "slug" | "kind" | "body">, scope: "me" | "team" = "me"): Promise<Decision> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Decision>("plugin:memory|memory_write", { candidate, scope })
}

/** Deletes a fact written on this computer; a team fact is retired instead (kept, closed, for everyone). */
export function forget(id: number): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:memory|memory_forget", { id })
}

/** Pins a fact into every new chat, or lets go. */
export function pin(id: number, pinned: boolean): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:memory|memory_pin", { id, pinned })
}

/** The open facts of a scope (all when omitted); empty outside the app. */
export async function listMemory(scope?: "me" | "team" | "org"): Promise<MemoryRow[]> {
  if (!isTauri()) return []
  return invoke<MemoryRow[]>("plugin:memory|memory_list", { scope: scope ?? null })
}

/** Rebuilds the index from the markdown files; resolves with how many facts it holds. */
export function reindexMemory(): Promise<number> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<number>("plugin:memory|memory_reindex")
}

/** Runs the tidy pass now (merge twins, let stale facts go, rewrite MEMORY.md); `dryRun` only reports what it would do. */
export function sleepNow(dryRun = false): Promise<SleepReport> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<SleepReport>("plugin:memory|memory_sleep_now", { dryRun })
}
