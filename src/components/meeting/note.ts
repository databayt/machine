// meeting — the note of a meeting: one per event, shared by everyone who was in the call.
import { notesCreate, notesLinked, notesSync } from "../notes/actions"
import type { NoteFile } from "../notes/types"
import { noteTitleFor } from "./pure"

/** The event's note: the one a teammate already made (after a sync pulls it in), else a new one. */
export async function eventNote(uid: string, title: string, lang: string): Promise<NoteFile> {
  await notesSync().catch(() => undefined)
  const [have] = await notesLinked({ mail: null, event: uid }).catch(() => [])
  return have ?? (await notesCreate({ title: noteTitleFor(title, lang), mail: null, event: uid }))
}
