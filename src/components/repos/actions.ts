// repos — the TS face of mod.rs (IPC to the local Rust plugin). Not server actions. Outside the
// machine app there are no clones, so reads return nothing and writes throw.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { OrgRepo, Reference, ReferenceProduct } from "@/lib/contract"

import type { MoveBlock, RepoFailure, RepoMode, RepoRow, RootInfo, SweepReport, SyncEvent } from "./types"

export type { MoveBlock, RepoFailure, RepoMode, RepoRow, RootInfo, SweepReport, SyncEvent }

/**
 * The repos: the org list when given (kun's API, from the network feature), else this profile's repos,
 * each merged with what is on disk. `fetch` refreshes ahead/behind from GitHub first (slow).
 * The menu calls it with no arguments. Outside the machine app: an empty list.
 */
export async function listRepos(org: OrgRepo[] = [], fetch = false): Promise<RepoRow[]> {
  if (!isTauri()) return []
  const slim = org.map((o) => ({ name: o.name, description: o.description, private: o.private }))
  return invoke<RepoRow[]>("plugin:repos|list", { org: slim, fetch })
}

/**
 * kun's org list, live: the repos this login may see and the outside repos we reference (an older kun
 * has none). Outside the machine app: all empty. Rejects when kun cannot be reached.
 */
export async function orgRepos(): Promise<{ repos: OrgRepo[]; references: Reference[]; products: ReferenceProduct[] }> {
  if (!isTauri()) return { repos: [], references: [], products: [] }
  const got = await invoke<{ repos?: OrgRepo[]; references?: Reference[]; products?: ReferenceProduct[] }>("plugin:repos|org")
  return { repos: got.repos ?? [], references: got.references ?? [], products: got.products ?? [] }
}

function need() {
  if (!isTauri()) throw new Error("repos needs the machine app")
}

function stream(onEvent?: (e: SyncEvent) => void) {
  const channel = new Channel<SyncEvent>()
  channel.onmessage = (e) => onEvent?.(e)
  return channel
}

/** Shallow clone (50 commits); `depth: 0` for the full history. Git's progress streams to `onEvent`. */
export async function cloneRepo(name: string, depth?: number, onEvent?: (e: SyncEvent) => void): Promise<void> {
  need()
  return invoke<void>("plugin:repos|clone", { name, depth: depth ?? null, channel: stream(onEvent) })
}

/** `git pull --ff-only`, nothing else. */
export async function pullRepo(name: string, onEvent?: (e: SyncEvent) => void): Promise<void> {
  need()
  return invoke<void>("plugin:repos|pull", { name, channel: stream(onEvent) })
}

/** `keep`, or `sprint` with the sprint's name (swept when that sprint ends and the clone is clean). */
export async function setMode(name: string, mode: RepoMode, sprint?: string): Promise<void> {
  need()
  return invoke<void>("plugin:repos|set_mode", { name, mode, sprint: sprint ?? null })
}

/** Deletes the clone. Rejects with a RepoFailure whose `losses` lists what it would have lost. */
export async function removeRepo(name: string): Promise<void> {
  need()
  return invoke<void>("plugin:repos|remove", { name })
}

/** Only `https://github.com/databayt/<name>[.git]`. */
export async function setRemote(name: string, url: string): Promise<void> {
  need()
  return invoke<void>("plugin:repos|set_remote", { name, url })
}

/** The repo's GitHub URL. */
export async function remoteUrl(name: string): Promise<string> {
  if (!isTauri()) return `https://github.com/databayt/${name}`
  return invoke<string>("plugin:repos|open_remote", { name })
}

/** Opens the repo on GitHub. */
export async function openRemote(name: string): Promise<void> {
  window.open(await remoteUrl(name), "_blank", "noopener,noreferrer")
}

/** Removes the clean, pushed sprint clones whose sprint is over (the network heal calls this). */
export async function sweepSprint(currentSprint: string): Promise<SweepReport> {
  need()
  return invoke<SweepReport>("plugin:repos|sweep_sprint", { currentSprint })
}

/** What a rejected command carried: a RepoFailure from Rust, or any other error. */
export function failureOf(e: unknown): RepoFailure {
  if (e && typeof e === "object" && "code" in e && "message" in e) return e as RepoFailure
  return { code: "unknown", message: e instanceof Error ? e.message : String(e), losses: [] }
}

/** Where the clones live and how that was decided (setting, installer, default). */
export async function getRoot(): Promise<RootInfo | null> {
  if (!isTauri()) return null
  return invoke<RootInfo>("plugin:repos|get_root")
}

/** The clones that would stop a move to `path` (unsaved or unpushed work, a name already there). */
export async function moveBlockers(path: string): Promise<MoveBlock[]> {
  need()
  return invoke<MoveBlock[]>("plugin:repos|move_blockers", { path })
}

/** Switches the root; with `moveClones` the clones follow, only when none would lose work. */
export async function setRoot(path: string, moveClones: boolean): Promise<RootInfo> {
  need()
  return invoke<RootInfo>("plugin:repos|set_root", { path, moveClones })
}
