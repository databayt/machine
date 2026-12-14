// production — the TS face of mod.rs. IPC to the local Rust plugin; every call degrades to "nothing to show".
import { invoke, isTauri } from "@tauri-apps/api/core"

import { type Film, parseStatus } from "./film"
import { type Graph, parseGraph } from "./network-pure"
import type { Brand, FilmSummary, QueueRow, ReadyRow, ToolReady } from "./types"

/** A film's status with the raw shot list and asset manifest beside it (parsed into scenes by `parseScenes`). */
export interface FilmData {
  film: Film
  shotList: unknown
  manifest: unknown
}

/** The films of a repo, newest first. Never rejects: any failure is no films, and the strip stays hidden. */
export async function listFilms(repo: string | null): Promise<FilmSummary[]> {
  if (!isTauri()) return []
  try {
    return await invoke<FilmSummary[]>("plugin:production|production_list", { repo: repo || null })
  } catch {
    return []
  }
}

/** One film's status, shot list and asset manifest; null on any failure. */
export async function filmData(id: string): Promise<FilmData | null> {
  if (!isTauri()) return null
  try {
    const raw = await invoke<{ status?: unknown; shotList?: unknown; assetManifest?: unknown }>("plugin:production|production_status", { id })
    const film = parseStatus(raw?.status)
    return film ? { film, shotList: raw.shotList ?? null, manifest: raw.assetManifest ?? null } : null
  } catch {
    return null
  }
}

const brands = new Map<string, Promise<Brand | null>>()

/** The brand's on-screen kit, read once per identity (Rust caches it too). */
export function brandOf(identity: string): Promise<Brand | null> {
  if (!isTauri() || !identity) return Promise.resolve(null)
  let p = brands.get(identity)
  if (!p) {
    p = invoke<Brand | null>("plugin:production|production_brand", { identity }).catch(() => null)
    brands.set(identity, p)
  }
  return p
}

const thumbs = new Map<string, Promise<string | null>>()

/** An image on this Mac as a data URL (Rust checks it: an image under the home folder, 1.5 MB at most). */
export function thumbOf(path: string): Promise<string | null> {
  if (!isTauri()) return Promise.resolve(null)
  let p = thumbs.get(path)
  if (!p) {
    p = invoke<string | null>("plugin:production|production_thumb", { path }).catch(() => null)
    thumbs.set(path, p)
  }
  return p
}

/** Which of the paths are files on disk, in order; all true when the check cannot run (nothing is marked missing). */
export async function filesExist(paths: string[]): Promise<boolean[]> {
  if (!isTauri() || paths.length === 0) return paths.map(() => true)
  try {
    return await invoke<boolean[]>("plugin:production|production_exist", { paths })
  } catch {
    return paths.map(() => true)
  }
}

/**
 * Records a stage's decisions in the film's ledger by script (`produce lock`, no model): `set` are choice values,
 * `spec` the text of a `kun-spec` block, `all` locks the whole line. Rejects with the message (an older kun has no
 * `lock`, and the caller falls back).
 */
export async function lockStage(id: string, stage: string | null, opts: { set?: Record<string, string> | null; spec?: string | null; all?: boolean } = {}): Promise<unknown> {
  if (!isTauri()) throw new Error("not in the machine app")
  return invoke<unknown>("plugin:production|production_lock", { id, stage, all: !!opts.all, set: opts.set ?? null, spec: opts.spec ?? null })
}

/** Saves the accepted plan (JSON text) to a file the accept message can name; resolves with its absolute path. */
export async function savePlan(plan: string): Promise<string> {
  if (!isTauri()) throw new Error("not in the machine app")
  return invoke<string>("plugin:production|production_save_plan", { plan })
}

let graph: Promise<Graph | null> | null = null

/** The video line as one graph (kun's `video-network.mjs`), read once per session; null outside the app or from a kun without it. */
export function loadNetwork(): Promise<Graph | null> {
  if (!isTauri()) return Promise.resolve(null)
  if (!graph) {
    graph = invoke<unknown>("plugin:production|production_network").then(parseGraph, () => null)
    void graph.then((g) => g ?? (graph = null))
  }
  return graph
}

/** Which paid tools are set up on this Mac, by id; null when it cannot be read (every paid tool then shows as not set up). */
export async function loadReady(): Promise<Record<string, boolean> | null> {
  if (!isTauri()) return null
  try {
    const rows = await invoke<ToolReady[]>("plugin:production|production_tools")
    return Object.fromEntries(rows.map((r) => [r.id, r.ready]))
  } catch {
    return null
  }
}

/** The Queue tab's rows (gates waiting on a person, then films whose next stage is open); null when it cannot be read. */
export async function loadQueue(repo: string | null): Promise<QueueRow[] | null> {
  if (!isTauri()) return []
  try {
    return await invoke<QueueRow[]>("plugin:production|production_queue", { repo: repo || null })
  } catch {
    return null
  }
}

/** The readiness checks of the line, failures first; none from a kun that has no readiness (or outside the app). */
export async function loadReadiness(): Promise<ReadyRow[]> {
  if (!isTauri()) return []
  try {
    return await invoke<ReadyRow[]>("plugin:production|production_ready")
  } catch {
    return []
  }
}

/** The paid tools and whether each is set up; none when it cannot be read (or outside the app). */
export async function loadPaidTools(): Promise<ToolReady[]> {
  if (!isTauri()) return []
  try {
    return await invoke<ToolReady[]>("plugin:production|production_tools")
  } catch {
    return []
  }
}
