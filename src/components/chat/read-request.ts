// chat — which formula a new request asks for. With one request on, the local reader and kun's matcher answer together
// (gate/reader.rs); off, kun's matcher alone, as before. Every way in asks here, so they all get the same answer.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { GateSource } from "../gate/types"
import { matchText } from "../pack/actions"
import type { Match, StationFocus } from "../pack/types"

export interface RequestText {
  dept: string
  text: string
  source: GateSource
  repo: string | null
  focus: StationFocus
}

export async function readRequest(one: boolean, r: RequestText): Promise<Match> {
  if (one && isTauri()) {
    try {
      return await invoke<Match>("plugin:gate|read_request", { department: r.dept, text: r.text, source: r.source, repo: r.repo, focus: r.focus })
    } catch {
      // the matcher alone still answers
    }
  }
  return matchText(r.dept, r.text, r.repo, r.focus)
}
