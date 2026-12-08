// social — files "Change with Kun" for the attached draft: the next turn of that draft, shown in the queue as an ask until it is
// answered. Returns null when it was filed, else the reason in words (the chat puts the person's words back in the box).
import { socialDraftRefine } from "./actions"
import { getRefineTarget, setRefineTarget } from "./refine-target"
import { addPendingDraft } from "./use-social"

export async function fileRefine(body: { parentId: string; instruction: string }): Promise<string | null> {
  const target = getRefineTarget()
  if (!target || target.id !== body.parentId) return "the attached draft is gone"
  try {
    const r = await socialDraftRefine(body)
    if (!r.id) return "kun did not answer"
    addPendingDraft({ id: r.id, product: target.brand, brief: body.instruction, turn: target.turn + 1 })
    setRefineTarget(null)
    return null
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}
