"use client"

// social — the post dialog's state and hands. A draft is always sent through approve with its draftId, and with the text as the
// dialog holds it now (an edit not saved yet is what goes out); a partial send is never retried (the draft is spent); an error
// stays on screen. A poll never touches this state: it lives here, keyed by the post.
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import { emitChatResult } from "@/components/chat/result"
import { useAction } from "@/lib/use-action"

import { socialApprove, socialDismiss, socialReview } from "./actions"
import { copy } from "./config"
import type { Outcome } from "./dialog-outcome"
import { MAX_TEXT, approveFor, channelsFor, defaultChannels, partialSend, plannedLocal, postProblem, reviewFor, scheduleIso, toggleChannel, toggleMedia } from "./pure"
import { MIN_AHEAD, opKind } from "./queue-pure"
import { fetchQueue } from "./queue-cache"
import { REFINE_DEPT, setRefineTarget } from "./refine-target"
import type { DismissReason, QueueItem } from "./types"
import type { Social } from "./use-social"
import type { useQueue } from "./use-queue"

export type Step = "idle" | "time" | "send" | "remove" | "reject" | "why" | "ad"
/** What the dialog opens on: a step, or the text editor ("edit"). */
export type Intent = Step | "edit"

export function usePostDialog({ item, s, q, isAr, onClose, intent = "idle" }: { item: QueueItem; s: Social; q: ReturnType<typeof useQueue>; isAr: boolean; onClose: () => void; intent?: Intent }) {
  const t = tr(isAr)
  const available = channelsFor(s.config, item.brand)
  const [typed, setTyped] = useState<string | null>(null)
  const [editing, setEditing] = useState(intent === "edit")
  const [media, setMedia] = useState<string[] | null>(null)
  const [library, setLibrary] = useState(false)
  const [channels, setChannels] = useState(() => defaultChannels(available))
  const [when, setWhen] = useState(() => plannedLocal(item.when))
  const [step, setStep] = useState<Step>(intent === "edit" ? "idle" : intent)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [spent, setSpent] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const act = useAction()
  const returned = useRef(false)
  const text = typed ?? item.text
  const urls = media ?? item.mediaUrls

  // While the text is being edited, a read of the queue waits.
  useEffect(() => (editing ? q.hold() : undefined), [editing, q.hold])

  const done = (after?: () => void) => {
    after?.()
    onClose()
  }
  const say = (c: Parameters<typeof t>[0]) => setOutcome({ kind: "note", text: t(c) })

  const approve = (schedule: boolean) => {
    const at = schedule ? scheduleIso(when, Date.now() + MIN_AHEAD) : null
    const bad = postProblem(text, channels)
    const why = bad === "text" ? copy.needText : bad === "channels" ? copy.needChannels : bad === "long" ? copy.tooLong : schedule && !at ? copy.needTime : null
    setProblem(why ? t(why) : null)
    if (why) return
    void act.run(async () => {
      const r = await socialApprove(approveFor(item, text, channels, at ?? undefined, urls))
      const results = r.results ?? []
      void q.reload()
      if (schedule && r.ok && !results.length) {
        setSpent(true)
        say(copy.scheduledFor)
        return
      }
      const ok = r.ok && results.every((x) => x.ok)
      setOutcome({ kind: "sent", ok, results })
      // Whole or partial: what landed must not go out twice. A total failure leaves the draft (kun put it back) and the text here.
      if (ok || partialSend(results)) setSpent(true)
      if (ok) emitChatResult({ session: null, source: "social", title: isAr ? "نُشر المنشور" : "Post published", body: results.map((x) => `- ${x.channel}`).join("\n") })
    })
  }
  const review = () => {
    const bad = postProblem(text, channels)
    setProblem(bad ? t(bad === "text" ? copy.needText : bad === "long" ? copy.tooLong : copy.needChannels) : null)
    if (bad) return
    void act.run(async () => setOutcome({ kind: "review", review: await socialReview(reviewFor(item, text, channels, urls)) }))
  }
  const reject = (reason: DismissReason) =>
    void act.run(async () => {
      await socialDismiss({ draftId: item.id, reason })
      void q.reload()
      onClose()
    })
  const saveText = () => {
    const n = [...text.trim()].length
    if (n < 1 || n > MAX_TEXT) return setProblem(t(n < 1 ? copy.needText : copy.tooLong))
    setProblem(null)
    void act.run(async () => {
      await q.run({ op: "edit", kind: opKind(item), id: item.id, text: text.trim(), ...(item.lang ? { lang: item.lang } : {}) })
      setTyped(null)
      setEditing(false)
    })
  }
  // The Edit post panel's Save: one edit carrying the text, and the media when the post is already scheduled (a waiting post takes
  // media on approval). One write, so the text and the media cannot race each other.
  const saveEdit = () => {
    const withMedia = media !== null && (item.state === "scheduled" || item.state === "paused")
    const n = [...text.trim()].length
    if (n < 1 || n > MAX_TEXT) return setProblem(t(n < 1 ? copy.needText : copy.tooLong))
    setProblem(null)
    if (item.state === "failed") return saveFailed(text.trim())
    void act.run(async () => {
      await q.run({ op: "edit", kind: withMedia ? "scheduled" : opKind(item), id: item.id, text: text.trim(), ...(withMedia ? { mediaUrls: urls } : {}), ...(item.lang ? { lang: item.lang } : {}) })
      setTyped(null)
      if (withMedia) (setMedia(null), setLibrary(false))
      setEditing(false)
    })
  }
  // kun edits no failed post: it goes back to the drafts, and the new words are written there. kun answers how it went back,
  // not which draft it became, so the draft is found by the words it still has. The text stays typed until it is saved.
  const saveFailed = (next: string) =>
    void act.run(async () => {
      const same = (v: string | null) => v?.replace(/\s+/g, " ").trim() === item.text.replace(/\s+/g, " ").trim()
      const find = async () => (await fetchQueue()).drafts.find((x) => x.brand === item.brand && (same(x.ar) || same(x.en)))
      // A second try after a refused edit finds the post already back among the drafts.
      let draft = returned.current ? await find() : undefined
      if (!draft) {
        const r = (await q.run({ op: "unschedule", id: item.id })) as { draft?: string }
        if (r.draft === "none") return say(copy.notReturned)
        returned.current = true
        draft = await find()
      }
      if (!draft) return say(copy.notReturned)
      await q.run({ op: "edit", kind: "draft", id: draft.id, text: next, lang: same(draft.ar) ? "ar" : "en" })
      done()
    })
  const saveTime = () => {
    const at = scheduleIso(when, Date.now() + MIN_AHEAD)
    if (!at) return setProblem(t(copy.needTime))
    setProblem(null)
    void act.run(async () => {
      // A paused post has no turn in the drain: its date is set alone (kun's `date`), never through `move`.
      await q.run(item.state === "paused" ? { op: "date", id: item.id, at } : { op: "move", items: [{ kind: opKind(item), id: item.id, from: item.when, at }] })
      setStep("idle")
    })
  }
  const pause = () =>
    void act.run(async () => {
      await q.run({ op: "pause", id: item.id })
      done()
    })
  const resume = () =>
    void act.run(async () => {
      await q.run({ op: "resume", id: item.id })
      done()
    })
  const saveMedia = () =>
    void act.run(async () => {
      await q.run({ op: "edit", kind: "scheduled", id: item.id, text: (typed ?? item.text).trim() || item.text, mediaUrls: urls })
      setMedia(null)
      setLibrary(false)
    })
  const unschedule = () =>
    void act.run(async () => {
      const r = (await q.run({ op: "unschedule", id: item.id })) as { draft?: string }
      if (r.draft === "none") return say(copy.notReturned)
      done()
    })
  const remove = () =>
    void act.run(async () => {
      await q.run({ op: "remove", id: item.id })
      done()
    })
  const changeWithKun = () => {
    const label = s.config?.products.find((p) => p.id === item.brand)
    setRefineTarget({ id: item.id, brand: item.brand, label: label ? (isAr ? label.label.ar : label.label.en) : item.brand, turn: item.draft?.turn ?? 1, dept: REFINE_DEPT })
    onClose()
  }

  return {
    available, text, urls, editing, channels, when, step, outcome, spent, busy: act.busy, error: act.error ?? problem,
    setStep, setWhen, setEditing, setTyped: (v: string) => setTyped(v),
    discard: () => (setTyped(null), setEditing(false), setProblem(null)),
    toggleChannel: (id: string) => setChannels(toggleChannel(channels, id)),
    dropMedia: (u: string) => setMedia(urls.filter((x) => x !== u)),
    library, setLibrary,
    toggleMediaUrl: (u: string) => setMedia(toggleMedia(urls, u)),
    mediaChanged: media !== null,
    approve, review, reject, saveText, saveEdit, saveTime, unschedule, remove, changeWithKun, pause, resume, saveMedia,
  }
}
export type PostDialogState = ReturnType<typeof usePostDialog>
