// chat — the TS face of preview.rs.
import { invoke, isTauri } from "@tauri-apps/api/core"

/** A `data:` URL of a png or jpeg on this computer, no side over `side`; null when it cannot be read. */
export async function attachPreview(path: string, side: number): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string | null>("plugin:chat|attach_preview", { path, side }).catch(() => null)
}
