"use client"

// sales — the Mkan tabs: the funnel as bars with its math line, the viewings of today and tomorrow, the brokers who have not answered.
// Read-only. kun passes mkan's feed on already masked (a tenant is the last three digits, a broker a first name), and Rust's minute read keeps it fresh.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { liveKey } from "@/lib/live-lease"

import { useInMachine } from "../shell/content"
import { ErrorLine, Muted } from "../support/parts"
import { mkanFeed, mkanWatch } from "./actions"
import { LaneQueue } from "./lane-queue"
import { mkanCopy } from "./mkan-config"
import { barWidth, convText, parseBrokers, parseFunnel, parseViewings, waitedText, type MkanFeed, type MkanSilent } from "./mkan-pure"
import { useKept } from "./use-kept"
import { Num } from "./parts"

/** One feed, loaded on mount; Rust reads it every minute while this window holds the lease (one producer per feed) and sends it
 *  when it changed. `error` is the reason it could not be read. */
function useFeed(feed: MkanFeed) {
  const inApp = useInMachine()
  const { value, error } = useKept<unknown>({
    event: `${liveKey("sales-mkan", feed)}://live`,
    read: () => mkanFeed(feed),
    watch: (on) => mkanWatch(on, feed),
    enabled: inApp === true,
  })
  return { raw: value, error }
}

/** `queue`: the brokers as a lane of the Queue, one per slide with "config queue" for the list. */
export function MkanView({ feed, lang, queue }: { feed: MkanFeed; lang: Locale; queue?: boolean }) {
  const t = tr(lang === "ar")
  const { raw, error } = useFeed(feed)
  if (error && raw === null) return <ErrorLine error={error} />
  if (raw === null) return <Muted>{t(mkanCopy.loading)}</Muted>
  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      {error ? <ErrorLine error={error} /> : null}
      {feed === "funnel" ? <Funnel raw={raw} lang={lang} /> : feed === "viewings" ? <Viewings raw={raw} lang={lang} /> : <Silent raw={raw} lang={lang} queue={queue} />}
    </div>
  )
}

function Funnel({ raw, lang }: { raw: unknown; lang: Locale }) {
  const t = tr(lang === "ar")
  const f = parseFunnel(raw)
  if (f.rows.length === 0) return <Muted>{t(mkanCopy.noData)}</Muted>
  const max = Math.max(1, ...f.rows.map((r) => r.count7))
  return (
    <>
      <div className="text-muted-foreground flex items-center gap-3 text-xs">
        <span className="w-32 shrink-0" />
        <span className="min-w-0 flex-1" />
        <span className="w-10 shrink-0 text-end">{t(mkanCopy.week)}</span>
        <span className="w-12 shrink-0 text-end">{t(mkanCopy.month)}</span>
        <span className="w-10 shrink-0 text-end">%</span>
      </div>
      <ul className="flex flex-col">
        {f.rows.map((r) => {
          const word = mkanCopy.stages[r.stage as keyof typeof mkanCopy.stages]
          return (
            <li key={r.stage} className="flex h-8 min-w-0 items-center gap-3" title={r.medianWait ? `~ ${r.medianWait}` : undefined}>
              <span className="w-32 shrink-0 truncate text-start">{word ? t(word) : r.stage}</span>
              <span className="bg-muted h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                <span className="bg-foreground block h-full rounded-full" style={{ width: `${barWidth(r.count7, max)}%` }} />
              </span>
              <Num className="w-10 shrink-0 text-end font-medium">{r.count7}</Num>
              <Num className="text-muted-foreground w-12 shrink-0 text-end">{r.count30}</Num>
              <Num className="text-muted-foreground w-10 shrink-0 text-end">{convText(r.conv)}</Num>
            </li>
          )
        })}
      </ul>
      {f.math ? <Num className="text-muted-foreground block text-xs">{f.math}</Num> : null}
      {f.act ? <p className="text-sm font-medium">{f.act}</p> : null}
    </>
  )
}

function Viewings({ raw, lang }: { raw: unknown; lang: Locale }) {
  const t = tr(lang === "ar")
  const rows = parseViewings(raw)
  if (rows.length === 0) return <Muted>{t(mkanCopy.noViewings)}</Muted>
  return (
    <ul className="flex flex-col">
      {rows.map((v, i) => (
        <li key={`${v.day}-${v.time}-${i}`} className="flex min-h-8 min-w-0 items-center gap-3">
          <Num className="w-12 shrink-0 font-medium">{v.time}</Num>
          <span className="text-muted-foreground w-16 shrink-0 text-xs">{t(v.day === "today" ? mkanCopy.today : mkanCopy.tomorrow)}</span>
          <span className="min-w-0 flex-1 truncate text-start">
            {v.home}
            {v.area ? <span className="text-muted-foreground"> · {v.area}</span> : null}
          </span>
          {v.broker ? <span className="text-muted-foreground shrink-0 truncate text-xs">{v.broker}</span> : null}
          {v.tenant ? <Num className="text-muted-foreground shrink-0 text-xs">{v.tenant}</Num> : null}
        </li>
      ))}
    </ul>
  )
}

const silentRow = (b: MkanSilent) => (
  <div className="flex min-h-8 min-w-0 items-center gap-3">
    <span className="min-w-0 flex-1 truncate text-start">{b.home}</span>
    {b.broker ? <span className="text-muted-foreground shrink-0 truncate text-xs">{b.broker}</span> : null}
    <Num className="w-12 shrink-0 text-end font-medium">{waitedText(b.hours)}</Num>
  </div>
)

function Silent({ raw, lang, queue }: { raw: unknown; lang: Locale; queue?: boolean }) {
  const t = tr(lang === "ar")
  const rows = parseBrokers(raw).map((b, i) => ({ ...b, key: `${b.home}-${b.askedAt}-${i}` }))
  if (rows.length === 0) return <Muted>{t(mkanCopy.noSilent)}</Muted>
  const whole = (
    <>
      <Muted className="text-xs">{t(mkanCopy.silentHint)}</Muted>
      <ul className="flex flex-col">
        {rows.map((b) => (
          <li key={b.key}>{silentRow(b)}</li>
        ))}
      </ul>
    </>
  )
  if (!queue) return whole
  return (
    <LaneQueue items={rows} keyOf={(b) => b.key} lang={lang} render={silentRow}>
      {whole}
    </LaneQueue>
  )
}
