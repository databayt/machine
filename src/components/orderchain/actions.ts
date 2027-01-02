// orderchain — the TS face of mod.rs. IPC to the local Rust plugin; a browser has none and shows nothing.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { type Menu, type Row, type Run, type Tools, parseMenu, parseRows, parseRun, parseTools } from "./pure"
import type { Now, Want } from "./types"

const call = <R,>(command: string, args?: Record<string, unknown>) => invoke<R>(`plugin:orderchain|orderchain_${command}`, args)

export const inApp = isTauri
export const loadMenu = async (want: Want): Promise<Menu> => parseMenu(await call("lines", { want }))
export const loadRuns = async (line: string): Promise<Row[]> => parseRows(await call("runs", { line }))
export const loadRun = async (run: string): Promise<Run | null> => parseRun(await call("show", { run }))
/** The run that began, or null when something has to be made first. */
export const start = async (want: Want): Promise<Run | null> => parseRun(await call("start", { want }))
export const goOn = (run: string): Promise<void> => call("go", { run })
export const stop = (): Promise<void> => call("stop")
export const loadNow = (): Promise<Now> => call("now")
export const decide = async (run: string, yes: boolean, reasons: string[] = [], pages: number[] = []): Promise<Run | null> => parseRun(await call("decide", { run, yes, reasons, pages }))
export const again = async (run: string): Promise<Run | null> => parseRun(await call("again", { run }))
/** The parts a person changed, by the clone's names for them. */
export const mend = async (run: string, fields: Record<string, string>): Promise<Run | null> => parseRun(await call("mend", { run, fields }))
export const loadTools = async (): Promise<Tools> => parseTools(await call("tools"))
export const openFile = (path: string): Promise<void> => call("open", { path })

const pictures = new Map<string, Promise<string | null>>()
/** A picture of a run as a data URL. A run's files are never written twice under one name, so each is read once. */
export function pictureOf(path: string): Promise<string | null> {
  if (!isTauri()) return Promise.resolve(null)
  let p = pictures.get(path)
  if (!p) {
    p = call<string | null>("picture", { path }).catch(() => null)
    pictures.set(path, p)
    // A few packs at most: each picture is some megabytes.
    if (pictures.size > 40) pictures.delete(pictures.keys().next().value as string)
  }
  return p
}
