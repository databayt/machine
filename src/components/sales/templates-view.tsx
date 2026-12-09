"use client"

// sales — the message variants and how each one is doing.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { Muted } from "../support/parts"
import { copy } from "./config"
import { AsOf, Num } from "./parts"
import type { Metrics } from "./types"

export function TemplatesView({ metrics, lang }: { metrics: Metrics; lang: Locale }) {
  const t = tr(lang === "ar")
  if (metrics.variants.length === 0) return <Muted>{t(copy.noNumbers)}</Muted>
  const th = "text-muted-foreground px-3 py-2 text-start text-xs font-normal"
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-background overflow-x-auto rounded-2xl">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={th}>{t(copy.id)}</th>
              <th className={th}>{t(copy.lane)}</th>
              <th className={th}>{t(copy.active)}</th>
              <th className={th}>{t(copy.sent)}</th>
              <th className={th}>{t(copy.rate)}</th>
            </tr>
          </thead>
          <tbody>
            {metrics.variants.map((v) => (
              <tr key={v.id}>
                <td className="px-3 py-2"><Num>{v.id}</Num></td>
                <td className="px-3 py-2">{v.lane}</td>
                <td className="px-3 py-2">{v.active ? t(copy.yes) : t(copy.no)}</td>
                <td className="px-3 py-2"><Num>{v.sent}</Num></td>
                <td className="px-3 py-2"><Num>{v.rateLine}</Num></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AsOf iso={metrics.asOf} t={t} />
    </div>
  )
}
