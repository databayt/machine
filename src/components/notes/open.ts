// notes — changing a note that may be open in the editor. The editor holds its own copy of the text and saves it a moment after
// the last key: a change written behind its back would not show, and the next key would write over it.
import { notesRead, notesWrite } from "./actions"

export interface OpenNote {
  path: string
  /** Writes what is typed and not yet saved. */
  flush: () => Promise<void>
  /** Reads the file again, unless something was typed meanwhile. */
  reload: () => Promise<void>
}

let open: OpenNote | null = null

/** The editor says which note it shows; the answer takes it back. */
export function holdOpen(note: OpenNote): () => void {
  open = note
  return () => {
    if (open === note) open = null
  }
}

/** Changes the note at `path` through `change` (null leaves it as it is); an open editor saves first and shows the new text. Answers whether it changed. */
export async function editNote(path: string, change: (text: string) => Promise<string | null>): Promise<boolean> {
  if (open?.path === path) await open.flush()
  const next = await change(await notesRead(path))
  if (next === null) return false
  await notesWrite(path, next)
  if (open?.path === path) await open.reload()
  return true
}
