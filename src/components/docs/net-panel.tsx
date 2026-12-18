"use client"

// docs/net-panel — the road of the chat network in words, layer by layer: what is lit and why, and which layers it passes over.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { Text } from "./config"
import type { Walk } from "./net-pure"
import { NET } from "./stations/net-layers"

const copy = {
  road: { en: "The road, step by step", ar: "الطريق خطوة بخطوة" },
  dark: { en: "Passed over", ar: "لم تمر بها" },
  blank: { en: "Not recorded", ar: "غير مسجّل" },
  open: { en: "Open", ar: "افتح" },
}

export function NetPanel({ lang, walk, say, note, onNode }: { lang: Locale; walk: Walk & { unknown?: string[] }; say?: Text; note?: Text; onNode: (id: string) => void }) {
  const t = tr(lang === "ar")
  const lit = new Map(walk.lit.map((l) => [l.id, l]))
  const unknown = walk.unknown ?? []
  const dark = NET.filter((l) => !l.nodes.some((n) => lit.has(n.id)) && !unknown.includes(l.id))
  return (
    <section aria-label={t(copy.road)} className="flex h-full min-h-0 w-80 shrink-0 flex-col gap-3 overflow-y-auto pe-2 text-sm leading-relaxed">
      <p aria-live="polite" className="font-semibold">{say ? t(say) : t(copy.road)}</p>
      {note && <p className="text-muted-foreground">{t(note)}</p>}
      <ol className="flex flex-col gap-3">
        {NET.map((l, i) => {
          const nodes = l.nodes.filter((n) => lit.has(n.id))
          if (!nodes.length) return null
          return (
            <li key={l.id}>
              <p className="text-xs text-muted-foreground">
                <bdi>{i + 1}</bdi> · {t(l.label)}
              </p>
              <ul>
                {nodes.map((n) => {
                  const at = lit.get(n.id)!
                  return (
                    <li key={n.id} className={at.weight < 0.5 ? "opacity-60" : undefined}>
                      <button type="button" onClick={() => onNode(n.id)} aria-label={`${t(copy.open)}: ${t(n.label)}`} className="text-start font-medium underline-offset-4 hover:underline">
                        {t(n.label)}
                        {at.value && <span className={n.id === "end:stop" ? "" : "text-emerald-700 dark:text-emerald-400"}>{` · ${t(at.value)}`}</span>}
                      </button>
                      <span className="text-muted-foreground"> {t(at.why)}</span>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ol>
      {[[copy.blank, NET.filter((l) => unknown.includes(l.id))] as const, [copy.dark, dark] as const].map(
        ([name, layers]) =>
          layers.length > 0 && (
            <p key={name.en} className="text-xs text-muted-foreground">
              {t(name)}: {layers.map((l) => t(l.label)).join(lang === "ar" ? "، " : ", ")}
            </p>
          ),
      )}
    </section>
  )
}
