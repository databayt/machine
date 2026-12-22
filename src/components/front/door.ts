// front — one turn of the chat door through the Rust side (talk.rs), which redacts, posts and gives up in time. Never rejects.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { type DoorReply, type Said, saneTalk } from "./door-pure"

export async function doorTalk(text: string, turns: readonly Said[], asked: number): Promise<DoorReply> {
  if (!isTauri()) return { ok: false, reason: "offline", ms: 0 }
  try {
    return saneTalk(await invoke<unknown>("plugin:front|front_talk", { text, turns, asked }))
  } catch {
    return { ok: false, reason: "error", ms: 0 }
  }
}
