// chat — the TS face of `plugin:peers|peers_list`, the command that lists the other chats and sessions. Not a feature of this folder:
// the peers plugin owns the Rust. A missing command (an older app, or not built yet) answers null, and the "@" menu hides its Sessions group.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { cleanPeers, type Peer } from "./session-mention-pure"

/** The sessions, newest and live first as the plugin gives them; null when the command is missing or answers something else. */
export async function peersList(query?: string): Promise<Peer[] | null> {
  if (!isTauri()) return null
  try {
    return cleanPeers(await invoke<unknown>("plugin:peers|peers_list", query ? { query } : {}))
  } catch {
    return null
  }
}
