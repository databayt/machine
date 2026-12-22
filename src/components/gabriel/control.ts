// gabriel — the chat's words to a plan that runs, answered from Rust's own state of it. Null: the words are not for a plan.
import { gabrielChange, gabrielRuns, gabrielStop } from "./actions"
import { aboutRun, changeLine, controlOf, statusLine } from "./control-pure"

export async function planControl(text: string, isAr: boolean): Promise<string | null> {
  const c = controlOf(text)
  if (!c) return null
  try {
    const run = aboutRun(await gabrielRuns(), c)
    // No plan here: "status" and "stop" may be meant for something else, so they go on as ever.
    if (!run) return null
    if (c.kind === "change") return changeLine(c.n, await gabrielChange(run.parent, c.n, c.text), isAr)
    return statusLine((c.kind === "stop" ? await gabrielStop(run.parent) : null) ?? run, isAr)
  } catch (e) {
    return String(e)
  }
}
