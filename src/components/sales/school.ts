// sales — how a waiting school is named on a slide, a row and in its dialog.
import type { T } from "../support/parts"
import { copy } from "./config"
import type { Owner } from "./owners"
import type { NextSend } from "./queue-pure"

export function schoolLabel(send: NextSend, names: Record<string, string>, owners: Record<string, Owner>, t: T): { name: string; named: boolean; detail: string } {
  const named = !!names[send.companyId]
  const market = copy.markets[send.market as keyof typeof copy.markets]
  return { name: named ? (names[send.companyId] as string) : t(copy.unnamed), named, detail: [market ? t(market) : "", owners[send.companyId]?.name].filter(Boolean).join(" · ") }
}
