"use client"

// sales — Sales > Messages: what the school platform says, read in place. Openers (the first messages, per lane) or the Chat funnel (per stage),
// for one brand. Anyone on the sales team may suggest a change to a text; nothing is sent or changed until the owner accepts it on his Mac.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { QUEUE_BRANDS } from "../docs/stations/department/sales-outreach-queue"
import { ErrorLine, Muted, Pill, type T } from "../support/parts"
import { salesMe } from "./actions"
import { laneTitle } from "./out-parts"
import { Num } from "./parts"
import type { FunnelBrand, Me, Opener, SuggestTarget } from "./types"
import { useLoad } from "./use-load"
import { SuggestForm } from "./words-form"
import { SuggestionCard } from "./words-suggestions"
import { salesFunnelText, salesOpeners, salesSuggestions } from "./words-actions"
import { wordsCopy } from "./words-config"
import { canDecide, dirOf, funnelTarget, openerTarget, openersByLane, waitingFor } from "./words-pure"

type Mode = "openers" | "funnel"

export function WordsView({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [mode, setMode] = useState<Mode>("openers")
  const [brand, setBrand] = useState<string>(QUEUE_BRANDS[0].id)
  // Which text has its suggestion box open: one at a time.
  const [editing, setEditing] = useState<string | null>(null)
  const me = useLoad<Me | null>(salesMe)
  const sug = useLoad(salesSuggestions)
  const openers = useLoad(() => (mode === "openers" ? salesOpeners(brand) : Promise.resolve([] as Opener[])), [mode, brand])
  const funnel = useLoad(() => (mode === "funnel" ? salesFunnelText() : Promise.resolve([] as FunnelBrand[])), [mode])

  if (!sug.inApp) return null
  const owner = canDecide(me.value)
  const waiting = waitingFor(sug.value ?? [], mode === "openers" ? "opener" : "funnel", brand)
  const done = () => (setEditing(null), sug.reload())
  const open = (id: string) => ({ id, editing: editing === id, start: () => setEditing(id), stop: () => setEditing(null) })

  return (
    <div className="flex flex-col gap-3 font-sans text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" role="tablist" aria-label={t(wordsCopy.mode)}>
          {(["openers", "funnel"] as const).map((m) => (
            <Button key={m} type="button" role="tab" aria-selected={m === mode} size="sm" variant={m === mode ? "secondary" : "ghost"} className={cn("h-7 rounded-full px-3 text-xs", m === mode ? "text-foreground font-semibold" : "text-muted-foreground font-normal")} onClick={() => (setMode(m), setEditing(null))}>
              {t(wordsCopy[m])}
            </Button>
          ))}
        </div>
        <NativeSelect size="sm" aria-label={t(wordsCopy.brand)} value={brand} onChange={(e) => (setBrand(e.target.value), setEditing(null))}>
          {QUEUE_BRANDS.map((b) => (
            <NativeSelectOption key={b.id} value={b.id}>
              {t(b.title)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <p className="text-muted-foreground text-xs">{t(wordsCopy.nothingChanges)}</p>
      {waiting.length > 0 ? (
        <section className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t(wordsCopy.waiting)}</span>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {waiting.map((s) => (
              <SuggestionCard key={s.id} s={s} lang={lang} login={me.value?.login ?? null} owner={owner} onChanged={() => (sug.reload(), mode === "openers" && openers.reload())} />
            ))}
          </ul>
        </section>
      ) : null}
      <ErrorLine error={sug.error ? `${t(wordsCopy.failed)} ${sug.error}` : null} />
      {mode === "openers" ? <Openers items={openers.value} error={openers.error} loaded={openers.loaded} t={t} lang={lang} open={open} onDone={done} /> : <Funnel brands={funnel.value} error={funnel.error} loaded={funnel.loaded} brand={brand} t={t} lang={lang} open={open} onDone={done} />}
    </div>
  )
}

type Open = (id: string) => { id: string; editing: boolean; start: () => void; stop: () => void }
type ListProps = { error: string | null; loaded: boolean; t: T; lang: Locale; open: Open; onDone: () => void }

function Openers({ items, error, loaded, t, lang, open, onDone }: ListProps & { items: Opener[] | null }) {
  if (error && !items) return <ErrorLine error={`${t(wordsCopy.failed)} ${error}`} />
  if (!items) return <Muted>{t(wordsCopy.loading)}</Muted>
  if (loaded && items.length === 0) return <Muted>{t(wordsCopy.none)}</Muted>
  return (
    <div className="flex flex-col gap-3">
      {openersByLane(items).map(([lane, list]) => (
        <section key={lane} className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{laneTitle(list[0].brand, lane, t)}</span>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {list.map((o) => (
              <Message key={o.id} id={o.id} meta={[o.channel, o.angle, o.active ? t(wordsCopy.active) : null]} text={o.text} textLang={o.lang} target={openerTarget(o.id)} t={t} lang={lang} o={open(`o:${o.id}`)} onDone={onDone} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Funnel({ brands, brand, error, loaded, t, lang, open, onDone }: ListProps & { brands: FunnelBrand[] | null; brand: string }) {
  if (error && !brands) return <ErrorLine error={`${t(wordsCopy.failed)} ${error}`} />
  if (!brands) return <Muted>{t(wordsCopy.loading)}</Muted>
  const stages = brands.find((b) => b.brand === brand)?.stages ?? []
  if (loaded && stages.length === 0) return <Muted>{t(wordsCopy.none)}</Muted>
  return (
    <div className="flex flex-col gap-3">
      {stages.map((s) => (
        <section key={s.id} className="flex flex-col gap-1">
          <span dir="auto" className="text-muted-foreground text-xs">
            {t(s.goal)}
          </span>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {s.parts.map((p) => (
              <Message key={p.path} id={t(p.label)} meta={[p.lang]} text={p.text} textLang={p.lang} target={funnelTarget(brand, p.path)} t={t} lang={lang} o={open(`f:${brand}:${p.path}`)} onDone={onDone} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** One text: its label and small facts, the text itself in its own direction, and the suggestion box under it when opened. */
function Message({ id, meta, text, textLang, target, t, lang, o, onDone }: { id: string; meta: (string | null)[]; text: string; textLang: string; target: SuggestTarget; t: T; lang: Locale; o: ReturnType<Open>; onDone: () => void }) {
  return (
    <li className="flex min-w-0 flex-col gap-1 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <Num className="min-w-0 truncate font-medium">{id}</Num>
        <span className="text-muted-foreground min-w-0 flex-1 truncate">{meta.filter(Boolean).join(" · ")}</span>
        {o.editing ? null : (
          <Pill variant="ghost" onClick={o.start}>
            {t(wordsCopy.suggest)}
          </Pill>
        )}
      </div>
      {o.editing ? (
        <SuggestForm target={target} before={text} lang={lang} textLang={textLang} onDone={onDone} onCancel={o.stop} />
      ) : (
        <p dir={dirOf(textLang)} className="text-sm whitespace-pre-wrap">
          {text}
        </p>
      )}
    </li>
  )
}
