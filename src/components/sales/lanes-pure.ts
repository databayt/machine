// sales — the pure half of the lane facts: which row is the picked lane, and the line a row's last progress reads as. No DOM (node --test src/components/sales/lanes-pure.test.ts).
import { agoText } from "./span-pure.ts"
import type { LaneRow } from "./types.ts"

/** Lane ids repeat across brands (`universities`, `developers`): a lane is its brand and its id. */
export const laneOf = (rows: LaneRow[] | null, brand: string, id: string): LaneRow | null => rows?.find((r) => r.brand === brand && r.id === id) ?? null

/** The days since the last progress as words, or null when the app has no record of one (never "0 days", never stalled). */
export const progressAgo = (row: Pick<LaneRow, "idleDays">, ar: boolean): string | null => (row.idleDays === null ? null : agoText(row.idleDays, ar))
