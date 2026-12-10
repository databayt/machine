"use client"

// support — the channels sub: one tab per door (WhatsApp, Chatbot, Report & help) and Health over all four. Bare: no title, the
// gear's tab is the name. Each door shows whether it works, what it got in the last day and its latest messages (already masked
// in Rust: a chat label and a cut-short text, never a name or a number).
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { supportChannels } from "./actions"
import { helpCopy } from "./config-help"
import { copy } from "./config"
import { doorName, doorTone, doorWords, doorsOf } from "./help-pure"
import { Dot, ErrorLine, Muted, Pill, RowList, type T } from "./parts"
import type { Channel } from "./types"
import { ago } from "./view"
import { useHelp } from "./use-help"

export type ChannelsViewName = "whatsapp" | "chatbot" | "doors" | "health"

function Door({ c, t, isAr, now, full }: { c: Channel; t: T; isAr: boolean; now: number; full: boolean }) {
  const words = doorWords(c)
  return (
    <li className="flex min-w-0 flex-col gap-1.5 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <Dot tone={doorTone(c)} />
        <span className="font-medium">{t(doorName(c.door))}</span>
        <span className="text-muted-foreground text-xs">{t(words.state)}</span>
        {words.why && <span className="text-muted-foreground text-xs">· {t(words.why)}</span>}
        <span className="text-muted-foreground ms-auto text-xs tabular-nums" dir="ltr">
          {c.count24h} {t(helpCopy.lastDay)}
        </span>
      </div>
      {c.lastAt && (
        <span className="text-muted-foreground text-xs">
          {t(helpCopy.lastAt)}: {ago(c.lastAt, now, isAr)}
        </span>
      )}
      {full &&
        (c.latest.length === 0 ? (
          <Muted>{t(helpCopy.noMessages)}</Muted>
        ) : (
          <ul className="flex flex-col gap-1">
            {c.latest.map((m, i) => (
              <li key={m.caseId ?? i} className="flex min-w-0 items-baseline gap-2 text-sm">
                <span className="text-muted-foreground shrink-0 text-xs">{m.chat}</span>
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {m.text || t(helpCopy.noText)}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">{ago(m.at, now, isAr)}</span>
              </li>
            ))}
          </ul>
        ))}
    </li>
  )
}

export function ChannelsView({ view, lang }: { view: ChannelsViewName; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, value, error, reload } = useHelp(supportChannels)
  if (!inApp) return null
  if (!value) return <Muted>{t(error ? copy.failed : copy.loading)}</Muted>
  const doors = doorsOf(view, value)
  const now = Date.now()
  return (
    <div className="flex flex-col gap-2" dir={isAr ? "rtl" : "ltr"}>
      <ErrorLine error={error} />
      <RowList>
        {doors.map((c) => (
          <Door key={c.door} c={c} t={t} isAr={isAr} now={now} full={view !== "health"} />
        ))}
      </RowList>
      <div>
        <Pill onClick={() => void reload()}>{t(copy.refresh)}</Pill>
      </div>
    </div>
  )
}
