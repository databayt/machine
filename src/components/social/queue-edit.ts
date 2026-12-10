// social — "Edit" in the queue manager sends a post back to where it was made. A post that was scheduled is first returned to the
// drafts (`unschedule`), then the gear shows the Post tab with its brand, platform and type picked, and the draft is attached to the
// chat box ("Change with Kun", refine-target.ts): the person's next message refines it. A video is a film made on the production
// line, but nothing yet opens a film by its media URL, so it takes the same road: the Post tab, with the format picked as video.
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { openGearSource } from "./gear-bridge"
import { formatOf } from "./queue-manager-pure"
import { canUnschedule } from "./queue-pure"
import { productOf, socialSourceOf } from "./pure"
import { REFINE_DEPT, setRefineTarget } from "./refine-target"
import type { QueueItem } from "./types"
import type { Social } from "./use-social"
import type { useQueue } from "./use-queue"

/** Opens the post for editing; resolves to a sentence when it cannot (to show), or null when it is done. Rejects with kun's sentence. */
export async function editPost(item: QueueItem, o: { s: Social; q: ReturnType<typeof useQueue>; isAr: boolean }): Promise<string | null> {
  const t = tr(o.isAr)
  if (item.state === "sending" || item.state === "published") return t(copy.cannotEdit)
  let draftId = item.source === "draft" ? item.id : null
  if (!draftId) {
    if (!canUnschedule(item)) return t(copy.cannotEdit)
    const r = (await o.q.run({ op: "unschedule", id: item.id })) as { draft?: string }
    if (!r.draft || r.draft === "none") return t(copy.notReturned)
    draftId = r.draft
  }
  const product = productOf(o.s.config, item.brand)
  openGearSource({ source: socialSourceOf("post"), picks: { brand: item.brand, ...(item.channel ? { channel: item.channel } : {}), format: formatOf(item.mediaUrls) } })
  setRefineTarget({ id: draftId, brand: item.brand, label: product ? (o.isAr ? product.label.ar : product.label.en) : item.brand, turn: item.draft?.turn ?? 1, dept: REFINE_DEPT })
  return null
}
