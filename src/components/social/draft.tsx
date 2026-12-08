"use client"

// social — Draft: ask for a post from a brief (a calendar slot fills it), watch the ask until it is answered, refine an answer,
// and "Use" a copy: it moves, with its media, into the Publish composer.
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { tr } from "@/components/chat/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { ErrorLine, Muted, Pill, useAction } from "../support/parts"
import { socialDismiss, socialDraftRead, socialDraftRefine, socialDraftRequest, socialDrafts } from "./actions"
import { copy } from "./config"
import { Chip, Num, ProductSelect, Thumb } from "./parts"
import { MAX_BRIEF, MAX_INSTRUCTION, briefOk, composerFromDraft, errorText, labelOf, settled, sortDrafts, type SocialView } from "./pure"
import type { AnsweredDraft, DismissReason } from "./types"
import { useLoad, type Social } from "./use-social"

const POLL_MS = 4000
const REASONS: DismissReason[] = ["hook", "two-posts", "untrue", "register", "cta", "length", "other"]

export function DraftView({ s, isAr, onView }: { s: Social; isAr: boolean; onView: (v: SocialView) => void }) {
  const t = tr(isAr)
  const drafts = useLoad<AnsweredDraft[]>(socialDrafts, [], true)
  const ask = useAction()
  const [failed, setFailed] = useState<string | null>(null)
  const polling = useRef(false)
  const products = s.config?.products ?? []

  // A pending ask is read every few seconds while this tab is open; the answer lands in the list below.
  const poll = async () => {
    if (polling.current) return
    polling.current = true
    try {
      let answered = false
      for (const p of s.pending) {
        const read = await socialDraftRead(p.id).catch(() => null)
        if (!read || !settled(read.status)) continue
        s.dropPending(p.id)
        if (read.status === "answered") answered = true
        else setFailed(read.note || t(copy.failedDraft))
      }
      if (answered) await drafts.reload()
    } finally {
      polling.current = false
    }
  }
  useVisibleInterval(() => void poll(), s.pending.length ? POLL_MS : null, { immediate: true })

  const send = () =>
    void ask.run(async () => {
      setFailed(null)
      const { product, brief, slot, feature } = s.form
      const r = await socialDraftRequest({ product, brief: brief.trim(), ...(slot ? { slot } : {}), ...(feature ? { feature } : {}) })
      if (!r.id) throw new Error(t(copy.failedDraft))
      s.addPending({ id: r.id, product, brief: brief.trim(), turn: 1 })
      s.setForm({ brief: "", slot: null, feature: null })
    })

  const list = sortDrafts(drafts.data)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Textarea
          dir="auto"
          value={s.form.brief}
          maxLength={MAX_BRIEF}
          placeholder={t(copy.briefPlaceholder)}
          aria-label={t(copy.briefPlaceholder)}
          onChange={(e) => s.setForm({ brief: e.target.value })}
          className="min-h-20"
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProductSelect products={products} value={s.form.product} onChange={(product) => s.setForm({ product })} isAr={isAr} label={t(copy.product)} />
          {s.form.slot ? (
            <button type="button" onClick={() => s.setForm({ slot: null, feature: null })} title={t(copy.clearSlot)} aria-label={t(copy.clearSlot)} className="cursor-pointer">
              <Chip>
                {t(copy.slot)} <Num>{s.form.slot}</Num> ×
              </Chip>
            </button>
          ) : null}
          <Button type="button" size="sm" className="ms-auto rounded-full" disabled={ask.busy || !briefOk(s.form.brief) || !s.form.product} onClick={send}>
            {t(ask.busy ? copy.requesting : copy.request)}
          </Button>
        </div>
        <ErrorLine error={ask.error ?? failed} />
        {s.form.brief.trim() !== "" && !briefOk(s.form.brief) ? <Muted className="text-xs">{t(copy.briefShort)}</Muted> : null}
      </div>

      {s.pending.map((p) => (
        <div key={p.id} className="flex items-center gap-2 text-sm">
          <Chip tone="run">{t(copy.pendingLine)}</Chip>
          <span dir="auto" className="text-muted-foreground min-w-0 flex-1 truncate">
            {p.turn > 1 ? <Num>v{p.turn} </Num> : null}
            {p.brief}
          </span>
        </div>
      ))}

      <ErrorLine error={drafts.error} />
      {drafts.loaded && !drafts.error && list.length === 0 && s.pending.length === 0 ? <Muted>{t(copy.noDrafts)}</Muted> : null}
      <ul className="flex flex-col gap-3">
        {list.map((d) => (
          <li key={d.id}>
            <DraftCard
              d={d}
              s={s}
              isAr={isAr}
              onReload={() => void drafts.reload()}
              onUse={(lang) => {
                s.replaceComposer(composerFromDraft(s.composer, d, lang, products.map((p) => p.id)))
                onView("publish")
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

function DraftCard({ d, s, isAr, onUse, onReload }: { d: AnsweredDraft; s: Social; isAr: boolean; onUse: (lang: "ar" | "en") => void; onReload: () => void }) {
  const t = tr(isAr)
  const act = useAction()
  const [instruction, setInstruction] = useState("")
  const [rejecting, setRejecting] = useState(false)
  const refine = () =>
    void act.run(async () => {
      const text = instruction.trim()
      const r = await socialDraftRefine({ parentId: d.id, instruction: text })
      if (!r.id) throw new Error(t(copy.failedDraft))
      s.addPending({ id: r.id, product: d.brand, brief: text, turn: d.turn + 1 })
      setInstruction("")
      // The refined draft is superseded on the server: the composer must not keep sending it.
      if (s.composer.draftId === d.id) s.clearComposer()
    })
  const reject = (reason: DismissReason) =>
    void act.run(async () => {
      await socialDismiss({ draftId: d.id, reason })
      setRejecting(false)
      if (s.composer.draftId === d.id) s.clearComposer()
      onReload()
    })

  return (
    <div className="bg-background flex min-w-0 flex-col gap-2 rounded-2xl p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Chip>
          <Num>v{d.turn}</Num>
        </Chip>
        <span className="text-muted-foreground">{labelOf(s.config?.products ?? [], d.brand, isAr)}</span>
        {d.slot ? (
          <Chip>
            <Num>{d.slot}</Num>
          </Chip>
        ) : null}
      </div>
      {(["ar", "en"] as const).map((lang) =>
        d[lang] ? (
          <div key={lang} className="flex flex-col gap-1">
            <p className="text-muted-foreground text-xs">{t(lang === "ar" ? copy.arCopy : copy.enCopy)}</p>
            <p dir={lang === "ar" ? "rtl" : "ltr"} className="text-start text-sm whitespace-pre-wrap">
              {d[lang]}
            </p>
          </div>
        ) : null,
      )}
      {d.mediaUrls.length ? (
        <div className="flex flex-wrap gap-1.5">
          {d.mediaUrls.map((u) => (
            <span key={u} className="bg-muted size-14 overflow-hidden rounded-md">
              <Thumb url={u} />
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {d.ar ? <Pill onClick={() => onUse("ar")}>{t(copy.useAr)}</Pill> : null}
        {d.en ? <Pill onClick={() => onUse("en")}>{t(copy.useEn)}</Pill> : null}
        <span className="ms-auto">
          <Pill variant="ghost" disabled={act.busy} onClick={() => setRejecting((v) => !v)}>
            {t(copy.reject)}
          </Pill>
        </span>
      </div>
      {rejecting ? (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">{t(copy.rejectWhy)}</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <Pill key={r} disabled={act.busy} onClick={() => reject(r)}>
                {t(copy.reasons[r])}
              </Pill>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Input dir="auto" value={instruction} maxLength={MAX_INSTRUCTION} placeholder={t(copy.refinePlaceholder)} aria-label={t(copy.refinePlaceholder)} onChange={(e) => setInstruction(e.target.value)} className="h-8" />
        <Pill disabled={act.busy || [...instruction.trim()].length < 3} onClick={refine}>
          {t(copy.refine)}
        </Pill>
      </div>
      <ErrorLine error={act.error ? errorText(act.error) : null} />
    </div>
  )
}
