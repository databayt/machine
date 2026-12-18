"use client"

// docs/net-light — what lights the chat network: a ready scenario, a sentence you type (the real gate reads it in preview mode: nothing is
// sent, saved or asked of a model), or one of your last runs from this computer's ledger. The words of both stay here: they are drawn,
// and never go into Discuss.
import { HistoryIcon, LightbulbIcon, ListIcon, MessageSquareTextIcon, TextCursorInputIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { MenuSelect } from "../chat/department-select"
import { prepare, recentTraces } from "../gate/actions"
import type { RecentRun } from "../gate/types"
import { useInMachine } from "../shell/content"
import type { Text } from "./config"
import { unsure } from "./net-live"
import type { Case } from "./net-pure"
import { runPreview, type Preview } from "./preview"

export type Light = "case" | "words" | "mine"

const T = (en: string, ar: string): Text => ({ en, ar })
const copy = {
  from: T("Light from", "مصدر الضوء"),
  case: T("Ready scenarios", "سيناريوهات جاهزة"),
  words: T("A sentence I type", "جملة أكتبها"),
  mine: T("My last messages", "رسائلي الأخيرة"),
  run: T("Message", "الرسالة"),
  type: T("Type a message and watch its road", "اكتب رسالة وشاهد طريقها"),
  app: T("This needs the Machine app: a browser cannot reach the gate or the ledger.", "يحتاج هذا إلى تطبيق الجهاز: المتصفح لا يصل إلى البوابة ولا إلى السجل."),
  empty: T("The real gate reads it on this computer. Nothing is sent, saved or asked of a model.", "تقرؤه البوابة الحقيقية على هذا الجهاز. ولا يُرسل شيء ولا يُحفظ ولا يُسأل نموذج."),
  unsure: T("The words do not settle the lane: a reader would name it when you send. No model was asked here.", "الكلمات لا تحسم المسار: يسمّيه القارئ عند الإرسال. ولم يُسأل أي نموذج هنا."),
  sure: T("The gate read it just now. Faint nodes are what your words touched less, with their scores.", "قرأتها البوابة الآن. والعقد الباهتة هي ما لمسته كلماتك أقل، مع درجاتها."),
  none: T("No run here has left a trace yet. Send a message, then come back.", "لم يترك أي عمل هنا أثراً بعد. أرسل رسالة ثم عد."),
  kept: T("What this run wrote down. What it did not record is listed, not guessed.", "ما سجّله هذا العمل. وما لم يسجّله يُذكر ولا يُخمَّن."),
  failed: T("The ledger could not be read.", "تعذرت قراءة السجل."),
}
const ICON = "size-4 shrink-0"
/** The delay between the last key and the gate's reading, as in the cards' own message view. */
const WAIT_MS = 300

export function LightSelect({ lang, value, onChange }: { lang: Locale; value: Light; onChange: (v: Light) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const icons = { case: <ListIcon className={ICON} aria-hidden />, words: <TextCursorInputIcon className={ICON} aria-hidden />, mine: <HistoryIcon className={ICON} aria-hidden /> }
  return (
    <MenuSelect
      isAr={isAr}
      label={t(copy.from)}
      icon={<LightbulbIcon className={ICON} aria-hidden />}
      options={(["case", "words", "mine"] as const).map((key) => ({ key, label: t(copy[key]), icon: icons[key] }))}
      value={value}
      onChange={(v) => v && onChange(v as Light)}
      allLabel=""
      allIcon={null}
      noAll
      layer={120}
    />
  )
}

// ---- a sentence ----------------------------------------------------------------------------------------------------------------------

export interface Sentence {
  text: string
  setText: (t: string) => void
  preview: Preview | null
  note: Text
}

/** The sentence and what the real gate makes of it, for the department and repo picked above. A late answer is dropped. */
export function useSentence(lang: Locale, base: Case, on: boolean): Sentence {
  const inApp = useInMachine()
  const [text, setText] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const { dept, repo } = base
  useEffect(() => {
    if (!on) return
    let live = true
    const timer = setTimeout(() => {
      if (!text.trim()) return setPreview(null)
      void runPreview(text, { dept, repo, lang: lang === "ar" ? "ar" : "en" }, { prepare }).then((p) => live && setPreview(p))
    }, WAIT_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [on, text, dept, repo, lang])
  const note = inApp === false ? copy.app : !preview ? copy.empty : unsure(preview, base) ? copy.unsure : copy.sure
  return { text, setText, preview, note }
}

export function SentenceBox({ lang, value, onChange }: { lang: Locale; value: string; onChange: (t: string) => void }) {
  const label = tr(lang === "ar")(copy.type)
  return (
    <input
      autoFocus
      dir="auto"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={label}
      aria-label={label}
      className="h-9 w-full max-w-2xl rounded-lg border border-foreground/15 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-foreground/40"
    />
  )
}

// ---- my last runs --------------------------------------------------------------------------------------------------------------------

export interface Runs {
  all: RecentRun[]
  run: RecentRun | null
  pick: (id: string) => void
  note: Text
}

/** The last runs with a trace, read when this light is chosen. */
export function useRuns(on: boolean): Runs {
  const inApp = useInMachine()
  const [all, setAll] = useState<RecentRun[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return
    let live = true
    recentTraces().then(
      (runs) => live && (setAll(runs), setFailed(false)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [on])
  const run = all?.find((r) => r.id === id) ?? all?.[0] ?? null
  const note = inApp === false ? copy.app : failed ? copy.failed : all && !all.length ? copy.none : copy.kept
  return { all: all ?? [], run, pick: setId, note }
}

export function RunSelect({ lang, lead, runs }: { lang: Locale; lead: React.ReactNode; runs: Runs }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const icon = <MessageSquareTextIcon className={ICON} aria-hidden />
  return (
    <div className="flex max-w-2xl flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
      {lead}
      {runs.all.length > 0 && (
        <MenuSelect
          isAr={isAr}
          label={t(copy.run)}
          icon={icon}
          options={runs.all.map((r) => ({ key: r.id, label: r.raw.replace(/\s+/g, " ").trim().slice(0, 80), icon }))}
          value={runs.run?.id ?? null}
          onChange={(v) => v && runs.pick(v)}
          allLabel=""
          allIcon={icon}
          noAll
          className="max-w-md"
          layer={120}
        />
      )}
    </div>
  )
}
