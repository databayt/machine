// sales — which lanes the Queue shows for the repo under the card, and in what order. Pure (node --test src/components/sales/queue-lanes.test.ts).
import { QUEUE_BRANDS } from "../docs/stations/department/sales-outreach-queue.ts"
import { laneOf } from "./lanes-pure.ts"
import { type QueueBrand, queueBrandOf } from "./queue-pure.ts"
import type { LaneRow } from "./types.ts"

export interface QueueLane {
  /** "brand/lane": a lane id alone repeats across brands. */
  key: string
  brand: (typeof QUEUE_BRANDS)[number]
  lane: (typeof QUEUE_BRANDS)[number]["audiences"][number]
  row: LaneRow | null
}

/** How many lanes stand in the row; the rest are behind More. */
export const ROW_LANES = 5

/** The brands a repo writes for. Databayt sells in its own name and has no repo of its own, so it stands with Kun, first. */
export const brandsOf = (repo: string | null | undefined): QueueBrand[] => {
  const own = queueBrandOf(repo)
  return own === "kun" ? ["databayt", "kun"] : [own]
}

/** What needs someone comes first: a lane that sends, then one that waits for a person (with a job of its own first), then the ones with no list, then the parked. */
function rank(row: LaneRow | null): number {
  if (!row) return 5
  if (row.state === "active") return 0
  if (row.state === "waiting-for-person") return row.control ? 1 : 2
  return row.state === "waiting-for-list" ? 3 : 4
}

/** Every lane of the repo's brands, the most relevant first; equal ones keep the Docs' order. */
export function queueLanes(repo: string | null | undefined, rows: LaneRow[] | null): QueueLane[] {
  return brandsOf(repo)
    .flatMap((id) => QUEUE_BRANDS.filter((b) => b.id === id))
    .flatMap((brand) => brand.audiences.map((lane) => ({ key: `${brand.id}/${lane.id}`, brand, lane, row: laneOf(rows, brand.id, lane.id) })))
    .sort((a, b) => rank(a.row) - rank(b.row))
}

/** The row and what is behind More. A lane picked from More joins the row, so what is open is always named there. */
export function splitLanes(lanes: QueueLane[], picked: string | null): { row: QueueLane[]; more: QueueLane[] } {
  const inRow = (l: QueueLane, i: number) => i < ROW_LANES || l.key === picked
  return { row: lanes.filter(inRow), more: lanes.filter((l, i) => !inRow(l, i)) }
}
